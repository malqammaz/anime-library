import { decodeProgressRecords } from '../utils/playbackRecords.ts';
import type { Anime, Episode, CatalogRow, EpisodeEntry, DisplayProgress, ProgressRecords } from '../types/library.ts';
import { episodeKey, isEpisodeWatched } from '../../../watch-history.js';
import { progressKey } from './episodeProgress.ts';

export const progressCacheKey = 'anime-library-progress-v1';

export function keyFor(show: Anime, item: Episode) {
  return progressKey(show, item, episodeKey);
}

export function readCachedProgress(): ProgressRecords {
  try {
    const value = JSON.parse(localStorage.getItem(progressCacheKey) || '{}');
    return decodeProgressRecords(value);
  } catch {
    return {};
  }
}

export function cacheProgress(records: ProgressRecords) {
  try {
    localStorage.setItem(progressCacheKey, JSON.stringify(records));
  } catch {}
}

export function recordFor(records: ProgressRecords, show: Anime, item: Episode): DisplayProgress | null {
  const value = records?.[keyFor(show, item)];
  if (!value || !Number.isFinite(value.position_seconds)) return null;
  const seconds = Math.max(0, value.position_seconds);
  const duration =
    typeof value.duration_seconds === 'number' && Number.isFinite(value.duration_seconds) && value.duration_seconds > 0
      ? value.duration_seconds
      : null;
  return { seconds, duration, updated: Date.parse(value.updated_at) || 0 };
}

export function isPartial(record: DisplayProgress | null | undefined): record is DisplayProgress {
  return Boolean(
    record && record.seconds > 0 && (!record.duration || record.seconds < record.duration - 3),
  );
}

export function percent(record: DisplayProgress | null | undefined) {
  return record?.duration
    ? Math.min(100, Math.max(0, Math.round((record.seconds / record.duration) * 100)))
    : null;
}

export function formatTime(seconds: number) {
  const total = Math.max(0, Math.floor(Number(seconds) || 0));
  const h = Math.floor(total / 3600);
  const m = Math.floor(total / 60) % 60;
  const s = String(total % 60).padStart(2, '0');
  return h ? h + ':' + String(m).padStart(2, '0') + ':' + s : m + ':' + s;
}

export function episodeEntries(show: Anime, index: number, watched: ReadonlySet<string>, records: ProgressRecords): EpisodeEntry[] {
  return show.episodes.map((item, position) => ({
    show,
    index,
    item,
    position,
    watched: isEpisodeWatched(watched, show, item),
    progress: recordFor(records, show, item),
  }));
}

export function resumeFor(entries: readonly EpisodeEntry[]): EpisodeEntry | undefined {
  let first: EpisodeEntry | undefined;
  let best: EpisodeEntry | undefined;
  for (const entry of entries) {
    if (entry.watched) continue;
    first ??= entry;
    if (isPartial(entry.progress) && (!best || entry.progress.updated > (best.progress?.updated ?? 0) || (entry.progress.updated === best.progress?.updated && entry.position > best.position))) best = entry;
  }
  return best ?? first;
}

export function catalogRows(anime: readonly Anime[], watched: ReadonlySet<string>, records: ProgressRecords): CatalogRow[] {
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

export function continueEntries(rows: readonly CatalogRow[], limit = 8): EpisodeEntry[] {
  return rows
    .flatMap(row => row.state === 'watching' && row.resume ? [row.resume] : [])
    .sort((a, b) => (b.progress?.updated || 0) - (a.progress?.updated || 0))
    .slice(0, limit);
}

export function latestEntries(rows: readonly CatalogRow[], limit = 8): EpisodeEntry[] {
  if (!Number.isSafeInteger(limit) || limit <= 0) return [];
  const latest: EpisodeEntry[] = [];
  for (const row of rows) for (const entry of row.entries) {
    const order = entry.item.addedOrder;
    if (order === undefined || !Number.isSafeInteger(order) || order <= 0) continue;
    if (latest.length === limit && order <= (latest[latest.length - 1].item.addedOrder ?? 0)) continue;
    const i = latest.findIndex(e => (e.item.addedOrder ?? 0) < order);
    latest.splice(i < 0 ? latest.length : i, 0, entry);
    if (latest.length > limit) latest.pop();
  }
  return latest;
}

// Group the recent episode window, retaining the latest episode and the number of recent releases.
export function latestGroups(rows: readonly CatalogRow[], limit = 8): (EpisodeEntry & { recentCount: number })[] {
  const groups = new Map<number, EpisodeEntry & { recentCount: number }>();
  for (const entry of latestEntries(rows, limit)) {
    const group = groups.get(entry.index);
    if (group) group.recentCount++;
    else groups.set(entry.index, { ...entry, recentCount: 1 });
  }
  return [...groups.values()];
}
