import type { WatchIdentity, WatchChange } from '../types/library.ts';
const cacheKey = 'anime-library-watch-cache-v3',
  queueKey = 'anime-library-watch-queue-v3';
function read(key: string): unknown[] {
  try {
    const value = JSON.parse(localStorage.getItem(key) || '[]');
    return Array.isArray(value) ? value : [];
  } catch {
    return [];
  }
}
function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {}
}
export function readWatchCache(): string[] {
  return read(cacheKey).filter((k): k is string => typeof k === 'string');
}
export function writeWatchCache(keys: Iterable<string>) {
  write(cacheKey, [...keys]);
}
export function readWatchQueue(): WatchChange[] {
  return read(queueKey).filter(
    (e): e is WatchChange =>
      !!e && typeof e === 'object' && 'key' in e && 'legacy' in e && 'watched' in e &&
      typeof e.key === 'string' &&
      typeof e.legacy === 'string' &&
      typeof e.watched === 'boolean',
  );
}
export function writeWatchQueue(queue: WatchChange[]) {
  write(queueKey, queue);
}
export function applyWatchChanges(keys: Iterable<string>, queue: readonly WatchChange[]): Set<string> {
  const result = new Set(keys);
  for (const { key, legacy, watched } of queue) {
    if (watched) result.add(key);
    else {
      result.delete(key);
      result.delete(legacy);
    }
  }
  return result;
}
export function enqueueWatch(queue: readonly WatchChange[], identity: WatchIdentity | string, watched: boolean): WatchChange[] {
  const { key, legacy } =
    typeof identity === 'string' ? { key: identity, legacy: identity } : identity;
  return [...queue.filter((e) => e.key !== key), { key, legacy, watched }];
}
