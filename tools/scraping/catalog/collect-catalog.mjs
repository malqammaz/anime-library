import { source as configuredUrl } from '../sources/providers.mjs';
import { collectShow } from '../sources/yalanime.mjs';
import { health, retry } from '../plan.mjs';
import { saveCollected } from './save-collected.mjs';

export async function collectCatalog(
  eligible,
  { database, deadline, uploaded, only, force, mirrorEnabled },
) {
  const collected = [],
    failures = [],
    skipped = [];
  const queue = [];
  for (const show of eligible) {
    if (configuredUrl(show, 'yalanime', console.log)) queue.push(show);
    else skipped.push({ title: show.title, reason: 'No valid Yalanime URL' });
    if (!mirrorEnabled) console.log('[anime_slayer] #' + show.catalogId + ' skipped: mirror disabled');
  }
  const saved = { addedEpisodes: 0, updatedEpisodes: 0, unchanged: true };
  let cursor = 0;
  async function worker() {
    while (cursor < queue.length && Date.now() < deadline - 30000) {
      const show = queue[cursor++];
      let result, issue;
      try {
        result = await retry(
          () =>
            collectShow(show, {
              deadline,
              uploaded,
              only,
              force,
            }),
          deadline,
        );
        collected.push(result);
        if (
          result.truncated ||
          result.paginationErrors?.length ||
          result.episodes.some((e) => !e.alreadyUploaded && (e.error || !e.links?.length))
        )
          issue = 'Partial extraction';
      } catch (error) {
        issue = error.message.match(/HTTP [0-9]{3}/)?.[0] || 'Collection failed';
        console.warn('Collection failed for #' + show.catalogId, issue);
      }
      if (issue) failures.push({ title: show.title, error: issue });
      if (database) {
        const checkpoint = await saveCollected(result ? [result] : [], database, (latest) => {
          const row = latest.anime.find((a) => a.catalogId === show.catalogId);
          if (row && configuredUrl(row, 'yalanime') === configuredUrl(show, 'yalanime'))
            health(row, issue);
        });
        saved.addedEpisodes += checkpoint.addedEpisodes;
        saved.updatedEpisodes += checkpoint.updatedEpisodes;
        saved.unchanged &&= checkpoint.unchanged;
      }
    }
  }
  await Promise.all([worker(), worker()]);
  if (cursor < queue.length) failures.push({ error: 'Time limit reached; saved completed series' });

  return { collected, failures, skipped, saved };
}
