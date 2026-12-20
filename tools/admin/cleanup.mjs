import { callRpc } from '../../supabase-client.js';
import { releaseStorage } from '../scraping/mirror/release-storage.mjs';

const repo = 'malqammaz/anime-library';
const prefix = 'https://github.com/' + repo + '/releases/download/episode-videos/';
const apiKey = process.env.SUPABASE_CATALOG_SECRET;
const token = process.env.GITHUB_TOKEN;
const rpc = (name, body) => callRpc(name, body, {
  apiKey, token: apiKey?.startsWith('eyJ') ? apiKey : undefined,
});
const queue = (completed = []) => rpc('admin_video_cleanup', { completed });

export function inventory({ revision, document }) {
  const owners = new Map();
  for (const row of document.anime) {
    for (const episode of row.episodes) {
      for (const link of episode.links) {
        const url = link.url?.split(/[?#]/)[0];
        if (!owners.has(url)) owners.set(url, new Set());
        owners.get(url).add(row.catalogId);
      }
    }
  }
  const anime = document.anime.map(({ catalogId: id, title, episodes }) => {
    const files = new Set();
    for (const episode of episodes) {
      for (const link of episode.links) {
        if (link.type === 'github-video' && link.url?.startsWith(prefix)
          && owners.get(link.url)?.size === 1) files.add(link.url);
      }
    }
    return { id, title: title || '#' + id, episodes: episodes.length, numbers: episodes.map(e => String(e.number)), files: files.size };
  });
  return { revision, anime };
}

export async function cleanup() {
  const urls = await queue();
  if (!urls.length || !token) return urls.length;
  const storage = releaseStorage(repo, token);
  const assets = await storage.list({ required: true });
  const byUrl = new Map(assets.map(a => [a.browser_download_url, a.id]));
  const done = [];
  try {
    for (const url of urls) {
      const id = byUrl.get(url);
      if (!url.startsWith(prefix)) continue;
      if (id !== undefined) {
        if (!Number.isSafeInteger(id)) throw Error('Invalid asset id');
        await storage.remove(id, { required: true });
      } else if (assets.some(a => prefix + a.name === url)) {
        throw Error('Unexpected asset URL');
      }
      done.push(url);
    }
  } finally {
    if (done.length) await queue(done);
  }
  return (await queue()).length;
}

let busy = false;
export const deleting = () => busy;
export async function handleDeletion(path, body, database, syncing, json) {
  if (path === '/delete-list') {
    return json(200, { ...inventory(await database.load()), pending: (await queue()).length,
      immediate: Boolean(token) });
  }
  if (busy || syncing()) return json(409, {});
  busy = true;
  try {
    if (path === '/delete-episode') {
      const { id, number, revision, confirmation, skipSync } = body;
      if (!Number.isSafeInteger(id) || id < 1 || !Number.isSafeInteger(revision) ||
          typeof number !== 'string' || !/^\d+(?:\.\d+)?$/.test(number) ||
          typeof skipSync !== 'boolean' || confirmation !== 'حذف الحلقة ' + number)
        return json(400, {});
      const next = await rpc('admin_delete_episode', {
        target_id: id, target_number: number, expected_revision: revision, skip_sync: skipSync,
      });
      if (next === null) return json(409, {});
    } else if (path === '/delete-anime') {
      const { id, revision, confirmation } = body;
      if (!Number.isSafeInteger(id) || id < 1 || confirmation !== 'حذف ' + id ||
          !Number.isSafeInteger(revision)) return json(400, {});
      const next = await rpc('admin_delete_anime', { target_id: id, expected_revision: revision });
      if (next === null) return json(409, {});
    }
    try {
      return json(200, { pending: await cleanup() });
    } catch (error) {
      console.error(error.message);
      return json(200, { pending: null });
    }
  } finally {
    busy = false;
  }
}
