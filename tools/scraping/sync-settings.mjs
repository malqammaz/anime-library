export function readSettings(env = process.env) {
  function integer(name, fallback, maximum) {
    const raw = env[name]?.trim();
    if (!raw) return fallback;
    const value = Number(raw);
    if (!/^\d+$/.test(raw) || !Number.isSafeInteger(value) || value < 1 || value > maximum) {
      throw new Error(name + ' must be an integer between 1 and ' + maximum);
    }
    return value;
  }

  return {
    episodesPerAnime: integer('MIRROR_EPISODES_PER_ANIME', 30, 300),
    parallelDownloads: integer('MIRROR_PARALLEL_DOWNLOADS', 3, 8),
    collectionMinutes: integer('COLLECTION_MINUTES', 90, 160),
    downloadMinutes: integer('MIRROR_DOWNLOAD_MINUTES', 120, 170),
    retryBlocked: env.RETRY_BLOCKED === 'true',
  };
}
