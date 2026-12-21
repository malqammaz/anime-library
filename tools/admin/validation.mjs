import { providers, source } from '../scraping/sources/providers.mjs';

export const names = Object.keys(providers);

export function parseSettings(settings, previousOptions) {
  if (!settings?.provider_options) return null;
  const { status, total_episodes, next_episode_at, series, sync_enabled, provider_options } = settings;
  if (
    !['airing', 'completed', 'paused'].includes(status) ||
    typeof sync_enabled !== 'boolean' ||
    typeof series !== 'string' ||
    series.length > 100 ||
    (total_episodes !== null &&
      (!Number.isInteger(total_episodes) || total_episodes < 1 || total_episodes > 10000)) ||
    (next_episode_at && !Number.isFinite(Date.parse(next_episode_at)))
  )
    return null;
  const options = { ...previousOptions };
  for (const name of names) {
    const { enabled, priority } = provider_options[name] ?? {};
    if (typeof enabled !== 'boolean' || ![1, 2, 3].includes(priority)) return null;
    options[name] = { enabled, priority };
  }
  return {
    status,
    total_episodes,
    next_episode_at,
    series,
    sync_enabled,
    provider_options: options,
  };
}

export function parseSources(id, urls) {
  const changes = {};
  for (const name of names) {
    if (typeof urls?.[name] !== 'string') return { error: name };
    const value = urls[name].trim();
    if (value && !source({ source_urls: { [name]: value } }, name)) return { error: name };
    changes[name] = value || null;
  }
  if (id === null && !Object.values(changes).some(Boolean)) return { error: 'URL' };

  return { changes };
}
