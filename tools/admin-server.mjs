import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {callRpc} from '../supabase-client.js';
import {workflowDatabase} from './scraping/catalog/catalog-database.mjs';
import {providers, source} from './scraping/sources/providers.mjs';

const database = workflowDatabase();
const apiKey = process.env.SUPABASE_CATALOG_SECRET;
const origin = 'http://127.0.0.1:4317';
const names = Object.keys(providers);

createServer(async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Security-Policy', "default-src 'self'; frame-ancestors 'none'; style-src 'unsafe-inline'");
  const json = (status, data) => {
    res.writeHead(status, {'Content-Type': 'application/json'});
    res.end(JSON.stringify(data));
  };
  if (req.headers.host !== new URL(origin).host) return json(403, {});
  try {
    if (req.method === 'GET' && ['/', '/?saved', '/admin.js'].includes(req.url)) {
      const html = req.url !== '/admin.js';
      res.setHeader('Content-Type', html ? 'text/html; charset=utf-8' : 'text/javascript');
      return res.end(await readFile(new URL(html ? 'admin.html' : 'admin.js', import.meta.url)));
    }
    if (req.method === 'GET' && req.url === '/sources') {
      const {revision, document} = await database.load();
      if (document.anime.some(a => !Object.hasOwn(a, 'source_urls'))) throw Error('Migration required');
      return json(200, {revision, names, anime: document.anime.map(({catalogId,title,source_urls}) =>
        ({catalogId,title,source_urls}))});
    }
    if (req.method !== 'POST' || req.url !== '/sources' || req.headers.origin !== origin ||
        req.headers['content-type'] !== 'application/json') return json(403, {});
    let body = '';
    req.setEncoding('utf8');
    for await (const part of req) {
      body += part;
      if (body.length > 16384) return json(413, {});
    }
    const {id, title, revision, urls} = JSON.parse(body);
    const changes = {};
    for (const name of names) {
      const value = urls[name].trim();
      if (value && !source({source_urls: {[name]: value}}, name)) return json(400, {error: name});
      changes[name] = value || null;
    }
    if (id === null && !Object.values(changes).some(Boolean)) return json(400, {error:'URL'});
    const result = await callRpc('edit_anime_sources', {
      target_id:id, expected_revision:revision, changes, new_title:title,
    }, {apiKey, token:apiKey.startsWith('eyJ') ? apiKey : undefined});
    json(result === null ? 409 : 200, {});
  } catch (error) {
    console.error(error.message);
    json(500, {});
  }
}).listen(4317, '127.0.0.1', () => console.log(origin));
