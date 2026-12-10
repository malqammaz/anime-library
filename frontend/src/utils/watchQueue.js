const cacheKey = 'anime-library-watch-cache-v3',
  queueKey = 'anime-library-watch-queue-v3';
function read(key) {
  try {
    const value = JSON.parse(localStorage.getItem(key) || '[]');
    return Array.isArray(value) ? value : [];
  } catch {
    return [];
  }
}
function write(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {}
}
export function readWatchCache() {
  return read(cacheKey).filter((k) => typeof k === 'string');
}
export function writeWatchCache(keys) {
  write(cacheKey, [...keys]);
}
export function readWatchQueue() {
  return read(queueKey).filter(
    (e) =>
      e &&
      typeof e.key === 'string' &&
      typeof e.legacy === 'string' &&
      typeof e.watched === 'boolean',
  );
}
export function writeWatchQueue(queue) {
  write(queueKey, queue);
}
export function applyWatchChanges(keys, queue) {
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
export function enqueueWatch(queue, identity, watched) {
  const { key, legacy } =
    typeof identity === 'string' ? { key: identity, legacy: identity } : identity;
  return [...queue.filter((e) => e.key !== key), { key, legacy, watched }];
}
