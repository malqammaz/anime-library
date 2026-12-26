import {pageKey} from '../catalog/library-merge.mjs';

export const providers = {
  yalanime: {hosts: ['yalanime.com', 'www.yalanime.com'], path: /^\/anime\/[^/]+\/?$/},
  anime_slayer: {hosts: ['animeslayer.to'], path: /^\/(?:title|e)\/(?:[\w;-]|%3[Bb])+\/?$/},
  anime4up: {hosts: ['anime4up.boats'], path: /^\/$/},
};

export function source(show, name, log) {
  const raw = show?.source_urls?.[name];
  const report = message => log?.('[' + name + '] #' + show?.catalogId + ' ' + message);
  if (show?.provider_options?.[name]?.enabled === false) {
    report('skipped: disabled');
    return null;
  }
  if (raw == null || (typeof raw === 'string' && !raw.trim())) {
    report('skipped: URL missing or empty');
    return null;
  }
  const rule = providers[name];
  const url = typeof raw === 'string' && URL.parse(raw.trim());
  if (!url || !rule?.hosts?.includes(url.hostname) || url.protocol !== 'https:' ||
      url.username || url.password || url.port || url.hash || !rule.path.test(url.pathname) || !pageKey(url)) {
    report('skipped: invalid provider URL');
    return null;
  }
  if (name === 'anime4up' && !/^\?anime=[a-f0-9]{12}(?:&ep=\d+(?:\.\d+)?)?$/.test(url.search)) {
    report('skipped: expected ?anime=<id> with optional episode');
    return null;
  }
  if (name === 'anime_slayer') {
    // Both routes use the same series slug. Only /e/ contains episodesData.
    url.pathname = url.pathname.replace(/^\/title\//, '/e/').replace(/%3b/ig, ';').replace(/\/$/, '');
  }
  report('processing ' + url.hostname + url.pathname);
  return url.href;
}

// Keep existing release names for Yalanime entries.
export function assetKey(show) {
  const original = source(show, 'yalanime') || source(show, 'anime_slayer');
  if (original) return pageKey(original);
  const page = source(show, 'anime4up');
  return page && 'anime4up.boats/' + new URL(page).searchParams.get('anime');
}
