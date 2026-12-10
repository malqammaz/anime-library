export function episodeKey(anime, episode) {
  const title = anime.title.normalize('NFKC').trim().toLowerCase();
  const number = String(episode.number).normalize('NFKC').trim();
  return JSON.stringify([title, number]);
}
