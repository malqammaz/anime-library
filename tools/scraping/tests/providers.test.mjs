import test from 'node:test';
import assert from 'node:assert/strict';

import { mergeCollected } from '../catalog/library-merge.mjs';
import { discoverFallback, listEpisodes } from '../sources/anime-slayer.mjs';
import { source as configured } from '../sources/providers.mjs';
import { prepareVideos } from '../mirror/video-mirror.mjs';

const base = new URL('https://yalanime.com/anime/fixture/');
test('no title lookup or network requests for disabled and invalid providers', async () => {
  const anime = [
    null,
    '',
    '  ',
    'https://animeslayer.to.invalid/e/a',
    'https://animeslayer.to/api/search.php',
  ].map((anime_slayer) => ({ title: 'Log Horizon', source_urls: { anime_slayer } }));
  let calls = 0;
  await discoverFallback(
    { anime },
    Date.now() + 10000,
    () => {
      calls++;
    },
    () => {},
  );
  assert.equal(calls, 0);
  assert.equal(configured({ source_urls: { yalanime: null } }, 'yalanime'), null);
});

test('Slayer alone uses the exact configured page without matching titles', async () => {
  const url = 'https://animeslayer.to/e/Fixture';
  const show = { catalogId: 42, title: 'Different', source_urls: { anime_slayer: url } };
  const index = await discoverFallback(
    { anime: [show] },
    Date.now() + 10000,
    (row, deadline) =>
      listEpisodes(row, deadline, async (address) => {
        assert.equal(address, url);
        return {
          ok: true,
          text: async () =>
            '<title>Example - Anime Slayer</title>const episodesData = [{title:"الحلقة 7",watchUrl:"seven"}];',
        };
      }),
    () => {},
  );
  assert.equal(index.get(42).get(7), url + '#seven');
  assert.equal(show.title, 'Different');
});

test('same title cannot redirect a merge or overwrite provider edits', () => {
  const urls = { yalanime: base.href, anime_slayer: null, future: 'keep' };
  const anime = [1, 2].map((catalogId) => ({
    catalogId,
    title: 'Same',
    source_urls: urls,
    episodes: [],
  }));
  const result = { catalogId: 2, title: 'Same', originalUrl: base.href, episodes: [{ number: 3, links: [{url: base.href}] }] };
  const { library } = mergeCollected({ anime }, [result]);
  assert.deepEqual(
    library.anime.map((a) => a.episodes.length),
    [0, 1],
  );
  assert.deepEqual(library.anime[1].source_urls, urls);
  assert.equal(mergeCollected({ anime }, [{ ...result, originalUrl: 'changed' }]).counts.shows, 0);
});

test('disabled sources retain existing release links', async () => {
  const library = {
    anime: [
      {
        catalogId: 1,
        source_urls: {},
        episodes: [{ number: 1, links: [{ type: 'github-video', url: 'existing' }] }],
      },
    ],
  };
  const copy = structuredClone(library);
  const videos = await prepareVideos(library, {
    assets: [],
    deadline: Date.now() + 1000,
    failures: [],
    log: () => {},
  });
  videos.apply(copy);
  assert.deepEqual(copy, library);
});

test('source switch leaves URLs intact', () => {
  const row = {
    source_urls: { yalanime: base.href },
    provider_options: { yalanime: { enabled: false } },
  };
  assert.equal(configured(row, 'yalanime'), null);
  assert.equal(row.source_urls.yalanime, base.href);
});
