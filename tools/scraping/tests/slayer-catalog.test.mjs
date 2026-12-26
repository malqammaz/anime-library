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

test('title URLs, semicolons and finale labels resolve without a title search', async () => {
  for (const slug of ['Steins;Gate', 'Steins%3BGate']) {
    const show = {source_urls:{anime_slayer:'https://animeslayer.to/title/'+slug+'/'}};
    const address='https://animeslayer.to/e/Steins;Gate';
    const result=await listEpisodes(show,deadline(),async actual=>{
      assert.equal(actual,address);
      return new Response(valid.replace('الحلقة 12','الحلقة ١٢ والأخيرة'));
    });
    assert.equal(result.get(12),address+'#part-12');
  }
});

test('untrusted origins and path separators are never normalized to series URLs', async () => {
  for (const anime_slayer of ['https://animeslayer.to/title/A%2FB','https://evil.example/title/A',
    'https://animeslayer.to/title/A/other','https://animeslayer.to/title/A#part']) {
    const result=await listEpisodes({source_urls:{anime_slayer}},deadline(),()=>assert.fail('unexpected request'));
    assert.equal(result.size,0);
  }
});

test('resolve a different player slug only through one trusted watch link',async()=>{
  const show={source_urls:{anime_slayer:'https://animeslayer.to/title/Series'}};
  const html='<a href="/e/other">Recommended</a><a href="https://example.org/e/Bad">Watch now</a><a href="/e/Real#one">شاهد الآن</a>';
  const read=extra=>listEpisodes(show,deadline(),async address=>{
    if(address===url)return new Response('',{status:404});
    if(address===show.source_urls.anime_slayer)return new Response(html+extra);
    assert.equal(address,'https://animeslayer.to/e/Real');
    return new Response(valid);
  });
  assert.equal((await read('')).get(12),'https://animeslayer.to/e/Real#part-12');
  await assert.rejects(read('<a href="/e/Different">Watch now</a>'),/unique watch link/);
});
