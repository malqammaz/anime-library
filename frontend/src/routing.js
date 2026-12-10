export { parseLibraryRoute } from '../../library-data.js';

export const animeHref = (show, index) =>
  show.catalogId ? '/anime-id/' + show.catalogId : '/anime/' + index;
export const episodeHref = (show, index, item, position) =>
  animeHref(show, index) +
  '/episode/' +
  (show.catalogId ? encodeURIComponent(item.number) : position);
