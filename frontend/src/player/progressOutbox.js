const pendingKey = 'anime-library-progress-outbox-v3';
function read() {
  try {
    const value = JSON.parse(localStorage.getItem(pendingKey) || '{}');
    return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  } catch {
    return {};
  }
}
function write(value) {
  try {
    localStorage.setItem(pendingKey, JSON.stringify(value));
  } catch {}
}
export function pendingProgress() {
  return read();
}
export function queueProgress(key, record) {
  write({ ...read(), [key]: record });
}
export function acknowledgeProgress(key, record) {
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
export function mergeProgress(remote, pending) {
  const result = { ...remote };
  for (const [key, value] of Object.entries(pending)) {
    if (!value || !Number.isFinite(value.position_seconds)) continue;
    // An unacknowledged local edit is the desired position, including rewinds.
    result[key] = value;
  }
  return result;
}
