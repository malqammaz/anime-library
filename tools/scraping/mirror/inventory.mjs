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

// A full inventory includes paused shows even though they are excluded from downloads.
export function inventoryIssues(report, issues, {target, only, limitedIds} = {}) {
  if (!report) return [];
  const result = [];
  // Invalid uploads are excluded from valid. Affected episodes are reported below.
  // Unreferenced files remain in diagnostics without failing unrelated requests.
  for (const {catalogId, episode} of report.missing) {
    if (target && String(catalogId) !== String(target)) continue;
    if (limitedIds && !limitedIds.has(catalogId)) continue;
    if (only && Number(episode) !== Number(only)) continue;
    if (issues.some(i => i.catalogId === catalogId && i.episode != null &&
        Number(i.episode) === Number(episode))) continue;
    result.push({catalogId, episode, error:'Missing GitHub Release video'});
  }
  return result;
}

export function finishedRequests(requests, ids, issues, completed = new Set()) {
  return requests.filter(r => {
    if (r.anime_id != null && !ids.has(r.anime_id)) return false;
    if (r.episode != null) return completed.has(r.id);
    return !issues.some(i => r.anime_id == null || i.catalogId == null || i.catalogId === r.anime_id);
  }).map(r => r.id);
}

// Also check paused shows and episodes outside the normal download window.
export function reconcileReleaseLinks(assets, document) {
  const {valid} = inspectInventory(assets, document);
  for (const show of document.anime) for (const episode of show.episodes ?? []) {
    for (const link of episode.links ?? []) {
      if (link.type !== 'github-video') continue;
      if (valid.has(link.url)) delete link.releaseMissing;
      else link.releaseMissing = true;
    }
  }
}
