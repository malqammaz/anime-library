import { source as configuredUrl } from '../sources/providers.mjs';
import { collectShow } from '../sources/yalanime.mjs';
import { health, retry } from '../plan.mjs';
import { saveCollected } from './save-collected.mjs';

export async function collectCatalog(
  eligible,
  { database, deadline, uploaded, only, force, mirrorEnabled, requests = [], collect = collectShow },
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
  // Queue the read and merge too, so each worker starts from the last committed revision.
  // A failed save rejects the chain and prevents later writes in this run.
  let pendingSave = Promise.resolve();
  let cursor = 0;
  async function worker() {
    while (cursor < queue.length && Date.now() < deadline - 30000) {
      const show = queue[cursor++];
      let result, issue;
      const incomplete = [];
      try {
        result = await retry(
          () =>
            collect(show, {
              deadline,
              uploaded,
              only,
              force,
              refresh: requests.filter(r => r.anime_id === show.catalogId && r.episode != null).map(r => Number(r.episode)),
            }),
          deadline,
        );
        collected.push(result);
        for (const episode of result.episodes) {
          if (episode.alreadyUploaded || (!episode.error && episode.links?.length)) continue;
          incomplete.push({
            catalogId: show.catalogId, title: show.title, episode: episode.number,
            error: episode.error ? 'Yalanime: ' + String(episode.error).split('\n')[0].replace(/https?:\/\/\S+/g, '[URL]').slice(0,180)
              : 'Yalanime: no playable links',
          });
        }
        if (result.truncated || result.paginationErrors?.length) issue = 'Incomplete episode list';
        else if (incomplete.length) issue = 'Partial extraction';
      } catch (error) {
        issue = error.message.match(/HTTP [0-9]{3}/)?.[0] || 'Collection failed';
        console.warn('Collection failed for #' + show.catalogId, issue);
      }
      failures.push(...incomplete);
      if (issue && !incomplete.length) failures.push({ catalogId: show.catalogId, title: show.title, error: issue });
      if (database) {
        pendingSave = pendingSave.then(() =>
          saveCollected(result ? [result] : [], database, (latest) => {
            const row = latest.anime.find((a) => a.catalogId === show.catalogId);
            if (row && configuredUrl(row, 'yalanime') === configuredUrl(show, 'yalanime'))
              health(row, issue);
          }),
        );
        const checkpoint = await pendingSave;
        saved.addedEpisodes += checkpoint.addedEpisodes;
        saved.updatedEpisodes += checkpoint.updatedEpisodes;
        saved.unchanged &&= checkpoint.unchanged;
      }
    }
  }
  await Promise.all([worker(), worker()]);
  for (const show of queue.slice(cursor)) failures.push({ catalogId: show.catalogId, title: show.title, error: 'Collection deadline reached' });

  return { collected, failures, skipped, saved };
}
