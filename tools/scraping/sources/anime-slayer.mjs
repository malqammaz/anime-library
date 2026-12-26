import {setTimeout as wait} from 'node:timers/promises';

import {get as httpsGet} from 'node:https';
import {createWriteStream} from 'node:fs';
import {join} from 'node:path';
import {pipeline} from 'node:stream/promises';
import {source} from './providers.mjs';
import {numberOf} from '../catalog/library-merge.mjs';

const site = 'https://animeslayer.to';
const timeout = (deadline, max) => {
  const left = deadline - Date.now();
  if (left <= 0) throw new Error('Anime Slayer deadline reached');
  return Math.min(left, max);
};

class CatalogError extends Error {
  constructor(message, transient = false) {
    super(message);
    this.transient = transient;
  }
}

function episodeNumber(title) {
  const match = title.trim().match(/^الحلقة\s+(\d+)(?:\s+وال[أا]خيرة)?$/);
  return match ? Number(match[1]) : NaN;
}

function parseEpisodes(html, configured) {
  // The page title is display metadata. Only use the configured page's episode array.
  const list = html.match(/\b(?:const|let|var)\s+episodesData\s*=\s*\[([\s\S]*?)\]\s*(?:;|<\/script>|$)/i)?.[1];
  if (list == null) {
    if (/cf-chl-|<title[^>]*>\s*(?:Just a moment|Access denied|Captcha)/i.test(html))
      throw new CatalogError('Access challenge instead of episode list');
    throw new CatalogError('Missing episode list (' + html.length + ' characters)', true);
  }
  const episodes = new Map();
  const fragments = new Set();
  for (const [entry] of list.matchAll(/\{[^{}]*\}/g)) {
    const title = entry.match(/(?:^|[,{])\s*["']?title["']?\s*:\s*["']([^"']*)["']/)?.[1];
    const n = episodeNumber(title ?? '');
    const fragment = entry.match(/(?:^|[,{])\s*["']?watchUrl["']?\s*:\s*["']([\w-]+)["']/)?.[1];
    if (!Number.isSafeInteger(n) || n <= 0 || !fragment) continue;
    if (episodes.has(n) || fragments.has(fragment)) throw new CatalogError('Ambiguous Anime Slayer episodes');
    fragments.add(fragment);
    episodes.set(n, configured + '#' + fragment);
  }
  if (!episodes.size && list.trim()) throw new CatalogError('No valid episode entries');
  return episodes;
}

export async function listEpisodes(show, deadline, request = fetch, sleep = wait) {
  const configured = source(show, 'anime_slayer');
  if (!configured) return new Map();
  for (let attempt = 0; ; attempt++) {
    try {
      const res = await request(configured, {
        signal: AbortSignal.timeout(timeout(deadline, 15000)), redirect: 'manual',
      });
      if (!res.ok) {
        await res.body?.cancel();
        throw new CatalogError('HTTP ' + res.status, [502, 503, 504].includes(res.status) && !res.headers?.has('retry-after'));
      }
      const html = await res.text();
      const episodes = parseEpisodes(html, configured);
      if (episodes.size && !show.title) {
        const heading = html.match(/<title\b[^>]*>([^<]+?)\s+[-–—|]\s+Anime Slayer/i)?.[1]?.trim();
        if (heading) show.title = heading;
      }
      return episodes;
    } catch (error) {
      const transient = error.transient || error.name === 'TimeoutError' || error.cause?.code;
      const delay = 2000 * 2 ** attempt;
      if (!transient || attempt >= 2 || Date.now() + delay >= deadline) throw error;
      const reason = error instanceof CatalogError ? error.message : error.name;
      console.warn('[anime_slayer] #' + show.catalogId + ' ' + reason + '; retry in ' + delay + 'ms');
      await sleep(delay);
    }
  }
}

const blkHosts = new Set(['bkvideo.site', 'videos.bkvideo.site']);
function allowedVideo(raw) {
  const url = new URL(raw);
  return url.protocol === 'https:' && !url.port && !url.username && !url.password &&
    (blkHosts.has(url.hostname) ||
      (/^(segments\.veldox\.xyz|download\d+\.mediafire\.com)$/.test(url.hostname) &&
        /\.mp4$/i.test(url.pathname)));
}

export async function selectVideoServer(page, deadline, consume) {
  const server = name => page.locator('button[data-server]:visible').filter({hasText: name});
  const choices = [];
  for (const [label, pattern] of [['M-FHD', /^\s*M-FHD\s*$/], ['BLK', /^\s*BLK\s*$/]]) {
    const button = server(pattern);
    if (await button.count() === 1) choices.push({label, button});
  }
  const mega = server(/^\s*Y-FHD\s*$/);
  const hasMega = await mega.count() === 1;
  if (!choices.length && !hasMega) choices.push({label: 'default'});
  let failure = new Error('No direct MP4 server');
  for (const {label, button} of choices) {
    try {
      if (button) await button.evaluate(el => el.click());
      const prefix = label === 'BLK' ? 'https://bkvideo.site/' : 'https://';
      const selector = `video[src^="${prefix}"], video source[src^="${prefix}"]`;
      const video = page.frameLocator('#video-player').locator(selector).first();
      const src = await video.getAttribute('src', {timeout: timeout(deadline, 25000)});
      if (!src || !allowedVideo(src)) throw new Error('Unsupported Anime Slayer video source');
      return await consume(src);
    } catch (error) {
      failure = new Error(label + ': ' + (error.name === 'TimeoutError'
        ? 'No direct video URL before timeout' : error.message.split('\n')[0]), {cause: error});
    }
  }
  if (!hasMega) throw failure;
  await mega.evaluate(el => el.click());
  const embed = await page.locator('#video-player[src^="https://mega.nz/embed/"]').getAttribute('src', {timeout: timeout(deadline, 10000)});
  return consume(embed, failure);
}

// Run the site's ordinary player in a fresh browser without workflow credentials.
// Only the first-party UI loads. Media is streamed separately after validation.
async function usePlayer(url, number, deadline, consume) {
  const {chromium} = await import('playwright-core');
  const browser = await chromium.launch({
    channel: 'chrome', chromiumSandbox: true, env: {PATH: process.env.PATH, HOME: process.env.HOME},
    timeout: timeout(deadline, 20000),
  });
  try {
    const page = await browser.newPage({serviceWorkers: 'block', acceptDownloads: false});
    await page.context().route('**/*', route => {
      const request = route.request();
      const target = new URL(request.url());
      if (target.origin !== site || request.method() !== 'GET' ||
          !['document', 'script', 'xhr', 'fetch'].includes(request.resourceType())) return route.abort();
      return route.continue();
    });
    const pageResponse = await page.goto(url, {waitUntil: 'domcontentloaded', timeout: timeout(deadline, 30000)});
    if (!pageResponse?.ok()) throw new Error('Player page HTTP ' + pageResponse?.status());
    if (!await page.locator('#video-player').count()) throw new Error('Player missing from episode page');
    await page.locator('#video-player[src*="/assets/player/"], #video-player[src^="https://mega.nz/embed/"]').waitFor({
      state: 'attached', timeout: timeout(deadline, 40000),
    });
    const current = await page.getByText('أنت تشاهد', {exact: true}).evaluate(el => el.nextElementSibling.textContent.trim());
    if (page.url() !== url || episodeNumber(current) !== Number(number)) throw new Error('Unexpected active episode');
    return await selectVideoServer(page, deadline, consume);
  } finally {
    await browser.close();
  }
}

// Limit requests to this provider independently from the primary MEGA workers.
let previousDownload = Promise.resolve();
export function downloadFallback(...args) {
  const next = previousDownload.then(() => fetchEpisode(...args));
  previousDownload = next.catch(() => {});
  return next;
}

async function fetchEpisode(url, number, directory, deadline, minutes, tryMega) {
  const end = Math.min(deadline, Date.now() + minutes * 60000);
  return usePlayer(url, number, end, async (src, previousError) => {
    if (previousError) return tryMega(src, end, previousError);
    return saveMp4(src, directory, end);
  });
}

// Stream large responses through node:https. A remote close during backpressure
// can abort the entire runner in Node 24's bundled fetch implementation.
function openVideo(src, signal) {
  return new Promise((resolve, reject) => {
    const request = httpsGet(src, {signal, agent: false}, resolve);
    request.once('error', reject);
  });
}

export async function saveMp4(src, directory, end, request = openVideo) {
  if (!allowedVideo(src)) throw new Error('Unapproved video host');
  const signal = AbortSignal.timeout(timeout(end, 170 * 60000));
  let response = await request(src, signal);
  for (let hops = 0; [301, 302, 303, 307, 308].includes(response.statusCode); hops++) {
    const location = response.headers.location;
    response.destroy();
    const next = location && URL.parse(location, src);
    if (hops >= 3 || !next || !blkHosts.has(new URL(src).hostname) ||
        !blkHosts.has(next.hostname) || !allowedVideo(next.href))
      throw new Error('Invalid BLK redirect' + (next ? ' to ' + next.hostname : ''));
    src = next.href;
    response = await request(src, signal);
  }
  const length = Number(response.headers['content-length']);
  if (response.statusCode !== 200 || !Number.isSafeInteger(length) || length < 1000000 || length >= 2 ** 31 ||
      !/^(video\/mp4|application\/octet-stream)\b/i.test(response.headers['content-type'] || '')) {
    response.destroy();
    throw new Error('Invalid Anime Slayer download, HTTP ' + response.statusCode + ', type ' + (response.headers['content-type'] || 'unknown') + ', bytes ' + length);
  }
  const path = join(directory, 'fallback.mp4');
  let size = 0;
  await pipeline(response, async function* (chunks) {
    let header = Buffer.alloc(0);
    for await (const chunk of chunks) {
      if (header.length < 12) {
        header = Buffer.concat([header, chunk.subarray(0, 12 - header.length)]);
        if (header.length === 12 && header.toString('ascii', 4, 8) !== 'ftyp') throw new Error('Invalid MP4 header');
      }
      size += chunk.length;
      if (size > length) throw new Error('Oversized MP4');
      yield chunk;
    }
  }, createWriteStream(path));
  if (size !== length) throw new Error('Incomplete MP4');
  return {path, extension: '.mp4'};
}

// Stage new numbers in memory. Never create catalog rows for unavailable files.
export async function discoverFallback(library, deadline, list = listEpisodes, log = console.log, issues = []) {
  const index = new Map();
  const queue = [...library.anime];
  async function worker() {
    while (queue.length && Date.now() < deadline) {
      const show = queue.shift();
      if (!source(show, 'anime_slayer', log)) continue;
      const key = show.catalogId;
      try {
        const episodes = await list(show, deadline);
        if (!episodes.size) throw new CatalogError('Empty episode list');
        index.set(key, episodes);
        const present = new Set((show.episodes ??= []).map(e => numberOf(e.number)));
        for (const number of episodes.keys()) {
          if (!present.has(number)) show.episodes.push({number, links: [], fallbackOnly: true});
        }
      } catch (error) {
        const reason = error instanceof CatalogError ? error.message : error.cause?.code || error.name;
        issues.push({catalogId:key,title:show.title,error:'Anime Slayer: '+reason});
        log('Anime Slayer lookup failed for ' + String(show.title).replace(/[\r\n]/g, ' ') + ': ' + reason);
      }
    }
  }
  await Promise.all([worker(), worker()]);
  for (const show of queue) {
    if (source(show, 'anime_slayer'))
      issues.push({catalogId: show.catalogId, title: show.title, error: 'Anime Slayer indexing deadline reached'});
  }
  log('Anime Slayer indexed ' + index.size + ' series');
  return index;
}
