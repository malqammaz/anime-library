import assert from 'node:assert/strict';
import test from 'node:test';
import {readSettings} from './sync-settings.mjs';

test('mirror defaults and repository overrides', () => {
  assert.equal(readSettings({}).episodesPerAnime, 30);
  assert.equal(readSettings({MIRROR_EPISODES_PER_ANIME: '10'}).episodesPerAnime, 10);
  for (const invalid of ['0', '-1', '301', '1.5', 'ten']) {
    assert.throws(() => readSettings({MIRROR_EPISODES_PER_ANIME: invalid}), /MIRROR_EPISODES_PER_ANIME/);
  }
});
