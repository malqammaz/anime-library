import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { missing } from './scraping/plan.mjs';
import { source, providers } from './scraping/sources/providers.mjs';
import { releaseStorage } from './scraping/mirror/release-storage.mjs';

const repo = 'malqammaz/anime-library';
let job = null;
export const syncing = () => Boolean(job?.running);
export async function dashboard(anime) {
  const token = process.env.GITHUB_TOKEN;
  const headers = token ? { Authorization: 'Bearer ' + token } : {};
  const stats = { job, storage: null, action: null };
  const request = async (path) => {
    const response = await fetch('https://api.github.com/repos/' + repo + path, {
      headers,
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) throw Error('GitHub ' + response.status);
    return response.json();
  };
  let assets;
  await Promise.allSettled([
    request('/actions/workflows/sync-library.yml/runs?per_page=1').then((data) => {
      const run = data.workflow_runs[0];
      if (run) stats.action = { state: run.conclusion || run.status, url: run.html_url };
    }),
    (async () => {
      const files = token
        ? await releaseStorage(repo, token).list()
        : (await request('/releases/tags/episode-videos')).assets;
      assets = new Set(
        files.filter((f) => f.size > 0 && f.state === 'uploaded').map((f) => f.browser_download_url),
      );
      stats.storage = files.reduce((sum, f) => sum + f.size, 0);
    })(),
  ]);
  stats.anime = anime.map(({ episodes, ...row }) => {
    episodes ??= [];
    const gaps = missing({ ...row, episodes });
    const broken = episodes.filter(
      (e) =>
        !e.links.length ||
        e.links.some((l) => assets && l.type === 'github-video' && !assets.has(l.url)),
    );
    const disabled = Object.keys(providers).filter((name) => !source(row, name));
    return { ...row, gaps, broken: broken.map((e) => e.number), disabled };
  });
  return stats;
}

export function runOne(id, episode) {
  if (job?.running) return false;
  const child = spawn(
    process.execPath,
    [fileURLToPath(new URL('./scraping/sync-library.mjs', import.meta.url))],
    {
      stdio: 'inherit',
      env: { ...process.env, SYNC_ANIME_ID: String(id), SYNC_EPISODE: String(episode || '') },
    },
  );
  job = { id, episode, running: true };
  child.on('error', () => {
    job = { id, episode, running: false, ok: false };
  });
  child.on('close', (code) => {
    job = { id, episode, running: false, ok: code === 0 };
  });
  return true;
}

export async function checkProviders(row) {
  return Promise.all(
    Object.keys(providers).map(async (name) => {
      const url = source(row, name);
      if (!url) return name + ' · معطّل أو غير مضبوط';
      try {
        const response = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(12000) });
        await response.body?.cancel();
        return name + ' · HTTP ' + response.status;
      } catch {
        return name + ' · تعذّر الوصول';
      }
    }),
  );
}
