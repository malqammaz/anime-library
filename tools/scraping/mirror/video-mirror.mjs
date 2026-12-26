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
const blockCooldown = 24 * 60 * 60 * 1000;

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
    anime4up,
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
  const deniedSlayer = new Set();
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
    const fourth = anime4up?.index.get(show.catalogId)?.get(numberOf(episode.number));
    const fingerprint = url && createHash('sha256').update(url).digest('hex');
    // A block applies only to the failed URL. Untimed legacy markers get a fresh attempt.
    const age = Date.now() - Date.parse(episode.blockedMirrorAt);
    const skip = url && !replacements.has(key) && !settings.retryBlocked &&
      episode.blockedMirrorSource === fingerprint && age >= 0 && age < blockCooldown;
    let directory, writingRelease = false;
    try {
      directory = await mkdtemp(join(tmpdir(), 'anime-video-'));
      let file;
      const options = show.provider_options;
      const providers = ['yalanime','anime_slayer','anime4up'];
      const manual = providers.some(name => options?.[name]?.priority != null);
      const last = preferred.get(show.catalogId) ?? show.last_video_source;
      const rank = name => manual ? (options?.[name]?.priority ?? providers.indexOf(name)+1)
        : name === last ? 0 : providers.indexOf(name)+1;
      const order = [...providers].sort((a,b) => rank(a)-rank(b));
      const attempted = new Set(skip ? [url] : []);
      const fromMega = async (raw, end, previous) => {
        const link = megaLink(raw);
        if (!link || attempted.has(link)) throw previous || Error('No distinct MEGA link');
        attempted.add(link);
        return download(link, directory, end, progress, settings.downloadMinutes);
      };
      let used, checked, failure;
      for (const name of order) {
        if (Date.now() >= deadline) throw Error('Video mirror deadline reached');
        try {
          if (name === 'yalanime' && url && !skip && !attempted.has(url)) {
            attempted.add(url);
            file = await retry(() => download(url, directory, deadline, progress, settings.downloadMinutes), deadline);
          } else if (name === 'anime_slayer' && alternate && !deniedSlayer.has(show.catalogId)) {
            file = await fallback.download(alternate, numberOf(episode.number), directory,
              deadline, settings.downloadMinutes, fromMega);
          } else if (name === 'anime4up' && fourth) {
            const raw = await anime4up.read(fourth, deadline, numberOf(episode.number));
            file = await fromMega(raw, deadline);
          } else continue;
          checked = await inspect(file.path);
          used = name;
          break;
        } catch (error) {
          if (name === 'yalanime' && /\bEBLOCKED\b/.test(error.message)) blocked.set(key, {
            fingerprint, at: new Date().toISOString(),
          });
          failure = Error(name + ': ' + error.message.split('\n')[0].replace(/https?:\/\/\S+/g,'[URL]'));
          if (name === 'anime_slayer' && /HTTP 403/.test(error.message)) {
            show.slayer_cooldown = {address:source(show, name), until:Date.now()+6*60*60*1000};
            deniedSlayer.add(show.catalogId);
          }
          progress(name + ' unavailable: ' + failure.message.slice(0, 200));
        }
      }
      if (!used) throw failure || Error(skip ? 'MEGA blocked this source. Retry after ' + new Date(Date.parse(episode.blockedMirrorAt) + blockCooldown).toISOString() : 'No supported video source');
      const { path, extension } = file;
      const { size, digest } = checked;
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
      writingRelease = true;
      // Keep a working copy until its validated replacement has been committed.
      const name = (available.has(key) || assets.some(a => a.name === releaseKey + extension && a.state === 'uploaded') ? episodeAssetKey(releaseKey + ':' + digest, episode.number) : releaseKey) + extension;
      for (const asset of assets.filter((asset) => asset.name === name && asset.state === 'starter')) {
        await storage.remove(asset.id);
        assets.splice(assets.indexOf(asset), 1);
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
        ...(writingRelease && {fatal:true}),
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
      source(original, 'anime_slayer') === source(show, 'anime_slayer') &&
      source(original, 'anime4up') === source(show, 'anime4up')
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
        for (const provider of [fallback, anime4up]) {
          const candidates = provider?.index.get(show.catalogId);
          if (!candidates) continue;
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
          const block = blocked.get(key);
          if (block) {
            episode.blockedMirrorSource = block.fingerprint;
            episode.blockedMirrorAt = block.at;
          }
          continue;
        }
        delete episode.blockedMirrorSource;
        delete episode.blockedMirrorAt;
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
