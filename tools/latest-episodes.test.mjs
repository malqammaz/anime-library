import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';
import {setImmediate as tick} from 'node:timers/promises';
import {parseHTML} from 'linkedom';
import test from 'node:test';
import assert from 'node:assert/strict';

test('pagination retries the same cursor and renders the final page once', async () => {
  const html = await readFile(new URL('../latest-episodes.html', import.meta.url), 'utf8');
  const source = await readFile(new URL('../latest-episodes.js', import.meta.url), 'utf8');
  const {document} = parseHTML(html);
  const page = Array.from({length: 6}, (_, i) => ({
    anime_id: 1, number: String(6-i), added_at: '2026-12-01T00:00:00Z', position: 6-i,
  }));
  const queries = [];
  const fetch = async url => {
    if (typeof url === 'string') return Response.json({workflow_runs: [{updated_at: page[0].added_at}]});
    queries.push(url.search);
    if (queries.length === 2) return new Response(null, {status: 503});
    return Response.json(queries.length === 1 ? page : page.slice(5));
  };
  runInNewContext(source, {document, fetch, URL, URLSearchParams, AbortSignal, Intl});
  await tick();
  const more = document.getElementById('more');
  assert.equal(document.querySelectorAll('#episodes li').length, 5);
  assert.equal(document.getElementById('checked').hidden, false);
  more.click();
  await tick();
  assert.equal(document.querySelectorAll('#episodes li').length, 5);
  more.click();
  await tick();
  assert.equal(queries[1], queries[2]);
  assert.match(decodeURIComponent(queries[2]), /position\.lt\.2/);
  assert.equal(document.querySelectorAll('#episodes li').length, 6);
  assert.equal(more.hidden, true);
});
