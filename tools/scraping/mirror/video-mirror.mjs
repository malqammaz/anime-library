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
function latestEpisodes(library, limit, only) {
  const entries = new Map();
  for (const show of library.anime) {
    const key = assetKey(show);
    if (!key) continue;
    const latest = [...(show.episodes ?? [])]
      .sort((a, b) => numberOf(b.number) - numberOf(a.number))
      .slice(0, only ? Infinity : limit);
    for (const episode of latest) {
      if (only && numberOf(episode.number) !== only) continue;
      entries.set(episodeAssetKey(key, episode.number), { show, episode });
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
    fallback,
    log = console.log,
  },
) {
  const episodes = latestEpisodes(library, settings.episodesPerAnime, settings.only);
  const blocked = new Map();
  log(`[Video mirror] Checking existing GitHub assets for ${episodes.size} episodes`);
  const assets = listedAssets ?? (await storage.list());
  const available = uploadedVideos(assets);

  async function processEpisode([key, { show, episode }], position) {
    const title = String(show.title ?? show.catalogId).replace(/[\r\n]/g, ' ');
    const progress = (message) =>
      log(`[Video ${position}/${episodes.size}] ${title}, episode ${episode.number}: ${message}`);
    if (available.has(key)) {
      progress('Already on GitHub, skipping download');
      return;
    }
    const url =
      source(show, 'yalanime') && episode.links.map((link) => megaLink(link.url)).find(Boolean);
    const alternate = fallback?.index.get(show.catalogId)?.get(numberOf(episode.number));
    const fingerprint = url && createHash('sha256').update(url).digest('hex');
    const skip = url && !settings.retryBlocked && episode.blockedMirrorSource === fingerprint;
    let directory;
    try {
      directory = await mkdtemp(join(tmpdir(), 'anime-video-'));
      let file;
      const options = show.provider_options;
      const preferSlayer =
        alternate && (options?.anime_slayer?.priority ?? 2) < (options?.yalanime?.priority ?? 1);
      if (preferSlayer) {
        try {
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
          file = await download(url, directory, deadline, progress, settings.downloadMinutes);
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
      const { size, digest } = await inspectVideo(path);
      const duplicate = assets.find(
        (a) =>
          a.state === 'uploaded' && a.digest === digest && a.size === size && assetPattern.test(a.name),
      );
      if (duplicate) {
        available.set(key, duplicate);
        return;
      }
      const name = key + extension;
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

  const queue = [...episodes].filter(
    ([, { episode }]) =>
      !episode.links.some(
        (l) =>
          l.type === linkType &&
          assets.some((asset) => asset.state === 'uploaded' && asset.browser_download_url === l.url),
      ),
  );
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
  return {
    apply(current) {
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
            const id = episodeAssetKey(key, number);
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
      )) {
        if (!unchanged(show)) continue;
        const asset = available.get(key);
        if (!asset) {
          const fingerprint = blocked.get(key);
          if (fingerprint) episode.blockedMirrorSource = fingerprint;
          continue;
        }
        delete episode.blockedMirrorSource;
        linkedAssets.add(asset.id);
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
