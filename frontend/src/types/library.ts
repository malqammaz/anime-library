export type EpisodeNumber = number | string;
export type EpisodeSegment = { kind: 'intro' | 'outro'; start: number; end: number };
export interface VideoLink {
  url: string;
  label: string;
  quality: string;
  type: string;
}
export interface Episode {
  origin?: { catalogId: string; title: string; number: EpisodeNumber };
  number: EpisodeNumber;
  title: string;
  links: VideoLink[];
  addedOrder?: number;
  thumbnail?: string;
  segments?: EpisodeSegment[];
  timelineThumbnails?: { start: number; end: number; url: string }[];
}
export interface Anime {
  sync_issues?: {code: string; episode: number | null}[];
  seasonIds?: string[];
  catalogId?: string;
  title: string;
  image: string | null;
  series?: string;
  next_episode_at?: string | null;
  source_urls: Record<string, string | null>;
  episodes: Episode[];
}
export interface PlaybackRecord {
  position_seconds: number;
  duration_seconds: number | null;
  updated_at: string;
}
export interface WatchIdentity {
  key: string;
  legacy: string;
}

export interface Library { anime: Anime[] }
export interface LibraryRoute { ai?: number; ei?: number; missingEpisode?: boolean }
export type ProgressRecords = Record<string, PlaybackRecord>;
export interface DisplayProgress { seconds: number; duration: number | null; updated: number }
export interface EpisodeEntry { show: Anime; index: number; item: Episode; position: number; watched: boolean; progress: DisplayProgress | null }
export interface CatalogRow { show: Anime; index: number; entries: EpisodeEntry[]; count: number; resume: EpisodeEntry | undefined; state: 'completed' | 'watching' | 'unwatched'; name: string; search: string }
export interface WatchChange extends WatchIdentity { watched: boolean }
