import {pageKey} from '../catalog/library-merge.mjs';

export const providers = {
  yalanime: {hosts: ['yalanime.com', 'www.yalanime.com'], path: /^\/anime\/[^/]+\/?$/},
  anime_slayer: {hosts: ['animeslayer.to'], path: /^\/e\/[\w-]+\/?$/},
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
  report('processing ' + url.hostname + url.pathname);
  return url.href;
}

// Keep existing release names for Yalanime entries.
export function assetKey(show) {
  return pageKey(source(show, 'yalanime') || source(show, 'anime_slayer'));
}
