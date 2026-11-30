function safeUrl(value) {
  try {
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol) ? url.href : null;
  } catch {
    return null;
  }
}

function normalizeLink(link) {
  if (!link || typeof link !== 'object') throw new Error('Invalid viewing link.');
  const url = safeUrl(link.url);
  if (!url) throw new Error('Viewing links must use HTTP or HTTPS.');
  const label = String(link.label || new URL(url).hostname);
  return {
    url,
    label: label === 'تحميل من GitHub' ? 'Download from GitHub' : label,
    quality: String(link.quality || ''),
    type: String(link.type || ''),
  };
}

function normalizeEpisode(episode, index) {
  if (!episode || !Array.isArray(episode.links)) throw new Error(`Invalid links for episode ${index + 1}.`);
  const number = episode.number ?? index + 1;
  const title = String(episode.title || '').trim();
  // Older catalog records include generated labels alongside custom titles.
  const defaultTitle = !title || /^مشاهدة(?: الحلقة)?$/.test(title) || title === `الحلقة ${number}`;
  return {
    number,
    ...(Number.isSafeInteger(episode.addedOrder) && episode.addedOrder > 0 && {addedOrder: episode.addedOrder}),
    title: defaultTitle ? `Episode ${number}` : title,
    links: episode.links.map(normalizeLink),
  };
}

function normalizeAnime(anime, index) {
  if (!anime || (anime.episodes !== undefined && !Array.isArray(anime.episodes))) {
    throw new Error(`Invalid episode list for anime ${index + 1}.`);
  }
  return {
    ...(anime.catalogId != null && {catalogId: String(anime.catalogId)}),
    title: String(anime.title || anime.name || `Anime ${index + 1}`),
    animeUrl: safeUrl(anime.animeUrl),
    image: safeUrl(anime.image || anime.poster || ''),
    episodes: (anime.episodes || []).map(normalizeEpisode),
  };
}

export function normalizeLibrary(data) {
  if (Array.isArray(data?.anime)) return {anime: data.anime.map(normalizeAnime)};
  if (Array.isArray(data?.episodes)) return {anime: [normalizeAnime(data, 0)]};
  throw new Error('The catalog must contain an anime or episodes array.');
}

export function parseLibraryRoute(hash, library) {
  const byId = hash.match(/^#anime-id\/([1-9]\d*)(?:\/episode\/([^/]*))?$/);
  if (byId) {
    const ai = library.anime.findIndex(anime => anime.catalogId === byId[1]);
    if (ai === -1) return {};
    if (byId[2] === undefined) return {ai, ei: undefined};

    let number;
    try {
      number = decodeURIComponent(byId[2]);
    } catch {
      return {ai, ei: undefined};
    }
    const ei = library.anime[ai].episodes.findIndex(episode => String(episode.number) === number);
    return {ai, ei: ei === -1 ? undefined : ei};
  }
  const match = hash.match(/^#anime\/(\d+)(?:\/episode\/(\d+))?$/);
  if (!match) return {};
  const ai = Number(match[1]);
  const ei = match[2] === undefined ? undefined : Number(match[2]);
  const anime = library.anime[ai];
  if (!anime || (ei !== undefined && !anime.episodes[ei])) return {};
  return {ai, ei};
}
