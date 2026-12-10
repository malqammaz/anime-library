export const defaults = Object.freeze({
  autoAdvance: true,
  countdown: 10,
  volume: 1,
  muted: false,
  speed: 1,
  layout: 'list',
  favorites: [],
  dismissed: [],
  segments: {},
});
export const preferenceKey = 'anime-library-preferences-v3';
export const speeds = [0.75, 1, 1.25, 1.5, 2];
const clamp = (n, min, max, fallback) =>
  typeof n === 'number' && Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
export function normalizePreferences(input = {}) {
  if (!input || typeof input !== 'object') input = {};
  const strings = (x) =>
    Array.isArray(x) ? [...new Set(x.filter((s) => typeof s === 'string'))] : [];
  const segments = {};
  if (input.segments && typeof input.segments === 'object')
    for (const [key, value] of Object.entries(input.segments)) {
      if (!Array.isArray(value)) continue;
      segments[key] = value
        .filter(
          (v) =>
            v &&
            ['intro', 'outro'].includes(v.kind) &&
            Number.isFinite(v.start) &&
            Number.isFinite(v.end) &&
            v.start >= 0 &&
            v.end > v.start &&
            v.end <= 86400,
        )
        .slice(0, 2);
    }
  return {
    autoAdvance: input.autoAdvance !== false,
    countdown: Math.round(clamp(input.countdown, 5, 30, 10)),
    volume: clamp(input.volume, 0, 1, 1),
    muted: input.muted === true,
    speed: speeds.includes(input.speed) ? input.speed : 1,
    layout: input.layout === 'grid' ? 'grid' : 'list',
    favorites: strings(input.favorites),
    dismissed: strings(input.dismissed),
    segments,
  };
}
export function readPreferences() {
  try {
    return normalizePreferences(JSON.parse(localStorage.getItem(preferenceKey) || '{}'));
  } catch {
    return normalizePreferences();
  }
}
export function updatePreferences(patch) {
  const value = normalizePreferences({ ...readPreferences(), ...patch });
  try {
    localStorage.setItem(preferenceKey, JSON.stringify(value));
  } catch {}
  return value;
}
export const showKey = (show) => (show.catalogId ? 'id:' + show.catalogId : 'title:' + show.title);
export function toggleValue(values, key) {
  return values.includes(key) ? values.filter((v) => v !== key) : [...values, key];
}
