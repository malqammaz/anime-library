import test from 'node:test';
import assert from 'node:assert/strict';
import { combineSeasons } from '../frontend/src/utils/seasons.ts';
import { decodeCatalog, readCatalogCache, writeCatalogCache } from '../frontend/src/utils/catalogCache.ts';
import { episodeHref, parseLibraryRoute } from '../frontend/src/routing.ts';
import { watchIdentity } from '../watch-history.js';
import { keyFor, episodeEntries, resumeFor } from '../frontend/src/player/progressSummary.ts';

function season(id, count) {
  return { catalogId: String(id), title: 'Show ' + id, episodes: Array.from({ length: count },
    (_, i) => ({ number: String(i + 1), links: [] })) };
}
const links = { 5: { parent: '9', number: 2 } };

test('20 + 11 episodes, same source keys and deep links across the boundary', () => {
  const raw = { anime: [season(5, 11), season(9, 20)] };
  const snapshot = decodeCatalog({ document: raw, revision: 1, seasons: links });
  const cache = new Map();
  writeCatalogCache({setItem: cache.set.bind(cache)}, snapshot);
  const {document, seasons} = readCatalogCache({getItem: cache.get.bind(cache)});
  const library = combineSeasons(document, seasons);
  assert.equal(library.anime.length, 1);
  const [show] = library.anime;
  assert.deepEqual(show.episodes.map(e => e.number), Array.from({length:31}, (_,i) => i + 1));
  const next = show.episodes[20];
  assert.equal(next.title, 'الحلقة 21');
  const original = document.anime[0];
  const item = original.episodes[0];
  assert.deepEqual(watchIdentity(show, next), watchIdentity(original, item));
  assert.equal(keyFor(show, next), keyFor(original, item));
  assert.notEqual(keyFor(show, next), keyFor(show, show.episodes[0]));
  const hash = '#' + episodeHref(show, 0, next, 20).slice(1);
  assert.deepEqual(parseLibraryRoute(hash, library), {ai:0, ei:20});
  const watched = new Set(show.episodes.slice(0, 20).map(e => watchIdentity(show, e).key));
  assert.equal(resumeFor(episodeEntries(show, 0, watched, {})).item, next);
  document.anime[1].episodes.push({number:21,links:[]});
  assert.equal(parseLibraryRoute(hash, combineSeasons(document, seasons)).ei, 21);
  assert.equal(parseLibraryRoute(hash, combineSeasons(document, {})).ei, 0);
});

test('sorts by season and local number, keeps unrelated titles and missing parents', () => {
  const third = season(3, 2);
  third.episodes.reverse();
  const raw = {anime:[third, season(9, 1), season(5, 0), season(7, 2)]};
  const library = combineSeasons(raw, {...links, 3:{parent:'9',number:3}, 7:{parent:'8',number:2}});
  assert.equal(library.anime.length, 2);
  assert.equal(library.anime[0].episodes[1].origin.number, '1');
  assert.equal(library.anime[1].catalogId, '7');
});
