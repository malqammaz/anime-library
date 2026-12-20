import { DOMParser } from 'linkedom';
import { collectEpisodes } from './yalanime-collector.js';
import { source as configuredUrl } from './providers.mjs';
import { excluded, pageKey } from '../catalog/library-merge.mjs';
import { episodeAssetKey } from '../mirror/assets.mjs';
const SITE = 'https://yalanime.com';
const allowedPage = (raw) => {
  const url = new URL(raw);
  if (
    !/^https?:$/.test(url.protocol) ||
    !['yalanime.com', 'www.yalanime.com'].includes(url.hostname) ||
    url.username ||
    url.password ||
    url.port
  )
    throw new Error('Only Yalanime page URLs are supported');
  return new URL(url.pathname + url.search, SITE);
};

// Parse HTML only. No scripts, ads, media players or downloads are executed.
export async function fetchPage(raw, options = {}) {
  let url = allowedPage(raw);
  const method = options.method || 'GET';
  if (
    method !== 'GET' &&
    (method !== 'POST' ||
      url.pathname !== '/wp-admin/admin-ajax.php' ||
      !(options.body instanceof URLSearchParams) ||
      options.body.get('action') !== 'anime_pro_get_episodes_chunk')
  ) {
    throw new Error('Only public episode-list pagination POSTs are supported');
  }
  for (let redirect = 0; redirect < 5; redirect++) {
    const response = await fetch(url, {
      signal: options.signal,
      redirect: 'manual',
      method,
      ...(method === 'POST' ? { body: options.body } : {}),
      headers: {
        'User-Agent': 'AnimeLibrarySync/1.0',
        Accept: method === 'POST' ? 'application/json' : 'text/html',
      },
    });
    if ([301, 302, 303, 307, 308].includes(response.status)) {
      const target = response.headers.get('location');
      await response.body?.cancel();
      if (method !== 'GET') throw new Error('Unexpected episode pagination redirect');
      if (!target) throw new Error('Redirect has no location');
      url = allowedPage(new URL(target, url));
      continue;
    }
    return response;
  }
  throw new Error('Too many redirects');
}

export async function collectShow(show, { deadline, fetchHtml = fetchPage, uploaded, only, force }) {
  const pageUrl = allowedPage(configuredUrl(show, 'yalanime'));
  const response = await fetchHtml(pageUrl.href, {
    signal: AbortSignal.timeout(Math.min(30000, Math.max(1, deadline - Date.now()))),
  });
  if (!response.ok) throw new Error(`Anime page HTTP ${response.status}`);
  const base = new URL(response.url || pageUrl);
  const doc = new DOMParser().parseFromString(await response.text(), 'text/html');
  if (!/^\/anime\/[^/]+\/?$/.test(base.pathname)) {
    throw new Error('Unexpected anime page redirect');
  }
  const key = pageKey(pageUrl.href);
  const known = new Set(
    show.episodes?.filter((e) => e.links?.length && !e.blockedMirrorSource).map((e) => Number(e.number)),
  );
  const isUploaded = (number) =>
    excluded(show, number) || (only
      ? Number(number) !== only
      : !force && (uploaded?.has(episodeAssetKey(key, number)) || known.has(Number(number))));
  const result = await collectEpisodes(doc, base, fetchHtml, isUploaded, deadline);
  if (only) result.episodes = result.episodes?.filter((e) => Number(e.number) === only);
  if (result.error || !result.episodes?.length)
    throw new Error(result.error || 'No episodes discovered');
  const title = typeof show.title === 'string' && show.title.trim() ? show.title : result.title;
  if (!title) throw new Error('The anime page has no title');
  return { ...result, title, catalogId: show.catalogId, originalUrl: show.source_urls.yalanime };
}
