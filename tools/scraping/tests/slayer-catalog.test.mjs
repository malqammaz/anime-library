import test from 'node:test';
import assert from 'node:assert/strict';
import {listEpisodes} from '../sources/anime-slayer.mjs';

const url = 'https://animeslayer.to/e/Series';
const row = () => ({catalogId: 2, title: 'Existing', source_urls: {anime_slayer: url}});
const valid = 'const episodesData = [{title:"الحلقة 12", watchUrl:"part-12"}];';
const deadline = () => Date.now() + 30000;

test('episode data works without a title or a specific branding suffix', async () => {
  for (const html of [valid, '<title>Unrelated format</title>' + valid,
    "<script>let episodesData = [{'watchUrl':'part-12', 'title': 'الحلقة 12'}]</script>"]) {
    const show = row();
    const result = await listEpisodes(show, deadline(), async () => new Response(html));
    assert.equal(result.get(12), url + '#part-12');
    assert.equal(show.title, 'Existing');
  }
});

test('retry incomplete responses on the same URL with backoff', async () => {
  const responses = [new Response(''), new Response('upstream', {status: 503}), new Response(valid)];
  const delays = [];
  const result = await listEpisodes(row(), deadline(), async (address, options) => {
    assert.equal(address, url);
    assert.equal(options.redirect, 'manual');
    return responses.shift();
  }, ms => delays.push(ms));
  assert.deepEqual(delays, [2000, 4000]);
  assert.equal(result.size, 1);
});

test('missing episode data still fails after three requests, even with a title', async () => {
  let calls = 0;
  await assert.rejects(listEpisodes(row(), deadline(), async () => {
    calls++;
    return new Response('<title>Test - Anime Slayer</title>');
  }, () => {}), /Missing episode list/);
  assert.equal(calls, 3);
});

test('no retries for access challenges, throttling, redirects or ambiguous episodes', async () => {
  for (const response of [new Response('<title>Just a moment...</title>'),
    new Response('', {status: 429}), new Response('', {status: 302}),
    new Response(valid.replace('];', ',{title:"الحلقة 12",watchUrl:"other"}];'))]) {
    let count = 0;
    await assert.rejects(listEpisodes(row(), deadline(), async () => {
      count++;
      return response;
    }, () => {}), /Access challenge|HTTP 429|HTTP 302|Ambiguous/);
    assert.equal(count, 1);
  }
});
