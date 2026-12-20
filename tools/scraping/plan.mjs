import { excluded, numberOf } from './catalog/library-merge.mjs';
import { setTimeout as sleep } from 'node:timers/promises';

export function missing(show) {
  const available = new Set(show.episodes.map((e) => numberOf(e.number)));
  const end = Math.min(
    10000,
    Math.max(0, ...available, show.status === 'completed' ? show.total_episodes || 0 : 0),
  );
  return Array.from({ length: Math.floor(end) }, (_, i) => i + 1).filter((n) => !available.has(n) && !excluded(show, n));
}

export function due(show, now, target) {
  if (target) return String(show.catalogId) === target;
  if (show.sync_enabled === false || show.status === 'paused') return false;
  if (show.last_error || missing(show).length || show.episodes.some((e) => !e.links?.length))
    return true;
  if (
    show.status === 'completed' &&
    show.episodes.length &&
    (!show.total_episodes || show.episodes.length + (show.excluded_episodes?.length || 0) >= show.total_episodes)
  )
    return false;
  return !(Date.parse(show.next_episode_at) > now && show.episodes.length);
}

export async function retry(task, deadline, wait = sleep) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await task();
    } catch (error) {
      const delay = 1000 * 2 ** attempt;
      if (
        attempt >= 2 ||
        Date.now() + delay >= deadline ||
        !/fetch failed|timeout|timed out|HTTP (429|5\d\d)|ECONNRESET/i.test(error.message)
      )
        throw error;
      await wait(delay);
    }
  }
}

export function health(show, issue) {
  const at = new Date().toISOString();
  show.last_error = issue || null;
  if (!issue) show.last_synced_at = at;
  show.sync_log = [{ at, error: issue || null }, ...(show.sync_log || [])].slice(0, 12);
}
