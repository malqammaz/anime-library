import test from 'node:test';
import assert from 'node:assert/strict';
import {createWatchHistory, episodeKey} from '../watch-history.js';

const anime = {title: ' Example ', episodes: [{number: 2}]};
const key = episodeKey(anime, anime.episodes[0]);

test('reads existing marks and stores a toggle in the same local storage format', () => {
  let stored = JSON.stringify([key]);
  const storage = {
    getItem: () => stored,
    setItem(name, value) {
      assert.equal(name, 'anime-library-watched-episodes-v1');
      stored = value;
    },
  };
  const history = createWatchHistory(() => storage);
  assert.equal(history.hasWatchedAnime(anime), true);
  history.toggle(key);
  assert.equal(history.has(key), false);
  assert.equal(stored, '[]');
});

test('a failed storage write leaves the in-memory watch state intact', () => {
  const history = createWatchHistory(() => ({
    getItem: () => null,
    setItem() { throw new Error('Storage full'); },
  }));
  assert.throws(() => history.toggle(key), /Storage full/);
  assert.equal(history.has(key), false);
});
