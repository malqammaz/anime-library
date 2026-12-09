import {readFile} from 'node:fs/promises';
import test from 'node:test';
import assert from 'node:assert/strict';
import {collectShow, saveCollected} from './sync-library.mjs';
import {episodeAssetKey, uploadedVideos} from './video-mirror.mjs';
import {pageKey, mergeCollected} from './library-merge.mjs';

const source = await readFile(new URL('./yalanime-collector.js', import.meta.url), 'utf8');
const url = 'https://yalanime.com/anime/test/';
const showHtml = `<html><head><title>انمي Test Anime 2026 مترجم كامل - Yalanime</title>
<meta property="og:image" content="https://images.example/poster.jpg"></head>
<body><div id="epsGrid"><a href="/episode-1/watch/">الحلقة 1</a></div></body></html>`;
const playerHtml = `<html><head><title>Episode</title></head><body>
<button data-server="https://player.example/1">Dood FHD</button>
<iframe src="https://player.example/1"></iframe></body></html>`;
const fixtureFetch = async page => ({ok: true, url: page, text: async () => page.includes('/watch/') ? playerHtml : showHtml});
const episode = {number: 1, title: 'الحلقة 1', links: [{url: 'https://player.example/1', label: 'Player HD', type: 'player'}]};
const extracted = () => ({title: 'Test Anime', animeUrl: url, image: 'https://images.example/poster.jpg', episodes: [structuredClone(episode)]});

test('Cloud collector extracts title, poster and player links using real HTML parsing', async () => {
  const result = await collectShow({animeUrl: url}, {source, deadline: Date.now() + 60000, fetchHtml: fixtureFetch});
  assert.equal(result.title, 'Test Anime');
  assert.equal(result.image, 'https://images.example/poster.jpg');
  assert.equal(result.processed, 1);
  assert.equal(result.episodes[0].links.length, 1);
  assert.equal(result.episodes[0].links[0].label, 'Dood FHD');
});
test('Collector follows episode breadcrumbs and preserves an existing custom title', async () => {
  const fetchHtml = async page => page.includes('/old-episode/') ? {
    ok: true, url: page, text: async () => `<a class="show-info__crumbs-link" href="${url}">Test</a>`,
  } : fixtureFetch(page);
  const result = await collectShow({title: 'My custom title', animeUrl: 'https://yalanime.com/old-episode/'}, {source, deadline: Date.now() + 60000, fetchHtml});
  assert.equal(result.title, 'My custom title');
  assert.equal(result.animeUrl, url);
});
test('Rejects outside URLs before attempting a request', async () => {
  await assert.rejects(collectShow({animeUrl: 'http://127.0.0.1/'}, {
    source, deadline: Date.now() + 60000, fetchHtml: () => assert.fail('Unexpected request'),
  }), /Only Yalanime/);
});
test('Fills URL-only entries, preserves metadata and is idempotent', () => {
  const library = {custom: true, anime: [{animeUrl: url, watched: true}, {title: 'Other', episodes: []}]};
  const first = mergeCollected(library, [extracted()]);
  assert.equal(first.library.anime.length, 2);
  assert.equal(first.library.anime[0].title, 'Test Anime');
  assert.equal(first.library.anime[0].watched, true);
  assert.equal(first.counts.addedEpisodes, 1);
  assert.deepEqual(mergeCollected(first.library, [extracted()]).library, first.library);
  assert.equal(library.anime[0].title, undefined);
});
test('Retains old player links and creates a placeholder for a failed episode', () => {
  const library = {anime: [{title: 'Test Anime', animeUrl: url, episodes: [{number: '01', links: [{url: 'https://old.example/1'}]}]}]};
  const data = extracted();
  data.episodes.push({number: 2, error: 'Timed out', links: []});
  const merged = mergeCollected(library, [data]);
  assert.equal(merged.library.anime[0].episodes.length, 2);
  assert.equal(merged.library.anime[0].episodes[0].links.length, 2);
  assert.deepEqual(merged.library.anime[0].episodes[1].links, []);
  const recovered = mergeCollected(merged.library, [{...data, episodes: [{...episode, number: 2}]}]);
  assert.equal(recovered.library.anime[0].episodes.length, 2);
  assert.equal(recovered.library.anime[0].episodes[1].links.length, 1);
});

test('Returns discovered episodes even when none of their links load', async () => {
  const fetchHtml = async page => {
    if (page.includes('/watch/')) throw new Error('Timed out');
    return fixtureFetch(page);
  };
  const result = await collectShow({animeUrl: url}, {source, deadline: Date.now() + 60000, fetchHtml});
  assert.equal(result.episodes[0].number, 1);
  assert.deepEqual(result.episodes[0].links, []);
});
test('Does not restore an entry removed during collection', () => {
  const result = mergeCollected({anime: []}, [extracted()]);
  assert.equal(result.library.anime.length, 0);
});
test('Unchanged sync does not write to Supabase', async () => {
  const stored = mergeCollected({anime: [{animeUrl: url}]}, [extracted()]).library;
  const result = await saveCollected([extracted()], {
    load: async () => ({document: stored, revision: 1}),
    save: async () => assert.fail('Unexpected write'),
  });
  assert.equal(result.unchanged, true);
});
test('Retries a conflicting write with the latest revision and keeps concurrent additions', async () => {
  let reads = 0, writes = 0;
  const result = await saveCollected([extracted()], {
    async load() {
      reads++;
      return {document: {anime: [{animeUrl: url}, ...(reads > 1 ? [{title: 'Added by phone', episodes: []}] : [])]}, revision: reads};
    },
    async save(document, revision) {
      writes++;
      assert.equal(revision, reads);
      if (writes === 1) throw Object.assign(new Error('Conflict'), {status: 409});
      assert.equal(document.anime.length, 2);
      assert.equal(document.anime[1].title, 'Added by phone');
    },
  });
  assert.equal(result.unchanged, false);
  assert.equal(writes, 2);
});

test('skips uploaded episode pages while discovering new episodes and retaining saved links', async () => {
  const key = episodeAssetKey(pageKey(url), 1);
  const uploaded = uploadedVideos([{name: key + '.mp4', state: 'uploaded', size: 20}]);
  const pages = [];
  const fetchHtml = async page => {
    pages.push(page);
    const html = page === url ? showHtml.replace('</div>', '<a href="/episode-2/watch/">الحلقة 2</a></div>') : playerHtml;
    return {ok: true, url: page, text: async () => html};
  };
  const result = await collectShow({animeUrl: url}, {source, deadline: Date.now() + 60000, fetchHtml, uploaded});
  assert.deepEqual(pages, [url, 'https://yalanime.com/episode-2/watch/']);
  assert.equal(result.truncated, false);
  assert.equal(result.episodes[0].alreadyUploaded, true);
  const saved = extracted();
  const merged = mergeCollected({anime: [saved]}, [result]).library.anime[0];
  assert.deepEqual(merged.episodes[0], saved.episodes[0]);
  assert.equal(merged.episodes[1].number, 2);
});

test('catalog write failure propagates and identifies the failing operation', async () => {
  await assert.rejects(saveCollected([extracted()], {
    load: async () => ({document: {anime: [{animeUrl: url}]}, revision: 1}),
    save: async () => { throw new Error('offline'); },
  }), /Catalog database write failed: offline/);
});
