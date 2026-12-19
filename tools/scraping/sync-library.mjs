import {readFile, writeFile, appendFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {readSettings} from './sync-settings.mjs';
import {DOMParser} from 'linkedom';
import {mergeCollected, pageKey} from './catalog/library-merge.mjs';
import {episodeAssetKey, prepareVideos, releaseStorage, uploadedVideos} from './mirror/video-mirror.mjs';
import {loadWorkflowCatalog, workflowDatabase} from './catalog/catalog-database.mjs';
import {createCatalogDatabase} from '../../catalog-database.js';

const SITE = 'https://yalanime.com';
const REPOSITORY = 'malqammaz/anime-library';
const deadlineMarker = 'const deadline = Date.now() + 10 * 60 * 1000;';
const AsyncFunction = Object.getPrototypeOf(async function(){}).constructor;
const allowedPage = raw => {
  const url = new URL(raw);
  if (!/^https?:$/.test(url.protocol) || !['yalanime.com', 'www.yalanime.com'].includes(url.hostname) || url.username || url.password || url.port) throw new Error('Only Yalanime page URLs are supported');
  return new URL(url.pathname + url.search, SITE);
};

// Parse HTML only. No scripts, ads, media players or downloads are executed.
export async function fetchPage(raw, options = {}) {
  let url = allowedPage(raw);
  const method = options.method || 'GET';
  if (method !== 'GET' && (method !== 'POST' || url.pathname !== '/wp-admin/admin-ajax.php' || !(options.body instanceof URLSearchParams) || options.body.get('action') !== 'anime_pro_get_episodes_chunk')) {
    throw new Error('Only public episode-list pagination POSTs are supported');
  }
  for (let redirect = 0; redirect < 5; redirect++) {
    const response = await fetch(url, {
      signal: options.signal,
      redirect: 'manual',
      method,
      ...(method === 'POST' ? {body: options.body} : {}),
      headers: {'User-Agent': 'AnimeLibrarySync/1.0', Accept: method === 'POST' ? 'application/json' : 'text/html'},
    });
    if ([301, 302, 303, 307, 308].includes(response.status)) {
      const target = response.headers.get('location');
      await response.body?.cancel();
      if (method !== 'GET') throw new Error('Unexpected episode pagination redirect');
      if (!target) throw new Error('Redirect has no location');
      url = allowedPage(new URL(target, url));
      continue;
    }
    return response;
  }
  throw new Error('Too many redirects');
}

export async function collectShow(show, {source, deadline, fetchHtml = fetchPage, uploaded}) {
  const pageUrl = allowedPage(show.animeUrl);
  let response = await fetchHtml(pageUrl.href, {signal: AbortSignal.timeout(Math.min(30000, Math.max(1, deadline - Date.now())))});
  if (!response.ok) throw new Error(`Anime page HTTP ${response.status}`);
  let base = new URL(response.url || pageUrl);
  let doc = new DOMParser().parseFromString(await response.text(), 'text/html');
  if (!/^\/anime\/[^/]+\/?$/.test(base.pathname)) {
    const details = [...doc.querySelectorAll('.show-info__crumbs-link[href], .breadcrumb a[href], .breadcrumbs a[href]')]
      .map(a => new URL(a.getAttribute('href'), base))
      .find(url => ['yalanime.com', 'www.yalanime.com'].includes(url.hostname) && /^\/anime\/[^/]+\/?$/.test(url.pathname));
    if (!details) throw new Error('Could not find the anime detail page');
    response = await fetchHtml(allowedPage(details).href, {signal: AbortSignal.timeout(Math.min(30000, Math.max(1, deadline - Date.now())))});
    if (!response.ok) throw new Error(`Anime detail page HTTP ${response.status}`);
    base = new URL(response.url || details);
    doc = new DOMParser().parseFromString(await response.text(), 'text/html');
  }
  if (!source.includes(deadlineMarker)) throw new Error('Collector deadline marker changed');
  const bounded = source.replace(deadlineMarker, 'const deadline = Math.min(runDeadline, Date.now() + 10 * 60 * 1000);');
  const invoke = new AsyncFunction('document', 'location', 'DOMParser', 'fetch', 'runDeadline', 'isUploaded', bounded);
  const key = pageKey(base.href);
  const isUploaded = number => number != null && uploaded?.has(episodeAssetKey(key, number));
  const result = await invoke(doc, base, DOMParser, fetchHtml, deadline, isUploaded);
  if (result.error || !result.episodes?.length) throw new Error(result.error || 'No episodes discovered');
  const title = typeof show.title === 'string' && show.title.trim() ? show.title : result.title;
  if (!title) throw new Error('The anime page has no title');
  return {...result, title, animeUrl: base.href, originalUrl: show.animeUrl};
}

export async function saveCollected(collected, database, applyVideos) {
  for (let attempt = 0; attempt < 3; attempt++) {
    // Re-read immediately before writing so phone edits and new entries survive.
    const {document: latest, revision} = await loadWorkflowCatalog(database);
    const merged = mergeCollected(latest, collected);
    applyVideos?.(merged.library);
    if (JSON.stringify(latest) === JSON.stringify(merged.library)) return {unchanged: true, ...merged.counts};
    try {
      await database.save(merged.library, revision);
      return {unchanged: false, ...merged.counts};
    } catch (error) {
      if (error.status !== 409 || attempt === 2) throw new Error('Catalog database write failed: ' + error.message, {cause: error});
    }
  }
}

export async function main() {
  const settings = readSettings();
  const dryRun = process.argv.includes('--dry-run');
  const limitArg = process.argv.find(arg => arg.startsWith('--limit='));
  const limit = limitArg ? Number(limitArg.split('=')[1]) : Infinity;
  if (!(limit > 0)) throw new Error('Invalid --limit');
  const token = process.env.GITHUB_TOKEN;
  const database = dryRun ? createCatalogDatabase() : workflowDatabase();
  const {document: library} = await loadWorkflowCatalog(database);
  const source = await readFile(new URL('./sources/yalanime-collector.js', import.meta.url), 'utf8');
  const started = Date.now();
  const deadline = started + settings.collectionMinutes * 60_000;
  const collected = [], failures = [], skipped = [];
  const storage = !dryRun && process.env.ENABLE_VIDEO_MIRROR === 'true' ? releaseStorage(REPOSITORY, token) : null;
  let assets, uploaded;
  if (storage) {
    try {
      assets = await storage.list();
      uploaded = uploadedVideos(assets);
    } catch (error) {
      console.warn(`Could not check GitHub uploads before collection: ${error.message}`);
    }
  }
  const seen = new Set();
  const queue = [];
  for (const show of library.anime) {
    if (!show?.animeUrl) { skipped.push({title: show?.title || '', reason: 'Missing animeUrl'}); continue; }
    const key = pageKey(show.animeUrl);
    if (key && seen.has(key)) continue;
    seen.add(key);
    queue.push(show);
  }
  for (const [index, show] of queue.slice(0, limit).entries()) {
    if (Date.now() >= deadline - 30000) {
      failures.push({error: 'Run time limit reached; some anime remain unprocessed'});
      break;
    }
    console.log(`Collecting ${index + 1}/${Math.min(queue.length, limit)}: ${show.title || 'URL-only entry'}`);
    try {
      const result = await collectShow(show, {source, deadline, uploaded});
      collected.push(result);
      const errors = result.episodes.filter(e => !e.alreadyUploaded && (e.error || !e.links?.length)).length;
      const reused = result.episodes.filter(e => e.alreadyUploaded).length;
      console.log(`Episodes: ${result.processed}, skipped ${reused} already on GitHub, ${errors} incomplete`);
      if (result.truncated || errors) failures.push({title: result.title, error: 'Partial extraction; existing data retained'});
      for (const error of result.paginationErrors || []) failures.push({title: result.title, error});
    } catch (error) {
      failures.push({title: show.title || '', url: show.animeUrl, error: String(error.message)});
      console.error(`Anime ${index + 1} failed: ${error.message}`);
    }
  }
  const merged = mergeCollected(library, collected);
  const saved = dryRun ? {dryRun: true, ...merged.counts} : await saveCollected(collected, database);
  await summary([
    '## Catalog',
    dryRun ? 'Dry run' : saved.unchanged ? 'Checked; no catalog changes' : 'Catalog saved',
    `Collected: ${collected.length} · New episodes: ${saved.addedEpisodes} · Episodes merged: ${saved.updatedEpisodes}`,
    `Incomplete collections: ${failures.length} · Skipped entries: ${skipped.length}`,
    ...issueLines([...failures, ...skipped]),
  ]);

  const mirrorIssues = [];
  let videos;
  if (storage && merged.library.anime.length) {
    try {
      const {discoverFallback, downloadFallback} = await import('./sources/anime-slayer.mjs');
      const deadline = started + 170 * 60_000;
      const staged = structuredClone(merged.library);
      const index = await discoverFallback(staged, Math.min(deadline, Date.now() + 5 * 60_000));
      videos = await prepareVideos(staged, {
        fallback: {index, download: downloadFallback},
        storage, assets, settings, deadline, failures: mirrorIssues,
      });
    } catch (error) {
      mirrorIssues.push({error: error.message});
    }
    if (videos) {
      // Re-read before writing links and blocked fingerprints. Prune only after this write succeeds.
      await saveCollected([], database, videos.apply);
      await videos.prune();
    }
    await summary(['## Video mirror', `Links: ${videos?.linkedCount ?? 0} · Issues: ${mirrorIssues.length}`, ...issueLines(mirrorIssues)]);
    if (mirrorIssues.length) console.warn(`::warning::Video mirror reported ${mirrorIssues.length} issues. See the job summary.`);
  }
  const report = {saved, extracted: collected.length, videoLinks: videos?.linkedCount, failures, skipped, mirrorIssues};
  await writeFile('sync-report.json', JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify(report, null, 2));
  if (failures.length || skipped.length) process.exitCode = 1;
}

function issueLines(issues) {
  // A fenced, indented block keeps scraped titles and error text out of Markdown markup.
  return issues.slice(0, 100).map(issue => '    ' + [issue.title,
    issue.episode == null ? '' : 'episode ' + issue.episode, issue.error || issue.reason]
    .filter(Boolean).join(' — ').replace(/[\r\n]/g, ' '));
}

async function summary(lines) {
  if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, lines.join('\n\n') + '\n\n');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(async error => {
    console.error(error.message);
    process.exitCode = 1;
    await summary(['## Sync stopped', ...issueLines([{error: error.message}])]);
  });
}
