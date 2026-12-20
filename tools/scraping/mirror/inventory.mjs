import {assetPattern} from './assets.mjs';

export function inspectInventory(assets, library) {
  const valid = new Map();
  const invalid = [];
  let bytes = 0;
  for (const file of assets) {
    if (!assetPattern.test(file.name)) continue;
    if (file.state !== 'uploaded' || !(file.size > 0) || !file.browser_download_url ||
        (file.digest && !/^sha256:[a-f0-9]{64}$/i.test(file.digest))) {
      invalid.push(file.name);
      continue;
    }
    valid.set(file.browser_download_url, file);
    bytes += file.size;
  }
  const missing = [], referenced = new Set();
  for (const row of library.anime) for (const episode of row.episodes ?? []) {
    const links = (episode.links ?? []).filter(l => l.type === 'github-video');
    for (const link of links) referenced.add(link.url);
    if (!links.some(l => valid.has(l.url))) missing.push({catalogId: row.catalogId, episode: episode.number});
  }
  const unused = [...valid].filter(([url]) => !referenced.has(url)).map(([,file]) => file.name);
  return {valid, report: {bytes, files: valid.size, invalid, missing, unused}};
}

export function requested(requests, show, episode) {
  return requests.some(r => r.anime_id === show.catalogId && r.episode != null && Number(r.episode) === Number(episode.number));
}
