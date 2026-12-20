import test from 'node:test';
import assert from 'node:assert/strict';
import { setImmediate as tick } from 'node:timers/promises';
import { collectCatalog } from '../catalog/collect-catalog.mjs';

function fixture(count) {
  const anime = Array.from({ length: count }, (_, i) => ({
    catalogId: i + 1,
    title: 'Series ' + i,
    source_urls: { yalanime: 'https://yalanime.com/anime/show-' + i },
    episodes: [],
  }));
  let document = { anime }, revision = 0;
  const reads = [];
  const database = {
    async load() {
      reads.push(revision);
      return { document: structuredClone(document), revision };
    },
    async save(next, expected) {
      await tick();
      if (revision !== expected) throw Object.assign(Error('stale'), { status: 409 });
      document = next;
      return ++revision;
    },
  };
  let active = 0, peak = 0;
  async function collect(show) {
    peak = Math.max(peak, ++active);
    await tick();
    active--;
    return {
      ...show, originalUrl: show.source_urls.yalanime,
      episodes: [{ number: 1, links: [{ url: 'https://example.org/1' }] }],
    };
  }
  return {
    database, reads, snapshot: () => document, peak: () => peak,
    run: () => collectCatalog(anime, { database, deadline: Date.now() + 60000, mirrorEnabled: true, collect }),
  };
}

test('parallel collection serializes the entire read-merge-save operation', async () => {
  const f = fixture(8);
  const result = await f.run();
  assert.equal(f.peak(), 2);
  assert.deepEqual(f.reads, [0, 1, 2, 3, 4, 5, 6, 7]);
  assert.equal(result.saved.addedEpisodes, 8);
  assert.ok(f.snapshot().anime.every(show => show.episodes.length === 1));
});

test('an external edit survives a revision conflict and subsequent checkpoints', async () => {
  const f = fixture(2);
  const save = f.database.save;
  let edited = false;
  f.database.save = async (next, revision) => {
    if (!edited) {
      edited = true;
      const external = structuredClone(f.snapshot());
      external.anime[0].title = 'Phone edit';
      await save(external, revision);
    }
    return save(next, revision);
  };
  await f.run();
  assert.deepEqual(f.reads, [0, 1, 2]);
  assert.equal(f.snapshot().anime[0].title, 'Phone edit');
  assert.ok(f.snapshot().anime.every(show => show.episodes.length === 1));
});

test('a failed checkpoint stops queued writes', async () => {
  const f = fixture(3);
  f.database.save = async () => { throw Error('offline'); };
  await assert.rejects(f.run(), /Catalog database write failed: offline/);
  await tick();
  assert.deepEqual(f.reads, [0]);
});
