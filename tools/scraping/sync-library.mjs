import { inspectInventory, inventoryIssues, finishedRequests, reconcileReleaseLinks } from './mirror/inventory.mjs';
import { discoverAnime4up, readPage } from './sources/anime4up.mjs';
import { checkpointDatabase } from './catalog/checkpoint.mjs';
import { workflowRpc } from './catalog/catalog-database.mjs';
import { writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { source as configuredUrl } from './sources/providers.mjs';
import { due, health } from './plan.mjs';
import { readSettings } from './sync-settings.mjs';

import { mergeCollected } from './catalog/library-merge.mjs';
import { prepareVideos, releaseStorage, uploadedVideos } from './mirror/video-mirror.mjs';
import { loadWorkflowCatalog, workflowDatabase } from './catalog/catalog-database.mjs';
import { createCatalogDatabase } from '../../catalog-database.js';

import { saveCollected } from './catalog/save-collected.mjs';
import { collectCatalog } from './catalog/collect-catalog.mjs';
import { summary, issueLines, syncStatus, publicIssues } from './report.mjs';
export { fetchPage, collectShow } from './sources/yalanime.mjs';
export { saveCollected } from './catalog/save-collected.mjs';
const REPOSITORY = 'malqammaz/anime-library';

export async function main() {
  const settings = readSettings();
  const dryRun = process.argv.includes('--dry-run');
  const limitArg = process.argv.find((arg) => arg.startsWith('--limit='));
  const limit = limitArg ? Number(limitArg.split('=')[1]) : Infinity;
  if (!(limit > 0)) throw new Error('Invalid --limit');
  const token = process.env.GITHUB_TOKEN;
  const database = dryRun ? createCatalogDatabase() : workflowDatabase();
  const initial = await loadWorkflowCatalog(database);
  const library = initial.document;
  const checkpoints = checkpointDatabase(database, initial, body => workflowRpc('sync_checkpoint', body));
  if (library.anime.some((show) => !Object.hasOwn(show, 'source_urls')))
    throw Error('Migrate source_urls before syncing');
  const started = Date.now();
  const deadline = started + settings.collectionMinutes * 60_000;
  const storage =
    !dryRun && process.env.ENABLE_VIDEO_MIRROR === 'true' ? releaseStorage(REPOSITORY, token) : null;
  let assets, uploaded;
  const repairs = [];
  if (storage) {
    try {
      assets = await storage.list();
      const {valid, report} = inspectInventory(assets, library);
      uploaded = uploadedVideos([...valid.values()]);
      for (const item of report.missing) {
        const show = library.anime.find(a => a.catalogId === item.catalogId);
        if (show.sync_enabled !== false && show.status !== 'paused')
          repairs.push({anime_id:item.catalogId, episode:item.episode, repair:true});
      }
    } catch (error) {
      console.warn(`Could not check GitHub uploads before collection: ${error.message}`);
    }
  }
  const target = process.env.SYNC_ANIME_ID;
  const requests = dryRun || target || limitArg ? [] : await workflowRpc('sync_operations', {});
  const tasks = target ? [] : [...requests, ...repairs];
  const only = Number(process.env.SYNC_EPISODE || 0);
  if (only && !target) throw Error('Episode requires a catalog ID');
  const eligible = library.anime
    .filter((show) => due(show, started, target) || tasks.some(r => r.anime_id === show.catalogId || (r.anime_id == null && show.sync_enabled !== false && show.status !== 'paused')))
    .sort((a, b) => (Date.parse(a.last_synced_at) || 0) - (Date.parse(b.last_synced_at) || 0))
    .slice(0, limit);
  const ids = new Set(eligible.map((show) => show.catalogId));
  const { collected, failures, skipped, saved } = await collectCatalog(eligible, {
    database: dryRun ? null : checkpoints,
    deadline,
    uploaded,
    requests,
    only,
    force: Boolean(target || settings.retryBlocked),
    mirrorEnabled: Boolean(storage),
  });
  const merged = dryRun ? mergeCollected(library, collected)
    : {library: (await checkpoints.load()).document};
  if (dryRun) Object.assign(saved, merged.counts);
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
    let staged;
    try {
      const { discoverFallback, downloadFallback } = await import('./sources/anime-slayer.mjs');
      const deadline = started + 170 * 60_000;
      staged = structuredClone(merged.library);
      staged.anime = staged.anime.filter((a) => ids.has(a.catalogId));
      if (only) settings.only = only;
      const index = await discoverFallback(
        staged,
        Math.min(deadline, Date.now() + 5 * 60_000),
        undefined,
        console.log,
        mirrorIssues,
        settings.retryBlocked,
      );
      const fourth = await discoverAnime4up(staged, Math.min(deadline, Date.now()+5*60000), mirrorIssues);
      assets ??= await storage.list();
      videos = await prepareVideos(staged, {
        requests: tasks.filter(r => !r.repair || ids.has(r.anime_id)),
        fallback: { index, download: downloadFallback },
        anime4up: { index: fourth, read: readPage },
        storage,
        assets,
        settings,
        deadline,
        failures: mirrorIssues,
      });
    } catch (error) {
      mirrorIssues.push({ error: error.message });
    }
    if (videos) {
      const stagedById = new Map(staged.anime.map(row => [row.catalogId, row]));
      await saveCollected([], checkpoints, (current) => {
        videos.apply(current);
        reconcileReleaseLinks(assets, current);
        for (const row of current.anime) {
          if (!ids.has(row.catalogId)) continue;
          const attempted = stagedById.get(row.catalogId);
          if (!attempted || ['anime_slayer','yalanime','anime4up'].some(name =>
              configuredUrl(row, name) !== configuredUrl(attempted, name))) continue;
          if (attempted.slayer_cooldown) row.slayer_cooldown = attempted.slayer_cooldown;
          else delete row.slayer_cooldown;
          const relevant = [...mirrorIssues, ...failures].filter(i => i.catalogId === row.catalogId);
          const notices = publicIssues(relevant);
          if (notices.length) row.sync_issues = notices;
          else delete row.sync_issues;
          const issue = mirrorIssues.find((i) => i.catalogId === row.catalogId);
          if (issue)
            health(
              row,
              issue.episode == null ? 'Source unavailable' : 'Video check failed: ' + issue.episode,
            );
          else if (!configuredUrl(row, 'yalanime') && (configuredUrl(row, 'anime_slayer') || configuredUrl(row, 'anime4up')))
            health(row, null);
        }
      });
    }
  }
  const inventory = assets ? inspectInventory(assets, (await checkpoints.load()).document).report : null;
  if (inventory?.invalid.length)
    console.warn('::warning::Invalid release files excluded: ' + inventory.invalid.length +
      '. See sync-report.json for names. Missing episodes are reported separately.');
  mirrorIssues.push(...inventoryIssues(inventory, mirrorIssues, {target, only, limitedIds:limitArg ? ids : null}));
  for (const item of [...failures, ...mirrorIssues])
    item.error = String(item.error).replace(/https?:\/\/\S+/g, '[URL]').slice(0, 240);
  for (const request of requests) {
    const show = library.anime.find(a => a.catalogId === request.anime_id);
    if (!show) continue;
    if ((!storage && request.episode != null) ||
        (!configuredUrl(show, 'yalanime') && !(storage && (configuredUrl(show, 'anime_slayer') || configuredUrl(show, 'anime4up')))))
      mirrorIssues.push({catalogId:show.catalogId, title:show.title, episode:request.episode,
        error:'Request pending: no enabled source or video mirror'});
  }
  if (storage) {
    await summary([
      '## Video mirror',
      `Links: ${videos?.linkedCount ?? 0} · Issues: ${mirrorIssues.length}`,
      ...issueLines(mirrorIssues),
    ]);
    if (mirrorIssues.length)
      console.warn(
        `::warning::Video mirror reported ${mirrorIssues.length} issues. See the job summary.`,
      );
  }
  const report = {
    run: process.env.GITHUB_RUN_ID,
    inventory,
    status: syncStatus([...failures, ...mirrorIssues], collected.length || videos?.linkedCount),
    saved,
    extracted: collected.length,
    videoLinks: videos?.linkedCount,
    failures,
    skipped,
    mirrorIssues,
  };
  await writeFile('sync-report.json', JSON.stringify(report, null, 2) + '\n');
  if (!dryRun) {
    const issues = [...failures, ...mirrorIssues];
    const finished = finishedRequests(requests, ids, issues, videos?.completedRequests);
    await workflowRpc('sync_operations', {result: {...report, failures:failures.slice(0,60),
      mirrorIssues:mirrorIssues.slice(0,60), skipped:skipped.slice(0,60)}, finished});
  }
  console.log(JSON.stringify(report, null, 2));
  if (report.status === 'failed') process.exitCode = 1;
  if (report.status === 'partial') {
    console.warn('::warning::Partial sync: successful changes saved. See the episode report.');
    await summary(['## Partial sync · successful changes saved',
      ...issueLines([...failures, ...mirrorIssues])]);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(async (error) => {
    console.error(error.message);
    if (!process.argv.includes('--dry-run') && process.env.SUPABASE_CATALOG_SECRET) {
      const report = {run:process.env.GITHUB_RUN_ID, status:'failed', mirrorIssues:[],
        failures:[{error:String(error.message).replace(/https?:\/\/\S+/g, '[URL]').slice(0,240)}]};
      await writeFile('sync-report.json', JSON.stringify(report, null, 2) + '\n').catch(() => {});
      await workflowRpc('sync_operations',{result:report}).catch(() => console.warn('Report unavailable'));
    }
    process.exitCode = 1;
    await summary(['## Sync stopped', ...issueLines([{ error: error.message }])]);
  });
}
