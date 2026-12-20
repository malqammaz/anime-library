export function pageKey(value) {
  try {
    const url = new URL(value);
    if (!/^https?:$/.test(url.protocol)) return null;
    return `${url.hostname.replace(/^www\./, '').toLowerCase()}${decodeURIComponent(url.pathname).replace(/\/+$/, '')}`;
  } catch { return null; }
}
export const numberOf = value => {
  const text = String(value ?? '').replace(/[٠-٩]/g, c => String('٠١٢٣٤٥٦٧٨٩'.indexOf(c))).trim();
  if (!/^\d+(?:\.\d+)?$/.test(text)) throw new Error('Invalid episode number');
  return Number(text);
};
export const excluded = (show, number) =>
  show.excluded_episodes?.some(n => numberOf(n) === numberOf(number)) ?? false;
function safeUrl(value) {
  const url = new URL(value);
  if (!/^https?:$/.test(url.protocol)) throw new Error('Invalid URL');
  return url.href;
}
export function mergeCollected(library, collected) {
  if (!Array.isArray(library.anime)) throw new Error('The catalog must contain an anime array');
  const staged = structuredClone(library);
  const counts = {shows: 0, addedEpisodes: 0, updatedEpisodes: 0};
  for (const data of collected) {
    if (typeof data.title !== 'string' || !data.title.trim() || !Array.isArray(data.episodes)) throw new Error('Invalid extracted anime');
    const show = staged.anime.find(a => a.catalogId != null &&
      String(a.catalogId) === String(data.catalogId));
    // A removed entry or edited URL invalidates the in-flight collection.
    if (!show || show.provider_options?.yalanime?.enabled === false || !data.originalUrl || show.source_urls?.yalanime !== data.originalUrl) continue;
    if (typeof show.title !== 'string' || !show.title.trim()) show.title = data.title;
    if (data.image) show.image = safeUrl(data.image);
    if (!Object.hasOwn(show, 'episodes')) show.episodes = [];
    if (!Array.isArray(show.episodes)) throw new Error('Invalid stored episode list');
    for (const episode of data.episodes) {
      const number = numberOf(episode.number);
      if (excluded(show, number)) continue;
      const hasLinks = !episode.error && Array.isArray(episode.links) && episode.links.length > 0;
      let old = show.episodes.find(e => numberOf(e.number) === number);
      if (!old) { old = {number, title: episode.title || `الحلقة ${number}`, links: []}; show.episodes.push(old); counts.addedEpisodes++; }
      else if (hasLinks) counts.updatedEpisodes++;
      if (!hasLinks) continue;
      if (!old.title || /^مشاهدة(?: الحلقة)?$/.test(old.title.trim())) old.title = `الحلقة ${number}`;
      if (!Array.isArray(old.links)) throw new Error('Invalid stored episode links');
      const links = new Map(old.links.filter(link => link.source !== 'yalanime').map(link => [link.url, link]));
      for (const link of episode.links) {
        const url = safeUrl(link.url);
        const existing = links.get(url);
        if (existing?.type === 'github-video') continue;
        const normalized = {...existing, ...link, url, source: 'yalanime', label: link.label || new URL(url).hostname};
        if (!normalized.quality) normalized.quality = normalized.label.match(/\b(?:FHD|HD|SD|4K|1080p|720p|480p)\b/i)?.[0] || '';
        links.set(url, normalized);
      }
      old.links = [...links.values()];
    }
    show.episodes.sort((a, b) => numberOf(a.number) - numberOf(b.number));
    counts.shows++;
  }
  return {library: staged, counts};
}
