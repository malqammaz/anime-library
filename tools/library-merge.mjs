const titleKey = value => String(value ?? '').normalize('NFKC').trim()
  .replace(/^[اأإ]نمي\s+/, '').replace(/\s+/g, ' ').toLowerCase();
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
function safeUrl(value) {
  const url = new URL(value);
  if (!/^https?:$/.test(url.protocol)) throw new Error('Invalid URL');
  return url.href;
}
export function mergeCollected(library, collected, {onlyExisting = true} = {}) {
  if (!Array.isArray(library.anime)) throw new Error('The catalog must contain an anime array');
  const staged = structuredClone(library);
  const counts = {shows: 0, addedEpisodes: 0, updatedEpisodes: 0};
  for (const data of collected) {
    if (typeof data.title !== 'string' || !data.title.trim() || !Array.isArray(data.episodes)) throw new Error('Invalid extracted anime');
    const key = pageKey(data.animeUrl);
    if (!key) throw new Error('Invalid anime URL');
    let show = staged.anime.find(a => a && (
      (key && pageKey(a.animeUrl) === key) ||
      (data.originalUrl && pageKey(a.animeUrl) === pageKey(data.originalUrl)) ||
      (a.title && titleKey(a.title) === titleKey(data.title))
    ));
    // Respect entries removed while a scheduled run was collecting data.
    if (!show && onlyExisting) continue;
    if (!show) { show = {title: data.title, animeUrl: data.animeUrl, episodes: []}; staged.anime.push(show); }
    if (typeof show.title !== 'string' || !show.title.trim()) show.title = data.title;
    show.animeUrl = safeUrl(data.animeUrl);
    if (data.image) show.image = safeUrl(data.image);
    if (!Object.hasOwn(show, 'episodes')) show.episodes = [];
    if (!Array.isArray(show.episodes)) throw new Error('Invalid stored episode list');
    for (const episode of data.episodes) {
      const number = numberOf(episode.number);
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
