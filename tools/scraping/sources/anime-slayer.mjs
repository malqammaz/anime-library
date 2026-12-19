import {setTimeout as wait} from 'node:timers/promises';
import {chromium} from 'playwright-core';
import {get as httpsGet} from 'node:https';
import {createWriteStream} from 'node:fs';
import {join} from 'node:path';
import {pipeline} from 'node:stream/promises';
import {pageKey, numberOf} from '../catalog/library-merge.mjs';

const site = 'https://animeslayer.to';
const aliases = new Map([
  ['rakudai kenja no gakuin musou', 'Rakudai Kenja no Gakuin Musou: Nidome no Tensei, S-Rank Cheat Majutsushi Boukenroku'],
  ['overgeared', 'Tempal: Item no Chikara'],
  ['sparks of tomorrow', 'Nijusseiki Denki Mokuroku: Eureka Evrika'],
  ['a certain dark item', 'Toaru Anbu no Item'],
  ['horror collector', 'Kyoufu Collector'],
  ['reincarnated as a sword', 'Tensei shitara Ken deshita'],
  ['reincarnated as a sword season 2', 'Tensei shitara Ken deshita II'],
  ['summer time rendering', 'Summertime Render'],
  ['the laid off cheat granting mage enjoys a second lease on life',
    'Tsuihou sareta Cheat Fuyo Majutsushi wa Kimama na Second Life wo Ouka suru. Ore wa Buki dake ja Naku, Arayuru Mono ni "Kyouka Point" wo Fuyo Dekiru shi, Ore no Ishi de Itsudemo Kouka wo Kaijo Dekiru kedo, Nokotta Hitotachi Daijoubu?'],
  ['the vermilion mask', 'Shuiro no Kamen'],
  ['aoashi season 2', 'Ao Ashi Season 2'],
  ['the exiled heavy knight knows how to game the system', 'Tsuihou sareta Tensei Juukishi wa Game Chishiki de Musou suru'],
]);
// Verified catalog pages. Still check the displayed title and release year on every run.
const knownPages = new Map([
  ['a certain dark item', '/e/Toaru-Anbu-no-Item'],
  ['aoashi season 2', '/e/Ao-Ashi-Season-2'],
  ['black clover season 2', '/e/Black-Clover-2nd-Season'],
  ['fullmetal alchemist', '/e/Fullmetal-Alchemist'],
  ['fullmetal alchemist: brotherhood', '/e/Fullmetal-Alchemist-x4-Brotherhood'],
  ['horror collector', '/e/Kyoufu-Collector'],
  ['log horizon', '/e/Log-Horizon'],
  ['overgeared', '/e/Tempalx3-Item-no-Chikara'],
  ['psyren', '/e/Psyren'],
  ['rakudai kenja no gakuin musou', '/e/Rakudai-Kenja-no-Gakuin-Musoux3-Nidome-no-Tenseix2-Sx4Rank-Cheat-Majutsushi-Boukenroku'],
  ['reincarnated as a sword', '/e/Tensei-shitara-Ken-Deshita'],
  ['reincarnated as a sword season 2', '/e/Tensei-shitara-Ken-deshita-2'],
  ['sparks of tomorrow', '/e/Nijusseiki-Denki-Mokurokux3-Eureka-Evrika'],
  ['summer time rendering', '/e/Summertime-Render'],
  ['the exiled heavy knight knows how to game the system', '/e/Tsuihou-sareta-Tensei-Juukishi-wa-Game-Chishiki-de-Musou-suru'],
  ['the vermilion mask', '/e/Shuiro-no-Kamen'],
  ['tokyo revengers: santen sensou hen', '/e/Tokyo-Revengersx3-Santen-Sensoux4hen'],
  ['yomi no tsugai', '/e/Yomi-no-Tsugai'],
]);
const normalize = text => String(text).toLowerCase().replace(/(\d+)(?:nd|rd|th|st) season/g, 'season $1')
  .replace(/[^\p{L}\p{N}]+/gu, '');
const timeout = (deadline, max) => {
  const left = deadline - Date.now();
  if (left <= 0) throw new Error('Anime Slayer deadline reached');
  return Math.min(left, max);
};

export async function listEpisodes(show, deadline, request = fetch) {
  const year = decodeURIComponent(new URL(show.animeUrl).pathname).match(/-(19\d\d|20\d\d)(?:-|\/|$)/)?.[1];
  if (!year || !show.title) return new Map();
  const title = aliases.get(show.title.toLowerCase()) || show.title;
  const query = title.split(/[;:]/)[0].split(' ').slice(0, 6).join(' ').replace(/\s+season \d+$/i, '');
  const get = async path => {
    for (let attempt = 0; attempt < 2; attempt++) {
      const res = await request(site + path, {signal: AbortSignal.timeout(timeout(deadline, 15000)), redirect: 'manual'});
      if (res.ok) return res;
      await res.body?.cancel();
      if (attempt || ![502, 503, 504].includes(res.status)) throw new Error('HTTP ' + res.status);
      await wait(1500);
    }
  };
  let path = knownPages.get(show.title.toLowerCase());
  if (!path) {
    const response = await get('/api/search.php?q=' + encodeURIComponent(query));
    const data = JSON.parse((await response.text()).trim());
    const matches = (Array.isArray(data) ? data : data.results ?? data.data ?? []).filter(row =>
      normalize(row.title) === normalize(title) && String(row.season) === year && row.type === 'مسلسل');
    if (matches.length !== 1) return new Map();
    const slug = /^\/title\/(?:id\/)?([\w-]+)$/.exec(matches[0].href)?.[1];
    if (!slug) return new Map();
    path = '/e/' + slug;
  }
  const html = await (await get(path)).text();
  const heading = html.match(/<title>(.*?) - Anime Slayer/i)?.[1];
  if (!heading) throw new Error('Missing catalog heading');
  if (normalize(heading?.replaceAll('&quot;', '"')) !== normalize(title) || html.match(/const mwsem\s*=\s*"(\d+)"/)?.[1] !== year) return new Map();
  const list = html.match(/const episodesData\s*=\s*\[([\s\S]*?)\]\s*;/)?.[1] ?? '';
  const episodes = new Map();
  const fragments = new Set();
  for (const [entry] of list.matchAll(/\{[^{}]*\}/g)) {
    const n = Number(entry.match(/title:\s*"الحلقة\s+(\d+)\s*"/)?.[1]);
    const fragment = entry.match(/watchUrl:\s*"([\w-]+)"/)?.[1];
    if (!n || !fragment) continue;
    if (episodes.has(n) || fragments.has(fragment)) throw new Error('Ambiguous Anime Slayer episodes');
    fragments.add(fragment);
    episodes.set(n, site + path + '#' + fragment);
  }
  return episodes;
}

function allowedVideo(raw) {
  const url = new URL(raw);
  return url.protocol === 'https:' && !url.port && !url.username && !url.password &&
    /^(segments\.veldox\.xyz|download\d+\.mediafire\.com)$/.test(url.hostname) &&
    /\.mp4$/i.test(url.pathname);
}

// Run the site's ordinary player in a fresh browser without workflow credentials.
// Only the first-party UI loads. Media is streamed separately after validation.
async function usePlayer(url, number, deadline, consume) {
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
    if (page.url() !== url || current !== 'الحلقة ' + number) throw new Error('Unexpected active episode');
    const server = name => page.locator('button[data-server]:visible').filter({hasText: name});
    let failure;
    try {
      const mp4 = server(/^\s*M-FHD\s*$/);
      if (await mp4.count() === 1) await mp4.evaluate(button => button.click());
      const video = page.frameLocator('#video-player').locator('video[src^="https://"], video source[src^="https://"]').first();
      const src = await video.getAttribute('src', {timeout: timeout(deadline, 25000)});
      if (!src || !allowedVideo(src)) throw new Error('Unsupported Anime Slayer video source');
      return await consume(src);
    } catch (error) {
      failure = error;
    }
    const mega = server(/^\s*Y-FHD\s*$/);
    if (await mega.count() !== 1) throw failure;
    await mega.evaluate(button => button.click());
    const embed = await page.locator('#video-player[src^="https://mega.nz/embed/"]').getAttribute('src', {timeout: timeout(deadline, 10000)});
    return await consume(embed, failure);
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
  const response = await request(src, AbortSignal.timeout(timeout(end, 170 * 60000)));
  const length = Number(response.headers['content-length']);
  if (response.statusCode !== 200 || !Number.isSafeInteger(length) || length < 1000000 || length >= 2 ** 31 ||
      !/^(video\/mp4|application\/octet-stream)\b/i.test(response.headers['content-type'] || '')) {
    response.destroy();
    throw new Error('Invalid Anime Slayer download, HTTP ' + response.statusCode);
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
export async function discoverFallback(library, deadline, list = listEpisodes, log = console.log) {
  const index = new Map();
  const queue = [...library.anime];
  async function worker() {
    while (queue.length && Date.now() < deadline) {
      const show = queue.shift();
      const key = pageKey(show?.animeUrl);
      if (!key || !key.startsWith('yalanime.com/')) continue;
      try {
        const episodes = await list(show, deadline);
        if (!episodes.size) continue;
        index.set(key, episodes);
        const present = new Set((show.episodes ??= []).map(e => numberOf(e.number)));
        for (const number of episodes.keys()) {
          if (!present.has(number)) show.episodes.push({number, links: [], fallbackOnly: true});
        }
      } catch (error) {
        const reason = error.message === 'Missing catalog heading' ? error.message : /^HTTP \d+$/.test(error.message) ? error.message : error.cause?.code || error.name;
        log('Anime Slayer lookup failed for ' + String(show.title).replace(/[\r\n]/g, ' ') + ': ' + reason);
      }
    }
  }
  await Promise.all([worker(), worker()]);
  log('Anime Slayer matched ' + index.size + ' series');
  return index;
}
