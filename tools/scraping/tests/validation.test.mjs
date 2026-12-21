import test from 'node:test';
import assert from 'node:assert/strict';
import { parseSources, parseSettings } from '../../admin/validation.mjs';
import { saveCollected } from '../catalog/save-collected.mjs';
import { episodeAssetKey, uploadedVideos } from '../mirror/assets.mjs';

test('empty URLs disable a provider but a new record requires a source', () => {
  const empty = { yalanime: ' ', anime_slayer: '', anime4up: '' };
  assert.equal(parseSources(null, empty).error, 'URL');
  assert.deepEqual(parseSources(1, empty).changes, { yalanime: null, anime_slayer: null, anime4up: null });
  assert.equal(
    parseSources(1, { ...empty, yalanime: 'https://example.org/anime/test' }).error,
    'yalanime',
  );
});

test('settings validate provider options without mutating previous settings', () => {
  const previous = { future: { enabled: true } };
  const settings = {
    status: 'airing',
    total_episodes: null,
    series: 'demo',
    sync_enabled: true,
    provider_options: {
      yalanime: { enabled: true, priority: 1 },
      anime_slayer: { enabled: false, priority: 2 },
      anime4up: { enabled: true, priority: 3 },
    },
  };
  assert.equal(parseSettings(settings, previous).provider_options.future.enabled, true);
  assert.deepEqual(Object.keys(previous), ['future']);
  assert.equal(parseSettings({ ...settings, provider_options: {} }, previous), null);
  assert.equal(parseSettings({ ...settings, next_episode_at: 'invalid' }, previous), null);
});

test('a concurrent source edit prevents stale results from being written on retry', async () => {
  let revision = 1,
    writes = 0;
  const database = {
    load: async () => ({
      revision,
      document: {
        anime: [
          {
            catalogId: 1,
            title: 'A',
            episodes: [],
            source_urls: { yalanime: revision === 1 ? 'first' : 'second' },
          },
        ],
      },
    }),
    save: async () => {
      writes++;
      revision++;
      throw Object.assign(Error('conflict'), { status: 409 });
    },
  };
  const result = await saveCollected(
    [{ title: 'A', catalogId: 1, episodes: [{ number: 1, links: [{url:'https://example.org/1'}] }], originalUrl: 'first' }],
    database,
  );
  assert.equal(result.unchanged, true);
  assert.equal(writes, 1);
});

test('asset index matches equivalent numbers and ignores unfinished files', () => {
  const key = episodeAssetKey('example', 1);
  assert.equal(key, episodeAssetKey('example', '١'));
  const asset = { name: key + '.mp4', state: 'uploaded', size: 50 };
  assert.equal(
    uploadedVideos([asset, { ...asset, state: 'starter' }, { ...asset, size: 0 }]).get(key),
    asset,
  );
});

test('long press restores normal speed on cancellation and touch double tap seeks', async () => {
  const { bindVideoGestures } = await import('../../../frontend/src/player/videoGestures.js');
  const video = Object.assign(new EventTarget(), {
    paused: false,
    currentTime: 25,
    playbackRate: 1.5,
    getBoundingClientRect: () => ({ left: 0, width: 100 }),
  });
  const times = [];
  bindVideoGestures(video, (t) => times.push(t), new EventTarget());
  video.dispatchEvent(Object.assign(new Event('pointerdown'), { isPrimary: true, button: 0 }));
  await new Promise((resolve) => setTimeout(resolve, 480));
  assert.equal(video.playbackRate, 2);
  video.dispatchEvent(new Event('pointercancel'));
  assert.equal(video.playbackRate, 1.5);
  for (let i = 0; i < 2; i++)
    video.dispatchEvent(Object.assign(new Event('pointerup'), { pointerType: 'touch', clientX: 90 }));
  assert.deepEqual(times, [35]);
});
