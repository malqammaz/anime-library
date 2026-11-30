const storageKey = 'anime-library-watched-episodes-v1';

export function episodeKey(anime, episode) {
  const title = anime.title.normalize('NFKC').trim().toLowerCase();
  const number = String(episode.number).normalize('NFKC').trim();
  return JSON.stringify([title, number]);
}

export function createWatchHistory(getStorage) {
  let watched = new Set();
  try {
    const stored = JSON.parse(getStorage().getItem(storageKey) || '[]');
    if (Array.isArray(stored)) watched = new Set(stored.filter(key => typeof key === 'string'));
  } catch {
    // The catalog is usable even when browser storage is unavailable.
  }

  return {
    replace(keys) {
      watched = new Set(keys);
    },
    has: key => watched.has(key),
    hasWatchedAnime: anime => anime.episodes.length > 0 &&
      anime.episodes.every(episode => watched.has(episodeKey(anime, episode))),
    toggle(key) {
      const updated = new Set(watched);
      if (!updated.delete(key)) updated.add(key);
      getStorage().setItem(storageKey, JSON.stringify([...updated]));
      watched = updated;
    },
  };
}
