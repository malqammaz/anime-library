import test from 'node:test';
import assert from 'node:assert/strict';

import { collectShow } from '../sources/yalanime.mjs';
import { DOMParser } from 'linkedom';
import { collectEpisodes } from '../sources/yalanime-collector.js';
const base = new URL('https://yalanime.com/anime/fixture/');
const cards = (first, last) =>
  Array.from({ length: last - first + 1 }, (_, i) => {
    const n = first + i;
    return (
      '<div class="show-info__ep" data-ep="' +
      n +
      '"><a href="/fixture-episode-' +
      n +
      '/">الحلقة ' +
      n +
      '</a><a href="/watch/?id=' +
      n +
      '">مشاهدة</a></div>'
    );
  }).join('');
const markup = (pagination = true) =>
  '<html><head><title>Fixture</title><script>var animeProAjax = {"ajaxurl":"https://yalanime.com/wp-admin/admin-ajax.php","nonce":"fixture"};</script></head><body><a href="/unrelated-episode-99/">episode 99</a>' +
  (pagination
    ? '<div class="show-info__episodes-chunks" data-anime-id="42"><button class="show-info__episodes-chunk-btn active" data-paged="1">1-50</button><button class="show-info__episodes-chunk-btn" data-paged="2">51-64</button></div>'
    : '') +
  '<div id="epsGrid">' +
  cards(1, pagination ? 50 : 4) +
  '</div></body></html>';
const parse = (html) => new DOMParser().parseFromString(html, 'text/html');
test('discovers all 64 episodes, preferring one watch link per episode', async () => {
  const calls = [];
  const result = await collectEpisodes(
    parse(markup()),
    base,
    async (url, options) => {
      calls.push([url, options.method, Object.fromEntries(options.body)]);
      return { ok: true, json: async () => ({ success: true, data: { html: cards(50, 64) } }) };
    },
    () => true,
  );
  assert.deepEqual(
    result.episodes.map((e) => e.number),
    Array.from({ length: 64 }, (_, i) => i + 1),
  );
  assert.equal(result.episodes[63].url, 'https://yalanime.com/watch/?id=64');
  assert.equal(result.pagesRead, 2);
  assert.equal(result.truncated, false);
  assert.deepEqual(calls, [
    [
      'https://yalanime.com/wp-admin/admin-ajax.php',
      'POST',
      { action: 'anime_pro_get_episodes_chunk', anime_id: '42', paged: '2', nonce: 'fixture' },
    ],
  ]);
});
test('failed range preserves initial results and marks partial extraction', async () => {
  const result = await collectEpisodes(
    parse(markup()),
    base,
    async () => ({ ok: false, status: 503 }),
    () => true,
  );
  assert.equal(result.discovered, 50);
  assert.equal(result.truncated, true);
  assert.match(result.paginationErrors[0], /503/);
});
test('unpaginated series works without any pagination request', async () => {
  const result = await collectEpisodes(
    parse(markup(false)),
    base,
    async () => {
      throw Error('unexpected request');
    },
    () => true,
  );
  assert.deepEqual(
    result.episodes.map((e) => e.number),
    [1, 2, 3, 4],
  );
  assert.equal(result.truncated, false);
});

test('incremental collection skips saved links and can refresh a single episode', async () => {
  const row = {
    catalogId: 7,
    source_urls: { yalanime: base.href },
    episodes: [1, 2, 3, 4].map((number) => ({ number, links: [{}] })),
  };
  const calls = [];
  const fetchHtml = async (url) => {
    calls.push(url);
    return {
      ok: true,
      url,
      text: async () =>
        url === base.href ? markup(false) : '<video src="https://example.org/demo.mp4"></video>',
    };
  };
  const options = { deadline: Date.now() + 30000, fetchHtml };
  await collectShow(row, options);
  assert.deepEqual(calls, [base.href]);
  const result = await collectShow(row, { ...options, only: 2 });
  assert.deepEqual(
    result.episodes.map((e) => e.number),
    [2],
  );
  assert.equal(calls.length, 3);
});
test('an expired deadline stops before the first episode request', async () => {
  let calls = 0;
  const result = await collectEpisodes(
    parse(markup(false)),
    base,
    async () => {
      calls++;
    },
    () => false,
    0,
  );
  assert.equal(calls, 0);
  assert.equal(result.truncated, true);
  assert.equal(result.processed, 0);
});
