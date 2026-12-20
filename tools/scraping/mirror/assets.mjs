import { createHash } from 'node:crypto';
import { numberOf } from '../catalog/library-merge.mjs';
export const assetPattern = /^(episode-[a-f0-9]{64})\.(?:mp4|mkv|webm|mov|m4v|avi)$/;

export function episodeAssetKey(page, number) {
  const id = createHash('sha256')
    .update(JSON.stringify([page, numberOf(number)]))
    .digest('hex');
  return `episode-${id}`;
}

export function uploadedVideos(assets) {
  const videos = new Map();
  for (const asset of assets) {
    const match = assetPattern.exec(asset.name);
    if (match && asset.state === 'uploaded' && asset.size > 0) videos.set(match[1], asset);
  }
  return videos;
}
