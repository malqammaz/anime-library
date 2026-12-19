import {stat} from 'node:fs/promises';
import {createReadStream} from 'node:fs';
import {execFile, spawn} from 'node:child_process';
import {createHash} from 'node:crypto';
import {createWriteStream, openAsBlob} from 'node:fs';
import {mkdtemp, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Transform} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import {promisify} from 'node:util';
import {assetKey, source} from '../sources/providers.mjs';
import {numberOf} from '../catalog/library-merge.mjs';

import {readSettings} from '../sync-settings.mjs';

const exec = promisify(execFile);
const tag = 'episode-videos';
const linkType = 'github-video';

const extensionByMime = new Map([
  ['video/mp4', '.mp4'], ['video/x-m4v', '.m4v'], ['video/webm', '.webm'],
  ['video/x-matroska', '.mkv'], ['video/quicktime', '.mov'], ['video/x-msvideo', '.avi'],
]);
const assetPattern = /^(episode-[a-f0-9]{64})\.(?:mp4|mkv|webm|mov|m4v|avi)$/;

export function episodeAssetKey(page, number) {
  const id = createHash('sha256').update(JSON.stringify([page, numberOf(number)])).digest('hex');
  return `episode-${id}`;
}

export function uploadedVideos(assets) {
  const videos = new Map();
  for (const asset of assets) {
    const match = assetPattern.exec(asset.name);
    if (match && asset.state === 'uploaded' && asset.size > 0) videos.set(match[1], asset);
  }
  return videos;
}

function latestEpisodes(library, limit, only) {
  const entries = new Map();
  for (const show of library.anime) {
    const key = assetKey(show);
    if (!key) continue;
    const latest = [...(show.episodes ?? [])].sort((a, b) => numberOf(b.number) - numberOf(a.number)).slice(0, only ? Infinity : limit);
    for (const episode of latest) {
      if (only && numberOf(episode.number) !== only) continue;
      entries.set(episodeAssetKey(key, episode.number), {show, episode});
    }
  }
  return entries;
}

function megaLink(raw) {
  const match = /^https:\/\/(?:www\.)?mega\.nz\/(?:file|embed)\/([\w-]{8})#([\w-]{43})$/.exec(raw);
  return match && `https://mega.nz/#!${match[1]}!${match[2]}`;
}

async function downloadMega(url, directory, deadline, progress, minutes) {
  const path = join(directory, 'video');
  for (const command of ['megatools', 'megadl']) {
    const timeout = Math.min(minutes * 60_000, deadline - Date.now());
    if (timeout <= 0) throw new Error('Video mirror deadline reached before download');
    const args = ['--no-progress', '--path', '-', url];
    if (command === 'megatools') args.unshift('dl');
    const child = spawn(command, args, {env: {PATH: process.env.PATH}, stdio: ['ignore', 'pipe', 'pipe']});
    let bytes = 0;
    let diagnostic = '';
    let timedOut = false;
    child.stderr.setEncoding('utf8').on('data', chunk => {
      diagnostic = (diagnostic + chunk).slice(-4096);
    });
    const ended = new Promise((resolve, reject) => {
      child.once('error', reject);
      child.once('close', (code, signal) => resolve({code, signal}));
    });
    const count = new Transform({
      transform(chunk, encoding, done) {
        if (bytes === 0) progress('First file data received from MEGA');
        bytes += chunk.length;
        if (bytes >= 2 ** 31) return done(new Error('Video exceeds the supported file size'));
        done(null, chunk);
      },
    });
    progress('Waiting for first file bytes');
    const heartbeat = setInterval(() => progress(`Received ${bytes} file bytes`), 30_000);
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill('SIGKILL');
    }, timeout);
    const copying = pipeline(child.stdout, count, createWriteStream(path));
    // Stop the producer if the destination fails, then wait for both to finish.
    copying.catch(() => child.kill('SIGKILL'));
    const [exit, copy] = await Promise.allSettled([ended, copying]);
    clearInterval(heartbeat);
    clearTimeout(timer);
    if (exit.status === 'rejected') {
      if (command === 'megatools' && exit.reason.code === 'ENOENT') continue;
      throw new Error(`Could not start ${command}: ${exit.reason.code || 'spawn error'}`);
    }
    const detail = diagnostic.replace(/https?:\/\/\S+/gi, '[URL]')
      .replace(/[\w-]{43,}/g, '[redacted]').replace(/\s+/g, ' ').trim().slice(-500);
    if (timedOut || exit.value.code !== 0) {
      if (!timedOut && copy.status === 'rejected') throw copy.reason;
      const reason = timedOut ? 'timed out' : `exited with ${exit.value.code ?? exit.value.signal}`;
      throw new Error(`MEGA ${reason} after delivering ${bytes} file bytes${detail ? ': ' + detail : ''}`);
    }
    if (copy.status === 'rejected') throw copy.reason;
    if (!bytes) throw new Error('MEGA completed with zero file bytes');
    const {stdout} = await exec('file', ['--brief', '--mime-type', path]);
    const extension = extensionByMime.get(stdout.trim());
    if (!extension) throw new Error(`Unsupported video type: ${stdout.trim()}`);
    return {path, extension};
  }
}

export function releaseStorage(repository, token) {
  const api = `https://api.github.com/repos/${repository}`;
  async function request(path, {method = 'GET', body, allowMissing = false, upload = false, timeout = 30000} = {}) {
    const response = await fetch(`${upload ? 'https://uploads.github.com/repos/' + repository : api}${path}`, {
      method, redirect: 'error', signal: AbortSignal.timeout(timeout),
      headers: {Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json',
        'Content-Type': upload ? 'application/octet-stream' : 'application/json'},
      body: upload || !body ? body : JSON.stringify(body),
    });
    if (allowMissing && response.status === 404) return null;
    if (!response.ok) throw new Error(`GitHub Releases HTTP ${response.status}`);
    return response.status === 204 ? null : response.json();
  }
  let release;
  let creatingRelease;
  return {
    async list() {
      release = await request(`/releases/tags/${tag}`, {allowMissing: true});
      if (!release) return [];
      const assets = [];
      for (let page = 1; ; page++) {
        const batch = await request(`/releases/${release.id}/assets?per_page=100&page=${page}`);
        assets.push(...batch);
        if (batch.length < 100) return assets;
      }
    },
    async upload(name, file, deadline) {
      if (!release) {
        creatingRelease ??= request('/releases', {method: 'POST', body: {
          tag_name: tag, target_commitish: 'main', name: 'Latest episode videos', prerelease: true, make_latest: 'false',
        }}).then(created => { release = created; }).finally(() => { creatingRelease = undefined; });
        await creatingRelease;
      }
      const body = await openAsBlob(file);
      return request(`/releases/${release.id}/assets?name=${encodeURIComponent(name)}`, {
        method: 'POST', body, upload: true, timeout: Math.min(5 * 60 * 1000, Math.max(1, deadline - Date.now())),
      });
    },
    remove(id) {
      return request(`/releases/assets/${id}`, {method: 'DELETE', allowMissing: true});
    },
  };
}

export async function prepareVideos(library, {storage, assets: listedAssets, deadline, failures, settings = readSettings(), download = downloadMega, fallback, log = console.log}) {
  const episodes = latestEpisodes(library, settings.episodesPerAnime, settings.only);
  const blocked = new Map();
  log(`[Video mirror] Checking existing GitHub assets for ${episodes.size} episodes`);
  const assets = listedAssets ?? await storage.list();
  const available = uploadedVideos(assets);

  async function processEpisode([key, {show, episode}], position) {
    const title = String(show.title ?? show.catalogId).replace(/[\r\n]/g, ' ');
    const progress = message => log(`[Video ${position}/${episodes.size}] ${title}, episode ${episode.number}: ${message}`);
    if (available.has(key)) {
      progress('Already on GitHub, skipping download');
      return;
    }
    const url = source(show, 'yalanime') && episode.links.map(link => megaLink(link.url)).find(Boolean);
    const alternate = fallback?.index.get(show.catalogId)?.get(numberOf(episode.number));
    const fingerprint = url && createHash('sha256').update(url).digest('hex');
    const skip = url && !settings.retryBlocked && episode.blockedMirrorSource === fingerprint;
    let directory;
    try {
      directory = await mkdtemp(join(tmpdir(), 'anime-video-'));
      let file;
      const options = show.provider_options;
      const preferSlayer = alternate && (options?.anime_slayer?.priority ?? 2) < (options?.yalanime?.priority ?? 1);
      if (preferSlayer) {
        try {
          file = await fallback.download(alternate, numberOf(episode.number), directory, deadline,
            settings.downloadMinutes, (raw,end,err)=>{
              const other=megaLink(raw);
              if (!other) throw err;
              return download(other,directory,end,progress,settings.downloadMinutes);
            });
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
        if (!alternate) throw new Error(skip ? 'Previously blocked source; skipped' : 'No supported MEGA file link');
        progress('Trying Anime Slayer');
        try {
          const tryMega = (raw, end, previousError) => {
            const other = megaLink(raw);
            if (!other || other === url) throw previousError;
            progress('Trying a different MEGA file from Anime Slayer');
            return download(other, directory, end, progress, settings.downloadMinutes);
          };
          file = await fallback.download(alternate, numberOf(episode.number), directory, deadline, settings.downloadMinutes, tryMega);
        } catch (error) {
          // Never persist temporary CDN URLs in reports.
          throw new Error('Anime Slayer unavailable: ' + error.message.split('\n')[0].replace(/https?:\/\/\S+/g, '[URL]'));
        }
      }
      const {path, extension} = file;
      const {size} = await stat(path);
      const {stdout} = await exec('ffprobe', ['-v','error','-select_streams','v:0','-show_entries',
        'stream=codec_name:format=duration','-of','json',path], {timeout:30000});
      const probe=JSON.parse(stdout);
      if (!probe.streams?.[0]?.codec_name || !(Number(probe.format?.duration)>0)) throw Error('Invalid video');
      const hash=createHash('sha256');
      for await (const chunk of createReadStream(path)) hash.update(chunk);
      const digest='sha256:'+hash.digest('hex');
      const duplicate=assets.find(a=>a.state==='uploaded' && a.digest===digest && a.size===size && assetPattern.test(a.name));
      if (duplicate) {
        available.set(key,duplicate);
        return;
      }
      const name = key + extension;
      for (const asset of assets.filter(asset => asset.name === name && asset.state === 'starter')) {
        await storage.remove(asset.id);
      }
      progress('Uploading to GitHub Releases');
      const asset = await storage.upload(name, path, deadline);
      if (asset.state !== 'uploaded' || !asset.browser_download_url || asset.size !== size || (asset.digest && asset.digest !== digest)) throw new Error('GitHub did not confirm the upload');
      available.set(key, asset);
      assets.push(asset);
      progress('Upload complete');
    } catch (error) {
      progress(`Failed: ${String(error.message).replace(/[\r\n]/g, ' ')}`);
      failures.push({catalogId:show.catalogId,title: show.title, episode: episode.number, error: error.message});
    } finally {
      if (directory) await rm(directory, {recursive: true, force: true});
    }
  }

  const queue = [...episodes].filter(([, {episode}]) => !episode.links.some(l=>l.type===linkType &&
    assets.some(asset=>asset.state==='uploaded' && asset.browser_download_url===l.url)));
  let position = 0;
  async function worker() {
    while (position < queue.length && Date.now() < deadline) {
      const index = position++;
      await processEpisode(queue[index], index + 1);
    }
  }
  await Promise.all(Array.from({length: Math.min(settings.parallelDownloads, queue.length)}, worker));
  if (position < queue.length) {
    log(`[Video mirror] Time limit reached with ${queue.length - position} episodes remaining`);
    failures.push({error: 'Video mirror time limit reached; remaining episodes will be retried'});
  }

  const configured = new Map(library.anime.map(show => [show.catalogId, show]));
  function unchanged(show) {
    const original = configured.get(show.catalogId);
    return original && assetKey(original) === assetKey(show) &&
      source(original, 'anime_slayer') === source(show, 'anime_slayer');
  }
  let linkedAssets = new Set();
  return {
    apply(current) {
      linkedAssets = new Set();
      for (const show of current.anime) {
        const key = assetKey(show);
        if (!key || !unchanged(show)) continue;
        if (!show.title && configured.get(show.catalogId).title) show.title = configured.get(show.catalogId).title;
        const candidates = fallback?.index.get(show.catalogId);
        if (candidates) {
          const numbers = new Set((show.episodes ??= []).map(e => numberOf(e.number)));
          for (const number of candidates.keys()) {
            const id = episodeAssetKey(key, number);
            if (episodes.get(id)?.episode.fallbackOnly && available.has(id) && !numbers.has(number)) {
              show.episodes.push({number, title: 'الحلقة ' + number, links: []});
            }
          }
          show.episodes.sort((a, b) => numberOf(a.number) - numberOf(b.number));
        }
      }
      for (const [key, {show, episode}] of latestEpisodes(current, settings.episodesPerAnime, settings.only)) {
        if (!unchanged(show)) continue;
        const asset = available.get(key);
        if (!asset) {
          const fingerprint = blocked.get(key);
          if (fingerprint) episode.blockedMirrorSource = fingerprint;
          continue;
        }
        delete episode.blockedMirrorSource;
        linkedAssets.add(asset.id);
        episode.links = episode.links.filter(link => link.type !== linkType);
        episode.links.unshift({url: asset.browser_download_url, label: 'تحميل من GitHub', type: linkType, quality: ''});
      }
    },
    get linkedCount() { return linkedAssets.size; },
  };
}
