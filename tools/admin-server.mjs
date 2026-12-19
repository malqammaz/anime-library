import { dashboard, runOne, checkProviders } from './dashboard.mjs';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { callRpc } from '../supabase-client.js';
import { workflowDatabase } from './scraping/catalog/catalog-database.mjs';
import { providers, source } from './scraping/sources/providers.mjs';

const database = workflowDatabase();
const apiKey = process.env.SUPABASE_CATALOG_SECRET;
const origin = 'http://127.0.0.1:4317';
const names = Object.keys(providers);

createServer(async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; frame-ancestors 'none'; style-src 'unsafe-inline'",
  );
  const json = (status, data) => {
    res.writeHead(status, { 'Content-Type': 'application/json' });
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
      const { revision, document } = await database.load();
      if (document.anime.some((a) => !Object.hasOwn(a, 'source_urls')))
        throw Error('Migration required');
      return json(200, { revision, names, ...(await dashboard(document.anime)) });
    }
    if (
      req.method !== 'POST' ||
      !['/sources', '/settings', '/sync', '/health'].includes(req.url) ||
      req.headers.origin !== origin ||
      req.headers['content-type'] !== 'application/json'
    )
      return json(403, {});
    let body = '';
    req.setEncoding('utf8');
    for await (const part of req) {
      body += part;
      if (body.length > 16384) return json(413, {});
    }
    const { id, title, revision, urls, episode, settings } = JSON.parse(body);
    if (req.url !== '/sources') {
      const current = await database.load();
      const row = current.document.anime.find((a) => String(a.catalogId) === String(id));
      if (!row || revision !== current.revision) return json(409, {});
      if (req.url === '/health') return json(200, await checkProviders(row));
      if (req.url === '/sync') {
        if (episode != null && (!Number.isSafeInteger(episode) || episode < 1)) return json(400, {});
        return json(runOne(row.catalogId, episode) ? 202 : 409, {});
      }
      const { status, total_episodes, next_episode_at, series, sync_enabled, provider_options } =
        settings;
      if (
        !['airing', 'completed', 'paused'].includes(status) ||
        typeof sync_enabled !== 'boolean' ||
        typeof series !== 'string' ||
        series.length > 100 ||
        (total_episodes !== null &&
          (!Number.isInteger(total_episodes) || total_episodes < 1 || total_episodes > 10000)) ||
        (next_episode_at && !Number.isFinite(Date.parse(next_episode_at)))
      )
        return json(400, {});
      const options = { ...row.provider_options };
      for (const name of names) {
        const { enabled, priority } = provider_options[name];
        if (typeof enabled !== 'boolean' || ![1, 2].includes(priority)) return json(400, {});
        options[name] = { enabled, priority };
      }
      Object.assign(row, {
        status,
        total_episodes,
        next_episode_at,
        series,
        sync_enabled,
        provider_options: options,
      });
      await database.save({ anime: [row] }, revision);
      return json(200, {});
    }
    const changes = {};
    for (const name of names) {
      const value = urls[name].trim();
      if (value && !source({ source_urls: { [name]: value } }, name)) return json(400, { error: name });
      changes[name] = value || null;
    }
    if (id === null && !Object.values(changes).some(Boolean)) return json(400, { error: 'URL' });
    const result = await callRpc(
      'edit_anime_sources',
      {
        target_id: id,
        expected_revision: revision,
        changes,
        new_title: title,
      },
      { apiKey, token: apiKey.startsWith('eyJ') ? apiKey : undefined },
    );
    json(result === null ? 409 : 200, {});
  } catch (error) {
    console.error(error.message);
    json(error.status === 409 ? 409 : 500, {});
  }
}).listen(4317, '127.0.0.1', () => console.log(origin));
