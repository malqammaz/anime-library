import type { PlaybackRecord, ProgressRecords } from '../types/library.ts';
export function isPlaybackRecord(value: unknown): value is PlaybackRecord {
  if (!value || typeof value !== 'object' || !('position_seconds' in value) || !('duration_seconds' in value) || !('updated_at' in value)) return false;
  return typeof value.position_seconds === 'number' && Number.isFinite(value.position_seconds) && value.position_seconds >= 0 &&
    (value.duration_seconds === null || (typeof value.duration_seconds === 'number' && Number.isFinite(value.duration_seconds) && value.duration_seconds > 0)) &&
    typeof value.updated_at === 'string';
}
export function decodeProgressRecords(value: unknown): ProgressRecords {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid playback summary');
  return Object.fromEntries(Object.entries(value).filter((entry): entry is [string, PlaybackRecord] => isPlaybackRecord(entry[1])));
}
