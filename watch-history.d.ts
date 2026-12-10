import type { Anime, Episode, WatchIdentity } from './frontend/src/types/library.ts';
type Show = Pick<Anime, 'catalogId' | 'title'>;
type Item = Pick<Episode, 'number'>;
export function episodeKey(anime: Show, episode: Item): string;
export function stableEpisodeKey(anime: Show, episode: Item): string;
export function watchIdentity(anime: Show, episode: Item): WatchIdentity;
export function isEpisodeWatched(watched: ReadonlySet<string>, anime: Show, episode: Item): boolean;
