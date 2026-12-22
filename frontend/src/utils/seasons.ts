import type { Anime, Episode, Library } from '../types/library.ts';

export type SeasonLinks = Record<string, { parent: string; number: number }>;

// Project the raw catalog for display only. Never cache or sync the renumbered episodes.
export function combineSeasons(library: Library, links: SeasonLinks = {}): Library {
  const roots = new Set(library.anime.map(show => show.catalogId));
  const groups = new Map<string, Anime[]>();
  const visible = library.anime.filter(show => {
    const link = show.catalogId && links[show.catalogId];
    if (!link || !roots.has(link.parent) || links[link.parent]) return true;
    const children = groups.get(link.parent) ?? [];
    children.push(show);
    groups.set(link.parent, children);
    return false;
  });
  if (!groups.size) return library;
  return { anime: visible.map(show => {
    const children = show.catalogId && groups.get(show.catalogId);
    if (!children) return show;
    const order = (item: Anime) => links[item.catalogId!]?.number ?? 1;
    const seasons = [show, ...children.sort((a, b) => order(a) - order(b))];
    const episodes: Episode[] = [];
    for (const season of seasons) {
      const sorted = [...season.episodes].sort((a, b) => Number(a.number) - Number(b.number));
      for (const item of sorted) {
        const number = episodes.length + 1;
        const label = 'الحلقة ' + number;
        const custom = item.title && !/^(الحلقة|episode)\s*[\d.]+$/i.test(item.title.trim());
        episodes.push({
          ...item, number,
          title: custom ? label + ' · ' + item.title : label,
          origin: { catalogId: season.catalogId!, title: season.title, number: item.number },
        });
      }
    }
    return {
      ...show, episodes,
      seasonIds: seasons.map(item => item.catalogId!),
      next_episode_at: seasons[seasons.length - 1].next_episode_at,
    };
  }) };
}
