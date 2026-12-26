import { source } from './providers.mjs';
import { numberOf } from '../catalog/library-merge.mjs';
import { megaLink } from '../mirror/mega.mjs';

const origin = 'https://anime4up.boats';
const row = 'aside button.ep-row-btn';
function timeout(deadline, cap = 20000) {
  const left = deadline - Date.now();
  if (left <= 0) throw Error('Anime4up deadline reached');
  return Math.min(left, cap);
}

export function episodeIndex(pageUrl, labels) {
  const page = source({source_urls:{anime4up:pageUrl}}, 'anime4up');
  if (!page) throw Error('Invalid Anime4up series');
  const episodes = new Map();
  for (const label of labels) {
    const match = label.trim().match(/^الحلقة\s*([0-9٠-٩]+(?:[.][0-9٠-٩]+)?)$/);
    if (!match) continue;
    const n = numberOf(match[1]);
    if (!Number.isFinite(n) || episodes.has(n)) throw Error('Ambiguous episode list');
    const url = new URL(page);
    url.searchParams.set('ep', String(n));
    episodes.set(n, url.href);
  }
  if (!episodes.size) throw Error('No numbered Anime4up episodes');
  return episodes;
}

// Keep the season and subtitle. Never match a partial name or a library title.
export function seriesKey(label) {
  return label.normalize('NFKC').toLowerCase().trim()
    .replace(/^(?:جميع\s+حلقات\s+)?(?:انمي|أنمي)\s+/, '')
    .replace(/\s+الحلقة\s*[0-9٠-٩]+(?:\.[0-9٠-٩]+)?.*$/, '')
    .replace(/\s+مترجم(?:ة)?(?:\s+اون\s*لاين)?$/, '')
    .replace(/\s+/g, ' ').trim();
}

export function latestFor(title, cards) {
  const key = seriesKey(title);
  const matches = new Map();
  if (!key) return matches;
  for (const {href, label} of cards) {
    if (!label || seriesKey(label) !== key) continue;
    const valid = source({source_urls:{anime4up:href}}, 'anime4up');
    if (!valid) continue;
    const n = new URL(valid).searchParams.get('ep');
    const printed = label.match(/الحلقة\s*([0-9٠-٩]+(?:\.[0-9٠-٩]+)?)/)?.[1];
    if (!n || !printed || numberOf(printed) !== Number(n)) continue;
    const number = Number(n);
    if (matches.has(number) && matches.get(number) !== valid) throw Error('Ambiguous latest episode');
    matches.set(number,valid);
  }
  return matches;
}

async function withPage(url, deadline, consume) {
  const {chromium} = await import('playwright-core');
  const browser = await chromium.launch({
    channel:'chrome', chromiumSandbox:true, timeout:timeout(deadline),
    env:{PATH:process.env.PATH,HOME:process.env.HOME},
  });
  try {
    const page = await browser.newPage({serviceWorkers:'block', acceptDownloads:false});
    await page.context().route('**/*', route => {
      const request = route.request();
      if (new URL(request.url()).origin !== origin || request.method() !== 'GET' ||
          !['document','script','xhr','fetch','stylesheet'].includes(request.resourceType()))
        return route.abort();
      return route.continue();
    });
    const response = await page.goto(url, {waitUntil:'domcontentloaded',timeout:timeout(deadline,30000)});
    if (!response?.ok()) throw Error('Page HTTP ' + response?.status());
    if (/Security Check|Just a moment|Captcha|Access denied/i.test(await page.title()))
      throw Error('Site verification required');
    return await consume(page);
  } finally {
    await browser.close();
  }
}

export async function readLatest(deadline) {
  return withPage(origin+'/',deadline,async page => {
    const cards = page.locator('#animeGrid a[href*="anime="][href*="ep="]');
    await cards.first().waitFor({state:'attached',timeout:timeout(deadline)});
    return cards.evaluateAll(items => items.map(a => ({
      href:a.href, label:a.querySelector('img')?.alt || a.title || '',
    })));
  });
}

export async function readPage(url, deadline, expected, expectedTitle, details=false) {
  if (!source({source_urls:{anime4up:url}}, 'anime4up')) throw Error('Invalid Anime4up URL');
  return withPage(url,deadline,async page => {
    await page.locator(row).first().waitFor({timeout:timeout(deadline)});
    const actual = new URL(page.url());
    if (actual.origin !== origin || actual.searchParams.get('anime') !== new URL(url).searchParams.get('anime'))
      throw Error('Unexpected Anime4up series');
    const labels = await page.locator(row + ' > span:first-child').allTextContents();
    const episodes = episodeIndex(url, labels);
    const count = (await page.locator('aside h3').first().textContent({timeout:timeout(deadline)}))?.match(/\((\d+)\)/);
    if (count && episodes.size !== Number(count[1])) throw Error('Incomplete episode list');
    const title = (await page.locator('nav strong').allTextContents()).find(t=>t.trim()) || '';
    if (expectedTitle && seriesKey(title) !== seriesKey(expectedTitle))
      throw Error('Unexpected Anime4up title or season');
    if (expected == null) return details ? {episodes,title} : episodes;
    const active = page.locator(row + '.current > span:first-child');
    const verify = async () => {
      const current = episodeIndex(url, await active.allTextContents());
      if (current.size !== 1 || !current.has(expected) || !episodes.has(expected) ||
          new URL(page.url()).searchParams.get('ep') !== String(expected)) throw Error('Unexpected active episode');
    };
    await verify();
    const player = page.locator('#streamPlayerIframe[src^="https://mega.nz/embed/"]');
    await player.waitFor({state:'attached',timeout:timeout(deadline,8000)});
    const link = await player.getAttribute('src',{timeout:timeout(deadline)});
    await verify();
    if (!megaLink(link)) throw Error('No supported MEGA link');
    return link;
  });
}

export async function discoverAnime4up(library, deadline, issues, read = readPage, latest = readLatest) {
  let cards;
  const index = new Map();
  for (const show of library.anime) {
    const url = source(show, 'anime4up');
    if (!url) continue;
    try {
      const result = await read(url, deadline, undefined, undefined, true);
      const episodes = result.episodes ?? result;
      if (result.title) {
        if (!cards) {
          try { cards = await latest(deadline); }
          catch (error) {
            cards = [];
            issues.push({optional:true,error:'Anime4up: latest listing unavailable (' + error.name + ')'});
          }
        }
        try {
          for (const [n, href] of latestFor(result.title, cards)) {
            if (episodes.has(n)) continue;
            const detail = await read(href, deadline, undefined, result.title, true);
            if (!detail.episodes.has(n) || seriesKey(detail.title) !== seriesKey(result.title))
              throw Error('Latest episode did not match its listing');
            console.log('[anime4up] #' + show.catalogId + ' verified new episode ' + n);
            episodes.set(n, href);
          }
        } catch (error) {
          issues.push({catalogId:show.catalogId,title:show.title,error:'Anime4up: latest episode verification failed'});
        }
      }
      index.set(show.catalogId, episodes);
      const known = new Set((show.episodes ??= []).map(e => numberOf(e.number)));
      for (const number of episodes.keys())
        if (!known.has(number)) show.episodes.push({number, links:[], fallbackOnly:true});
    } catch (error) {
      const reason = error.name === 'TimeoutError' ? 'Page or episode list timed out' :
        error.message.split('\n')[0].replace(/https?:\/\/\S+/g,'[URL]').slice(0,140);
      issues.push({catalogId:show.catalogId,title:show.title,error:'Anime4up: '+reason});
    }
  }
  return index;
}
