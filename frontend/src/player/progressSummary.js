import { episodeKey, isEpisodeWatched } from '../../../watch-history.js';
import { progressKey } from './episodeProgress.js';

export const progressCacheKey = 'anime-library-progress-v1';

export function keyFor(show, item) {
  return progressKey(show, item, episodeKey);
}

export function readCachedProgress() {
  try {
    const value = JSON.parse(localStorage.getItem(progressCacheKey) || '{}');
    return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  } catch {
    return {};
  }
}

export function cacheProgress(records) {
  try {
    localStorage.setItem(progressCacheKey, JSON.stringify(records));
  } catch {}
}

export function recordFor(records, show, item) {
  const value = records?.[keyFor(show, item)];
  if (!value || !Number.isFinite(value.position_seconds)) return null;
  const seconds = Math.max(0, value.position_seconds);
  const duration =
    Number.isFinite(value.duration_seconds) && value.duration_seconds > 0
      ? value.duration_seconds
      : null;
  return { seconds, duration, updated: Date.parse(value.updated_at) || 0 };
}

export function isPartial(record) {
  return Boolean(
    record && record.seconds > 0 && (!record.duration || record.seconds < record.duration - 3),
  );
}

export function percent(record) {
  return record?.duration
    ? Math.min(100, Math.max(0, Math.round((record.seconds / record.duration) * 100)))
    : null;
}

export function formatTime(seconds) {
  const total = Math.max(0, Math.floor(Number(seconds) || 0));
  const h = Math.floor(total / 3600);
  const m = Math.floor(total / 60) % 60;
  const s = String(total % 60).padStart(2, '0');
  return h ? h + ':' + String(m).padStart(2, '0') + ':' + s : m + ':' + s;
}

export function episodeEntries(show, index, watched, records) {
  return show.episodes.map((item, position) => ({
    show,
    index,
    item,
    position,
    watched: isEpisodeWatched(watched, show, item),
    progress: recordFor(records, show, item),
  }));
}

export function resumeFor(entries) {
  const partial = entries
    .filter((entry) => !entry.watched && isPartial(entry.progress))
    .sort((a, b) => b.progress.updated - a.progress.updated || b.position - a.position);
  return partial[0] || entries.find((entry) => !entry.watched);
}

export function catalogRows(anime, watched, records) {
  return anime.map((show, index) => {
    const entries = episodeEntries(show, index, watched, records);
    const count = entries.filter((entry) => entry.watched).length;
    const resume = resumeFor(entries);
    const state =
      entries.length && count === entries.length
        ? 'completed'
        : count || entries.some((entry) => !entry.watched && isPartial(entry.progress))
          ? 'watching'
          : 'unwatched';
    return { show, index, entries, count, resume, state, name: show.title, search: show.title };
  });
}

export function continueEntries(rows, limit = 8) {
  return rows
    .filter((row) => row.state === 'watching' && row.resume)
    .map((row) => row.resume)
    .sort((a, b) => (b.progress?.updated || 0) - (a.progress?.updated || 0))
    .slice(0, limit);
}

export function latestEntries(rows, limit = 8) {
  return rows
    .flatMap((row) => row.entries)
    .filter((entry) => Number.isSafeInteger(entry.item.addedOrder) && entry.item.addedOrder > 0)
    .sort((a, b) => b.item.addedOrder - a.item.addedOrder)
    .slice(0, limit);
}

// Group the recent episode window, retaining the latest episode and the number of recent releases.
export function latestGroups(rows, limit = 8) {
  const groups = new Map();
  for (const entry of latestEntries(rows, limit)) {
    if (groups.has(entry.index)) groups.get(entry.index).recentCount++;
    else groups.set(entry.index, { ...entry, recentCount: 1 });
  }
  return [...groups.values()];
}
