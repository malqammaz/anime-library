export type EpisodeNumber = number | string;
export type EpisodeSegment = { kind: 'intro' | 'outro'; start: number; end: number };
export interface VideoLink {
  url: string;
  label: string;
  quality: string;
  type: string;
}
export interface Episode {
  number: EpisodeNumber;
  title: string;
  links: VideoLink[];
  addedOrder?: number;
  thumbnail?: string;
  segments?: EpisodeSegment[];
  timelineThumbnails?: { start: number; end: number; url: string }[];
}
export interface Anime {
  catalogId?: string;
  title: string;
  image: string | null;
  animeUrl: string | null;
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
