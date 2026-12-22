export function episodeKey(anime,episode){
  if (episode.origin) return episodeKey(episode.origin, episode.origin);
  const title=anime.title.normalize('NFKC').trim().toLowerCase();
  const number=String(episode.number).normalize('NFKC').trim();
  return JSON.stringify([title,number]);
}
export function stableEpisodeKey(anime,episode){
  if (episode.origin) return stableEpisodeKey(episode.origin, episode.origin);
  return anime.catalogId?JSON.stringify(['id:'+anime.catalogId,String(episode.number)]):episodeKey(anime,episode);
}
export function watchIdentity(anime,episode){return {key:stableEpisodeKey(anime,episode),legacy:episodeKey(anime,episode)};}
export function isEpisodeWatched(watched,anime,episode){const id=watchIdentity(anime,episode);return watched.has(id.key)||watched.has(id.legacy);}
