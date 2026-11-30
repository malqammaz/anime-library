import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createCatalogClient} from '../supabase-catalog.js';
import {catalogRequest} from './catalog-storage.mjs';

test('reads the public catalog with the public key and no authorization token', async () => {
  const row = {revision: 0, document: {anime: [{title: 'Test'}]}};
  const catalog = createCatalogClient({
    url: 'https://example.com', apiKey: 'public-key',
    fetchImpl: async (url, options) => {
      assert.equal(url.pathname, '/rest/v1/anime_catalog');
      assert.equal(options.headers.apikey, 'public-key');
      assert.equal(options.headers.Authorization, undefined);
      return Response.json([row]);
    },
  });
  assert.deepEqual(await catalog.load(), row);
});

test('checks the prior revision and handles rejected writes as conflicts', async () => {
  const document = {anime: []};
  const catalog = createCatalogClient({
    url: 'https://example.com', apiKey: 'public-key', accessToken: 'session-token',
    fetchImpl: async (url, options) => {
      assert.equal(url.searchParams.get('revision'), 'eq.3');
      assert.equal(options.headers.Authorization, 'Bearer session-token');
      assert.deepEqual(JSON.parse(options.body), {document, revision: 4});
      return Response.json([]);
    },
  });
  await assert.rejects(catalog.save(document, 3), {status: 409});
});

test('adapts the workflow data and revision without altering the catalog', async () => {
  const document = {anime: [{title: 'أنمي'}]};
  const request = catalogRequest({
    async load() { return {document, revision: 3}; },
    async save(data, revision) {
      assert.deepEqual(data, document);
      assert.equal(revision, 3);
      return 4;
    },
  });
  const file = await request('GET');
  assert.equal(await request('PUT', file), 4);
});
