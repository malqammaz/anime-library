import { writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { source as configuredUrl } from './sources/providers.mjs';
import { due, health } from './plan.mjs';
import { readSettings } from './sync-settings.mjs';

import { excluded, mergeCollected } from './catalog/library-merge.mjs';
import { prepareVideos, releaseStorage, uploadedVideos } from './mirror/video-mirror.mjs';
import { loadWorkflowCatalog, workflowDatabase } from './catalog/catalog-database.mjs';
import { createCatalogDatabase } from '../../catalog-database.js';

import { saveCollected } from './catalog/save-collected.mjs';
import { collectCatalog } from './catalog/collect-catalog.mjs';
import { summary, issueLines } from './report.mjs';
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
  const { document: library } = await loadWorkflowCatalog(database);
  if (library.anime.some((show) => !Object.hasOwn(show, 'source_urls')))
    throw Error('Migrate source_urls before syncing');
  const started = Date.now();
  const deadline = started + settings.collectionMinutes * 60_000;
  const storage =
    !dryRun && process.env.ENABLE_VIDEO_MIRROR === 'true' ? releaseStorage(REPOSITORY, token) : null;
  let assets, uploaded;
  if (storage) {
    try {
      assets = await storage.list();
      uploaded = uploadedVideos(assets);
    } catch (error) {
      console.warn(`Could not check GitHub uploads before collection: ${error.message}`);
    }
  }
  const target = process.env.SYNC_ANIME_ID;
  const only = Number(process.env.SYNC_EPISODE || 0);
  if (only && !target) throw Error('Episode requires a catalog ID');
  const eligible = library.anime
    .filter((show) => due(show, started, target))
    .sort((a, b) => (Date.parse(a.last_synced_at) || 0) - (Date.parse(b.last_synced_at) || 0))
    .slice(0, limit);
  const ids = new Set(eligible.map((show) => show.catalogId));
  const { collected, failures, skipped, saved } = await collectCatalog(eligible, {
    database: dryRun ? null : database,
    deadline,
    uploaded,
    only,
    force: Boolean(target || settings.retryBlocked),
    mirrorEnabled: Boolean(storage),
  });
  const merged = mergeCollected(library, collected);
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
    try {
      const { discoverFallback, downloadFallback } = await import('./sources/anime-slayer.mjs');
      const deadline = started + 170 * 60_000;
      const staged = structuredClone(merged.library);
      staged.anime = staged.anime.filter((a) => ids.has(a.catalogId));
      if (only) settings.only = only;
      const index = await discoverFallback(
        staged,
        Math.min(deadline, Date.now() + 5 * 60_000),
        undefined,
        console.log,
        mirrorIssues,
      );
      videos = await prepareVideos(staged, {
        fallback: { index, download: downloadFallback },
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
      await saveCollected([], database, (current) => {
        videos.apply(current);
        for (const show of current.anime) {
          if (show.excluded_episodes?.length)
            show.episodes = show.episodes.filter(e => !excluded(show, e.number));
        }
        for (const row of current.anime) {
          if (!ids.has(row.catalogId)) continue;
          const issue = mirrorIssues.find((i) => i.catalogId === row.catalogId);
          if (issue)
            health(
              row,
              issue.episode == null ? 'Source unavailable' : 'Video check failed: ' + issue.episode,
            );
          else if (!configuredUrl(row, 'yalanime') && configuredUrl(row, 'anime_slayer'))
            health(row, null);
        }
      });
    }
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
    saved,
    extracted: collected.length,
    videoLinks: videos?.linkedCount,
    failures,
    skipped,
    mirrorIssues,
  };
  await writeFile('sync-report.json', JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify(report, null, 2));
  if (failures.length || (target && mirrorIssues.length)) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(async (error) => {
    console.error(error.message);
    process.exitCode = 1;
    await summary(['## Sync stopped', ...issueLines([{ error: error.message }])]);
  });
}
