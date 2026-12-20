import test from 'node:test';
import assert from 'node:assert/strict';
import {selectVideoServer} from '../sources/anime-slayer.mjs';

function player(servers) {
  const clicks = [];
  let current;
  const page = {
    locator(selector) {
      if (selector.startsWith('#video-player')) return {getAttribute: async () => servers[current]};
      return {filter({hasText}) {
        const name = Object.keys(servers).find(s => hasText.test(s));
        return {
          count: async () => Number(Boolean(name)),
          evaluate: async fn => fn({click() { current = name; clicks.push(name); }}),
        };
      }};
    },
    frameLocator() {
      return {locator: selector => ({first: () => ({getAttribute: async () => {
        const src = servers[current];
        if (!src?.startsWith(selector.match(/src\^="([^"]+)"/)[1])) throw Error('No matching video');
        return src;
      }})})};
    },
  };
  return {clicks, run: () => selectVideoServer(page, Date.now() + 60000, async src => src)};
}

const direct = 'https://bkvideo.site/test.mp4?token=example';
test('BLK works when the default A4 video is a blob and M-FHD is absent', async () => {
  const p = player({A4: 'blob:video', VD: null, BLK: direct});
  assert.equal(await p.run(), direct);
  assert.deepEqual(p.clicks, ['BLK']);
});
test('a failed M-FHD falls through to BLK before MEGA', async () => {
  const p = player({'M-FHD': null, BLK: direct, 'Y-FHD': 'https://mega.nz/embed/example'});
  assert.equal(await p.run(), direct);
  assert.deepEqual(p.clicks, ['M-FHD', 'BLK']);
});
test('Y-FHD works without waiting on a nonexistent MP4 server', async () => {
  const p = player({'Y-FHD': 'https://mega.nz/embed/example'});
  assert.equal(await p.run(), 'https://mega.nz/embed/example');
  assert.deepEqual(p.clicks, ['Y-FHD']);
});
test('reject untrusted media hosts', async () => {
  await assert.rejects(player({'M-FHD':'https://bkvideo.site.invalid/test.mp4'}).run(), /Unsupported/);
});

test('BLK blocks redirects away from the approved host and limits loops', async () => {
  const {saveMp4} = await import('../sources/anime-slayer.mjs');
  for (const [location, limit] of [['https://bkvideo.site.invalid/video.mp4', 1], ['https://user@bkvideo.site/file', 1], ['/loop', 4]]) {
    let count = 0;
    const request = async () => {
      count++;
      return {statusCode: 302, headers: {location}, destroy() {}};
    };
    await assert.rejects(saveMp4(direct, '', Date.now()+5000, request), /redirect/i);
    assert.equal(count, limit);
  }
});
