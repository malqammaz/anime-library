function safeUrl(value) {
  try {
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol) ? url.href : null;
  } catch {
    return null;
  }
}

function normalizeLink(link) {
  if (!link || typeof link !== 'object') throw new Error('صيغة رابط غير صحيحة.');
  const url = safeUrl(link.url);
  if (!url) throw new Error('يوجد رابط غير صالح؛ استخدم http أو https.');
  return {
    url,
    label: String(link.label || new URL(url).hostname),
    quality: String(link.quality || ''),
    type: String(link.type || ''),
  };
}

function normalizeEpisode(episode, index) {
  if (!episode || !Array.isArray(episode.links)) throw new Error(`روابط الحلقة ${index + 1} غير صحيحة.`);
  const number = episode.number ?? index + 1;
  return {
    number,
    ...(safeUrl(episode.thumbnail || episode.image || '') && {thumbnail:safeUrl(episode.thumbnail || episode.image)}),
    ...(Array.isArray(episode.segments)&&{segments:episode.segments.filter(s=>s&&['intro','outro'].includes(s.kind)&&Number.isFinite(s.start)&&Number.isFinite(s.end)&&s.start>=0&&s.end>s.start&&s.end<=86400)}),
    ...(Array.isArray(episode.timelineThumbnails)&&{timelineThumbnails:episode.timelineThumbnails.flatMap(t=>t&&Number.isFinite(t.start)&&Number.isFinite(t.end)&&t.end>t.start&&t.start>=0&&safeUrl(t.url)?[{start:t.start,end:t.end,url:safeUrl(t.url)}]:[])}),
    ...(Number.isSafeInteger(episode.addedOrder) && episode.addedOrder > 0 && {addedOrder: episode.addedOrder}),
    title: String(episode.title || `الحلقة ${number}`),
    links: episode.links.filter(link => link?.releaseMissing !== true).map(normalizeLink),
  };
}

function normalizeAnime(anime, index) {
  if (!anime || (anime.episodes !== undefined && !Array.isArray(anime.episodes))) {
    throw new Error(`قائمة الحلقات غير صحيحة في العنصر ${index + 1}.`);
  }
  return {
    ...(anime.catalogId != null && {catalogId: String(anime.catalogId)}),
    title: String(anime.title || anime.name || `أنمي ${index + 1}`),
    sync_issues: Array.isArray(anime.sync_issues) ? anime.sync_issues.slice(0,100)
      .filter(item => item && typeof item.code === 'string')
      .map(item => ({code:item.code, episode:Number(item.episode)||null}))
      : /^Video check failed: \d+$/.test(anime.last_error || '')
        ? [{code:'video',episode:Number(anime.last_error.split(':')[1])}]
        : anime.last_error ? [{code:'source',episode:null}] : [],
    series: String(anime.series || ''),
    next_episode_at: anime.status === 'completed' || anime.status === 'paused' ? null : anime.next_episode_at || null,
    source_urls: Object.fromEntries(Object.entries(anime.source_urls ?? {}).map(
      ([provider, url]) => [provider, safeUrl(url)]
    )),
    image: safeUrl(anime.image || anime.poster || ''),
    episodes: (anime.episodes || []).map(normalizeEpisode),
  };
}

export function normalizeLibrary(data) {
  if (Array.isArray(data?.anime)) return {anime: data.anime.map(normalizeAnime)};
  if (Array.isArray(data?.episodes)) return {anime: [normalizeAnime(data, 0)]};
  throw new Error('الملف يجب أن يحتوي anime أو episodes.');
}

export function parseLibraryRoute(hash, library) {
  const byId = hash.match(/^#anime-id\/([1-9]\d*)(?:\/episode\/([^/]*))?$/);
  if (byId) {
    const ai = library.anime.findIndex(anime => anime.catalogId === byId[1] || anime.seasonIds?.includes(byId[1]));
    if (ai === -1) return byId[2] === undefined ? {} : {missingEpisode:true};
    if (byId[2] === undefined) return {ai, ei: undefined};

    let number;
    try {
      number = decodeURIComponent(byId[2]);
    } catch {
      return {ai, missingEpisode:true};
    }
    const ei = library.anime[ai].episodes.findIndex(episode =>
      episode.origin
        ? episode.origin.catalogId === byId[1] && String(episode.origin.number) === number
        : String(episode.number) === number);
    return ei === -1 ? {ai, missingEpisode:true} : {ai, ei};
  }
  const match = hash.match(/^#anime\/(\d+)(?:\/episode\/(\d+))?$/);
  if (!match) return {};
  const ai = Number(match[1]);
  const ei = match[2] === undefined ? undefined : Number(match[2]);
  const anime = library.anime[ai];
  if (!anime || (ei !== undefined && !anime.episodes[ei])) return {};
  return {ai, ei};
}
