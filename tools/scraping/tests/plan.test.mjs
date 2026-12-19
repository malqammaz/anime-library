import test from 'node:test';
import assert from 'node:assert/strict';

import { due, missing, retry, health } from '../plan.mjs';

test('completed series, upcoming releases and gaps obey schedule and targeted overrides', () => {
  const show = {
    catalogId: 7,
    status: 'completed',
    total_episodes: 3,
    episodes: [1, 3].map((number) => ({ number, links: [{}] })),
  };
  assert.deepEqual(missing(show), [2]);
  assert.equal(due(show, 0), true);
  show.episodes.push({ number: 2, links: [{}] });
  assert.equal(due(show, 0), false);
  show.status = 'airing';
  show.next_episode_at = '2030-01-01T00:00:00Z';
  assert.equal(due(show, 0), false);
  assert.equal(due(show, Date.parse(show.next_episode_at)), true);
  show.sync_enabled = false;
  assert.equal(due(show, 0, '7'), true);
  assert.equal(due(show, 0, '8'), false);
  assert.equal(due(show, 0), false);
});
test('temporary errors back off, permanent errors stop, log is bounded', async () => {
  const waits = [],
    row = {};
  let count = 0;
  await retry(
    async () => {
      if (count++ < 2) throw Error('HTTP 503');
    },
    Date.now() + 10000,
    (n) => waits.push(n),
  );
  assert.deepEqual(waits, [1000, 2000]);
  await assert.rejects(
    retry(() => {
      throw Error('HTTP 404');
    }, Infinity),
    /404/,
  );
  for (let i = 0; i < 15; i++) health(row, 'failed');
  health(row, null);
  assert.equal(row.sync_log.length, 12);
  assert.equal(row.last_error, null);
});
