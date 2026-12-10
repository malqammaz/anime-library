import {ref} from 'vue';

const endpoint = new URL('/rest/v1/episodes', 'https://kkeccyhbpwevqfxpvuek.supabase.co');
export function useLatestEpisodes(pageSize = 5) {
  const episodes = ref([]);
  const loading = ref(false);
  const hasMore = ref(false);
  const error = ref(false);
  let cursor;

  function quoted(value) {
    return '"' + String(value).replaceAll('\\', '\\\\').replaceAll('"', '\\"') + '"';
  }

  async function loadMore() {
    if (loading.value) return;
    loading.value = true;
    error.value = false;
    try {
      const query = new URL(endpoint);
      query.search = new URLSearchParams({
        select: 'anime_id,number,added_at,position,animes(title,image_url)',
        added_at: 'not.is.null',
        order: 'added_at.desc,anime_id.desc,position.desc,number.desc',
        limit: String(pageSize + 1),
      });
      if (cursor) {
        const time = quoted(cursor.added_at);
        const anime = Number(cursor.anime_id);
        const position = Number(cursor.position);
        const sameAnime = `added_at.eq.${time},anime_id.eq.${anime}`;
        query.searchParams.set('or', [
          `(added_at.lt.${time}`,
          `and(added_at.eq.${time},anime_id.lt.${anime})`,
          `and(${sameAnime},position.lt.${position})`,
          `and(${sameAnime},position.eq.${position},number.lt.${quoted(cursor.number)}))`,
        ].join(','));
      }
      const response = await fetch(query, {
        headers: {apikey: 'sb_publishable_zn3FKbm7i5U3qX4m399n2g_3W7Wc1xu'},
        signal: AbortSignal.timeout(15000),
      });
      if (!response.ok) throw new Error('Could not load episodes');
      const rows = await response.json();
      const page = rows.slice(0, pageSize);
      episodes.value.push(...page);
      cursor = page.at(-1) ?? cursor;
      hasMore.value = rows.length > pageSize;
    } catch {
      error.value = true;
    } finally {
      loading.value = false;
    }
  }
  return {episodes, loading, hasMore, error, loadMore};
}
