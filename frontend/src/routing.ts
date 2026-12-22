import type { Anime, Episode } from './types/library.ts';
export { parseLibraryRoute } from '../../library-data.js';
export const animeHref = (show: Anime, index: number): string =>
  show.catalogId ? '/anime-id/' + show.catalogId : '/anime/' + index;
export const episodeHref = (show: Anime, index: number, item: Episode, position: number): string =>
  item.origin
    ? '/anime-id/' + item.origin.catalogId + '/episode/' + encodeURIComponent(item.origin.number)
    : animeHref(show, index) + '/episode/' + (show.catalogId ? encodeURIComponent(item.number) : position);
