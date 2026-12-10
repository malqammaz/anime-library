import { decodeProgressRecords } from '../utils/playbackRecords.ts';
import type { PlaybackRecord, ProgressRecords } from '../types/library.ts';
const pendingKey = 'anime-library-progress-outbox-v3';
let memory: ProgressRecords = {};
let storageFailed = false;
function read(): ProgressRecords {
  if (storageFailed) return { ...memory };
  try {
    const value = JSON.parse(localStorage.getItem(pendingKey) || '{}');
    return decodeProgressRecords(value);
  } catch {
    return { ...memory };
  }
}
function write(value: ProgressRecords) {
  memory = { ...value };
  try {
    localStorage.setItem(pendingKey, JSON.stringify(value));
    storageFailed = false;
  } catch {
    storageFailed = true;
  }
}
export function pendingProgress() {
  return read();
}
export function queueProgress(key: string, record: PlaybackRecord) {
  write({ ...read(), [key]: record });
}
export function acknowledgeProgress(key: string, record: PlaybackRecord) {
  const pending = read();
  if (
    pending[key]?.updated_at === record.updated_at &&
    pending[key]?.position_seconds === record.position_seconds &&
    pending[key]?.duration_seconds === record.duration_seconds
  ) {
    delete pending[key];
    write(pending);
  }
}
export function mergeProgress(remote: ProgressRecords, pending: ProgressRecords): ProgressRecords {
  const result = { ...remote };
  for (const [key, value] of Object.entries(pending)) {
    if (!value || !Number.isFinite(value.position_seconds)) continue;
    // An unacknowledged local edit is the desired position, including rewinds.
    result[key] = value;
  }
  return result;
}
