import {setTimeout as wait} from 'node:timers/promises';

import {get as httpsGet} from 'node:https';
import {createWriteStream} from 'node:fs';
import {join} from 'node:path';
import {pipeline} from 'node:stream/promises';
import {DOMParser} from 'linkedom';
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
  const match = title.trim().match(/^الحلقة\s+([0-9٠-٩]+)(?:\s+و?ال[أا]خيرة)?$/);
  return match ? numberOf(match[1]) : NaN;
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

async function episodePage(show, configured, deadline, request) {
  const get = address => request(address, {
    signal: AbortSignal.timeout(timeout(deadline, 15000)), redirect: 'manual',
  });
  const check = async response => {
    if (response.ok) return response;
    await response.body?.cancel();
    throw new CatalogError('HTTP ' + response.status,
      [502, 503, 504].includes(response.status) && !response.headers?.has('retry-after'));
  };
  const res = await get(configured);
  const original = new URL(show.source_urls.anime_slayer);
  const missing = res.status === 404 || (res.status === 302 && res.headers.get('location') === '/404');
  if (!missing || !original.pathname.startsWith('/title/')) {
    return {res: await check(res), address: configured};
  }

  // Only use an explicit watch action on the configured title page. Never
  // search by name, follow an arbitrary redirect or select a recommendation.
  await res.body?.cancel();
  const title = await check(await get(original.href));
  const doc = new DOMParser().parseFromString(await title.text(), 'text/html');
  const targets = new Set();
  for (const link of doc.querySelectorAll('a[href]')) {
    if (!/^(?:شاهد الآن|شاهد الأن|مشاهدة الحلقات|ابدأ المشاهدة|watch now)$/i.test(link.textContent.trim())) continue;
    const target = URL.parse(link.getAttribute('href'), original);
    if (!target?.pathname.startsWith('/e/')) continue;
    target.hash = '';
    const address = source({source_urls:{anime_slayer:target.href}}, 'anime_slayer');
    if (address) targets.add(address);
  }
  if (targets.size !== 1 || targets.has(configured)) throw new CatalogError('No unique watch link on configured title page');
  const [address] = targets;
  return {res: await check(await get(address)), address};
}

export async function listEpisodes(show, deadline, request = fetch, sleep = wait) {
  const configured = source(show, 'anime_slayer');
  if (!configured) return new Map();
  for (let attempt = 0; ; attempt++) {
    try {
      const {res, address} = await episodePage(show, configured, deadline, request);
      const html = await res.text();
      const episodes = parseEpisodes(html, address);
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

// Prefer known direct servers but use the rendered player, not the button
// label, to identify the transport. Never navigate to arbitrary embed hosts.
export async function selectVideoServer(page, deadline, consume, restore) {
  const buttons = page.locator('button[data-server]:visible');
  const labels = (await buttons.allTextContents()).map(text => text.trim());
  const priority = label => ({'M-FHD': 0, BLK: 1, 'Y-FHD': 2})[label] ?? 3;
  const choices = labels.map((label, index) => ({label, index}))
    .sort((a, b) => priority(a.label) - priority(b.label));
  if (!choices.length) choices.push({label: 'default', index: -1});
  const failures = [];
  const attempted = new Set();
  for (const {label, index} of choices) {
    if (Date.now() >= deadline) break;
    let stage = 'select server';
    try {
      const player = page.locator('#video-player');
      let previous = null;
      if (index >= 0) {
        // The player can replace or collapse the server list after a click.
        const locate = async () => (await buttons.allTextContents()).findIndex(text => text.trim() === label);
        let current = await locate();
        if (restore && failures.length && (current < 0 || !await player.count())) {
          stage = 'restore controls';
          await restore();
          current = await locate();
          stage = 'select server';
        } else if (failures.length) {
          previous = await player.getAttribute('src', {timeout:timeout(deadline, 2000)});
        }
        if (current < 0) throw Error('Server no longer listed');
        const button = buttons.nth(current);
        await button.evaluate(el => el.click(), undefined, {timeout: timeout(deadline, 3000)});
      }
      stage = 'player frame';
      const handle = await page.waitForFunction(previous => {
        const frame = document.querySelector('#video-player');
        if (!frame?.getAttribute('src') || frame.getAttribute('src') === previous) return false;
        const u = new URL(frame.src, location.href);
        if (u.origin === location.origin && u.pathname.startsWith('/assets/player/')) return 'direct';
        if (u.origin === 'https://mega.nz' && u.pathname.startsWith('/embed/')) return 'mega';
        return false;
      }, previous, {timeout: timeout(deadline, priority(label) < 3 || index < 0 ? 10000 : 2500)});
      const kind = await handle.jsonValue();
      await handle.dispose();
      if (kind === 'mega') {
        const src = await player.getAttribute('src', {timeout: timeout(deadline, 3000)});
        if (!/^https:\/\/mega\.nz\/embed\/[\w-]+/.test(src)) throw Error('Invalid MEGA embed');
        if (attempted.has(src)) throw Error('Duplicate server');
        attempted.add(src);
        stage = 'MEGA transfer';
        return await consume(src, Error(failures.join('; ') || 'MEGA server'));
      }
      stage = 'direct media';
      const video = page.frameLocator('#video-player')
        .locator('video[src^="https://"], video source[src^="https://"]').first();
      const src = await video.getAttribute('src', {timeout: timeout(deadline, 18000)});
      if (!src || !allowedVideo(src)) throw Error('Unsupported Anime Slayer video source');
      if (attempted.has(src)) throw Error('Duplicate server');
      attempted.add(src);
      stage = 'MP4 transfer';
      return await consume(src);
    } catch (error) {
      if (error.code === 'WRONG_EPISODE') throw error;
      let reason = error.message.split('\n')[0].replace(/https?:\/\/\S+/g, '[URL]').slice(0,100);
      if (error.name === 'TimeoutError') {
        reason = 'timeout';
        if (stage === 'player frame') {
          const raw = await page.locator('#video-player').getAttribute('src', {timeout:500}).catch(() => null);
          const frame = raw && URL.parse(raw, site);
          if (!frame) reason = 'empty frame';
          else if (frame.origin !== site && frame.origin !== 'https://mega.nz') reason = 'unsupported external frame';
          else reason = 'frame unchanged or unsupported path';
        }
      }
      const detail = label.replace(/[^\w-]/g,'').slice(0,24) + ': ' + stage + ' — ' + reason;
      console.warn('[anime_slayer] ' + detail.replace(/[\r\n]/g, ' '));
      failures.push(detail);
      if (/\bHTTP 403\b/.test(reason)) break;
    }
  }
  throw Error(failures.join('; ') || 'No supported server before deadline');
}

export async function readActiveEpisode(page, url, number, deadline, consume) {

  const heading = page.getByText('أنت تشاهد', {exact: true});
  const matches = async () => {
    const text = await heading.evaluate(el => el.nextElementSibling?.textContent || '',
      undefined, {timeout: timeout(deadline, 3000)});
    return page.url() === url && episodeNumber(text) === Number(number);
  };
  async function waitForControls() {
    const end = Math.min(deadline, Date.now() + 20000);
    // The initial server can be external. Do not wait for its iframe to load
    // before trying the available controls on the first-party page.
    await page.locator('#video-player').waitFor({state:'attached', timeout:timeout(end, 15000)});
    await heading.waitFor({state:'attached', timeout:timeout(end, 15000)});
    while (!await matches()) {
      if (Date.now() >= end) throw Error('Requested episode did not become active');
      await wait(200);
    }
    await page.locator('button[data-server]:visible, #video-player[src*="/assets/player/"], #video-player[src^="https://mega.nz/embed/"]')
      .first().waitFor({state:'attached', timeout:timeout(end, 10000)});
    // The initial markup contains buttons for every episode. Wait for the
    // active episode's server list and frame to settle before taking a snapshot.
    let previous, stable = 0;
    while (stable < 2 && Date.now() < end) {
      const state = await page.evaluate(() => JSON.stringify([
        document.querySelector('#video-player')?.getAttribute('src'),
        [...document.querySelectorAll('button[data-server]')].filter(b => b.getClientRects().length)
          .map(b => b.textContent.trim()),
      ]));
      stable = state === previous ? stable + 1 : 0;
      previous = state;
      if (stable < 2) await wait(350);
    }
    if (!await matches()) throw Error('Unexpected active episode');
  }
  await waitForControls();
  return selectVideoServer(page, deadline, async (...args) => {
    if (!await matches()) throw Object.assign(Error('Unexpected active episode'), {code:'WRONG_EPISODE'});
    return consume(...args);
  }, async () => {
    const response = await page.goto(url, {waitUntil:'domcontentloaded', timeout:timeout(deadline, 15000)});
    if (!response?.ok()) throw Error('Player page HTTP ' + response?.status());
    await waitForControls();
  });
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
          !['document', 'stylesheet', 'script', 'xhr', 'fetch'].includes(request.resourceType())) return route.abort();
      return route.continue();
    });
    const pageResponse = await page.goto(url, {waitUntil: 'domcontentloaded', timeout: timeout(deadline, 30000)});
    if (!pageResponse?.ok()) throw new Error('Player page HTTP ' + pageResponse?.status());
    return await readActiveEpisode(page, url, number, deadline, consume);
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
export async function discoverFallback(library, deadline, list = listEpisodes, log = console.log, issues = [], retryBlocked = false) {
  const index = new Map();
  const queue = [...library.anime];
  let lastLookup = 0;
  async function worker() {
    while (queue.length && Date.now() < deadline) {
      const show = queue.shift();
      const address = source(show, 'anime_slayer', log);
      if (!address) continue;
      const blocked = show.slayer_cooldown;
      if (!retryBlocked && blocked?.address === address && blocked.until > Date.now()) {
        log('[anime_slayer] #' + show.catalogId + ' skipping recent HTTP 403; checking other sources');
        issues.push({catalogId:show.catalogId,title:show.title,error:'Anime Slayer: HTTP 403 cooldown'});
        continue;
      }
      delete show.slayer_cooldown;
      if (lastLookup) await wait(Math.min(Math.max(0, deadline - Date.now()), Math.max(0, 750 - (Date.now() - lastLookup))));
      if (Date.now() >= deadline) { queue.unshift(show); break; }
      lastLookup = Date.now();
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
        if (reason === 'HTTP 403' || reason.startsWith('Access challenge'))
          show.slayer_cooldown = {address, until:Date.now()+6*60*60*1000};
        issues.push({catalogId:key,title:show.title,error:'Anime Slayer: '+reason});
        log('Anime Slayer lookup failed for ' + String(show.title).replace(/[\r\n]/g, ' ') + ': ' + reason);
      }
    }
  }
  // Avoid concurrent catalog requests and bursts against the same host.
  await worker();
  for (const show of queue) {
    if (source(show, 'anime_slayer'))
      issues.push({catalogId: show.catalogId, title: show.title, error: 'Anime Slayer indexing deadline reached'});
  }
  log('Anime Slayer indexed ' + index.size + ' series');
  return index;
}