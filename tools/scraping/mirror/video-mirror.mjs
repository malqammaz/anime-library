import { retry } from '../plan.mjs';
import { inspectInventory, requested } from './inventory.mjs';
import { createHash } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { assetKey, source } from '../sources/providers.mjs';
import { numberOf } from '../catalog/library-merge.mjs';

import { readSettings } from '../sync-settings.mjs';

import { downloadMega, megaLink } from './mega.mjs';
import { inspectVideo } from './inspect-video.mjs';
import { assetPattern, episodeAssetKey, uploadedVideos } from './assets.mjs';
export { episodeAssetKey, uploadedVideos } from './assets.mjs';
export { releaseStorage } from './release-storage.mjs';
const linkType = 'github-video';
// Release filenames remain stable. Queue entries must also distinguish catalog records.
const jobKey = (show, releaseKey) => JSON.stringify([show.catalogId, releaseKey]);
function latestEpisodes(library, limit, only, requests = []) {
  const entries = new Map();
  for (const show of library.anime) {
    const key = assetKey(show);
    if (!key) continue;
    const latest = [...(show.episodes ?? [])]
      .sort((a, b) => numberOf(b.number) - numberOf(a.number))
      .filter((episode, i) => only || i < limit || requested(requests, show, episode));
    for (const episode of latest) {
      if (only && numberOf(episode.number) !== only) continue;
      const releaseKey = episodeAssetKey(key, episode.number);
      entries.set(jobKey(show, releaseKey), { show, episode, releaseKey });
    }
  }
  return entries;
}

export async function prepareVideos(
  library,
  {
    storage,
    assets: listedAssets,
    deadline,
    failures,
    settings = readSettings(),
    download = downloadMega,
    inspect = inspectVideo,
    fallback,
    requests = [],
    log = console.log,
  },
) {
  const episodes = latestEpisodes(library, settings.episodesPerAnime, settings.only, requests);
  const blocked = new Map();
  log(`[Video mirror] Checking existing GitHub assets for ${episodes.size} episodes`);
  const assets = listedAssets ?? (await storage.list());
  const { valid } = inspectInventory(assets, library);
  const byReleaseKey = uploadedVideos([...valid.values()]);
  const available = new Map();
  const replacements = new Set();
  const refreshed = new Set();
  const manualRequests = requests.filter(r => !r.repair && r.episode != null);
  const preferred = new Map();
  for (const [key, { show, episode, releaseKey }] of episodes) {
    const existing = episode.links.map(l => valid.get(l.url)).find(Boolean) ?? byReleaseKey.get(releaseKey);
    if (existing) available.set(key, existing);
    if (requested(manualRequests, show, episode)) replacements.add(key);
  }

  async function processEpisode([key, { show, episode, releaseKey }], position) {
    const title = String(show.title ?? show.catalogId).replace(/[\r\n]/g, ' ');
    const progress = (message) =>
      log(`[Video ${position}/${episodes.size}] ${title}, episode ${episode.number}: ${message}`);
    if (available.has(key) && !replacements.has(key)) {
      progress('Already on GitHub, skipping download');
      return;
    }
    const url =
      source(show, 'yalanime') && episode.links.map((link) => megaLink(link.url)).find(Boolean);
    const alternate = fallback?.index.get(show.catalogId)?.get(numberOf(episode.number));
    const fingerprint = url && createHash('sha256').update(url).digest('hex');
    const skip = url && !replacements.has(key) && !settings.retryBlocked && episode.blockedMirrorSource === fingerprint;
    let directory;
    try {
      directory = await mkdtemp(join(tmpdir(), 'anime-video-'));
      let file;
      const options = show.provider_options;
      const manual = options?.anime_slayer?.priority != null || options?.yalanime?.priority != null;
      const preferSlayer = alternate && (manual
        ? (options?.anime_slayer?.priority ?? 2) < (options?.yalanime?.priority ?? 1)
        : (preferred.get(show.catalogId) ?? show.last_video_source) === 'anime_slayer');
      let used = 'yalanime';
      if (preferSlayer) {
        try {
          used = 'anime_slayer';
          file = await fallback.download(
            alternate,
            numberOf(episode.number),
            directory,
            deadline,
            settings.downloadMinutes,
            (raw, end, err) => {
              const other = megaLink(raw);
              if (!other) throw err;
              return download(other, directory, end, progress, settings.downloadMinutes);
            },
          );
        } catch (error) {
          if (!url || skip) throw Error('Preferred provider unavailable');
          progress('Falling back to Yalanime');
        }
      }
      if (!file && url && !skip) {
        progress('Downloading from MEGA');
        try {
          used = 'yalanime';
          file = await retry(() => download(url, directory, deadline, progress, settings.downloadMinutes), deadline);
        } catch (error) {
          if (/\bEBLOCKED\b/.test(error.message)) blocked.set(key, fingerprint);
          if (!alternate || preferSlayer) throw error;
          progress('MEGA download failed');
        }
      }
      if (!file) {
        if (!alternate)
          throw new Error(skip ? 'Previously blocked source; skipped' : 'No supported MEGA file link');
        progress('Trying Anime Slayer');
        try {
          const tryMega = (raw, end, previousError) => {
            const other = megaLink(raw);
            if (!other || other === url) throw previousError;
            progress('Trying a different MEGA file from Anime Slayer');
            return download(other, directory, end, progress, settings.downloadMinutes);
          };
          used = 'anime_slayer';
          file = await fallback.download(
            alternate,
            numberOf(episode.number),
            directory,
            deadline,
            settings.downloadMinutes,
            tryMega,
          );
        } catch (error) {
          // Never persist temporary CDN URLs in reports.
          throw new Error(
            'Anime Slayer unavailable: ' +
              error.message.split('\n')[0].replace(/https?:\/\/\S+/g, '[URL]'),
          );
        }
      }
      const { path, extension } = file;
      const { size, digest } = await inspect(path);
      preferred.set(show.catalogId, used);
      const duplicate = assets.find(
        (a) =>
          a.state === 'uploaded' && a.browser_download_url && a.digest === digest && a.size === size && assetPattern.test(a.name),
      );
      if (duplicate) {
        available.set(key, duplicate);
        refreshed.add(key);
        return;
      }
      // Keep a working copy until its validated replacement has been committed.
      const name = (available.has(key) || assets.some(a => a.name === releaseKey + extension && a.state === 'uploaded') ? episodeAssetKey(releaseKey + ':' + digest, episode.number) : releaseKey) + extension;
      for (const asset of assets.filter((asset) => asset.name === name && asset.state === 'starter')) {
        await storage.remove(asset.id);
      }
      progress('Uploading to GitHub Releases');
      const asset = await storage.upload(name, path, deadline);
      if (
        asset.state !== 'uploaded' ||
        !asset.browser_download_url ||
        asset.size !== size ||
        (asset.digest && asset.digest !== digest)
      )
        throw new Error('GitHub did not confirm the upload');
      available.set(key, asset);
      assets.push(asset);
      refreshed.add(key);
      progress('Upload complete');
    } catch (error) {
      progress(`Failed: ${String(error.message).replace(/[\r\n]/g, ' ')}`);
      failures.push({
        catalogId: show.catalogId,
        title: show.title,
        episode: episode.number,
        error: error.message,
      });
    } finally {
      if (directory) await rm(directory, { recursive: true, force: true });
    }
  }

  const queue = [...episodes].filter(([key]) => replacements.has(key) || !available.has(key));
  for (const request of requests) {
    if (request.episode != null && ![...episodes.values()].some(({show, episode}) =>
        requested([request], show, episode))) {
      failures.push({catalogId: request.anime_id, episode: request.episode, error: 'Requested episode unavailable'});
    }
  }
  let position = 0;
  async function worker() {
    while (position < queue.length && Date.now() < deadline) {
      const index = position++;
      await processEpisode(queue[index], index + 1);
    }
  }
  await Promise.all(Array.from({ length: Math.min(settings.parallelDownloads, queue.length) }, worker));
  if (position < queue.length) {
    log(`[Video mirror] Time limit reached with ${queue.length - position} episodes remaining`);
    failures.push({ error: 'Video mirror time limit reached; remaining episodes will be retried' });
  }

  const configured = new Map(library.anime.map((show) => [show.catalogId, show]));
  function unchanged(show) {
    const original = configured.get(show.catalogId);
    return (
      original &&
      assetKey(original) === assetKey(show) &&
      source(original, 'anime_slayer') === source(show, 'anime_slayer')
    );
  }
  let linkedAssets = new Set();
  const completedRequests = new Set();
  return {
    completedRequests,
    apply(current) {
      // A revision conflict can reapply this result to a different catalog.
      completedRequests.clear();
      linkedAssets = new Set();
      for (const show of current.anime) {
        const key = assetKey(show);
        if (!key || !unchanged(show)) continue;
        if (!show.title && configured.get(show.catalogId).title)
          show.title = configured.get(show.catalogId).title;
        const candidates = fallback?.index.get(show.catalogId);
        if (candidates) {
          const numbers = new Set((show.episodes ??= []).map((e) => numberOf(e.number)));
          for (const number of candidates.keys()) {
            const id = jobKey(show, episodeAssetKey(key, number));
            if (episodes.get(id)?.episode.fallbackOnly && available.has(id) && !numbers.has(number)) {
              show.episodes.push({ number, title: 'الحلقة ' + number, links: [] });
            }
          }
          show.episodes.sort((a, b) => numberOf(a.number) - numberOf(b.number));
        }
      }
      for (const [key, { show, episode }] of latestEpisodes(
        current,
        settings.episodesPerAnime,
        settings.only,
        requests,
      )) {
        if (!unchanged(show)) continue;
        if (preferred.has(show.catalogId)) show.last_video_source = preferred.get(show.catalogId);
        const asset = available.get(key);
        if (!asset) {
          // Retain the last URL for reconciliation, but never offer a known missing video.
          for (const link of episode.links) {
            if (link.type === linkType) link.releaseMissing = true;
          }
          const fingerprint = blocked.get(key);
          if (fingerprint) episode.blockedMirrorSource = fingerprint;
          continue;
        }
        delete episode.blockedMirrorSource;
        linkedAssets.add(asset.id);
        // A retained old file is not evidence that a requested replacement succeeded.
        if (refreshed.has(key)) {
          for (const request of manualRequests)
            if (requested([request], show, episode)) completedRequests.add(request.id);
        }
        episode.links = episode.links.filter((link) => link.type !== linkType);
        episode.links.unshift({
          url: asset.browser_download_url,
          label: 'تحميل من GitHub',
          type: linkType,
          quality: '',
        });
      }
    },
    get linkedCount() {
      return linkedAssets.size;
    },
  };
}
