<script setup>
import {computed, onMounted} from 'vue';
import {useLatestEpisodes} from '../composables/useLatestEpisodes.js';
import SearchToolbar from '../components/SearchToolbar.vue';
import {useCollectionFilter} from '../composables/useCollectionFilter.js';
import EpisodeShelf from '../components/EpisodeShelf.vue';
import {animeHref} from '../routing.js';
import {episodeKey} from '../../../watch-history.js';

const props = defineProps({anime: Array, watched: Set});
const {query, order, filter} = useCollectionFilter();
const catalog = computed(() => props.anime.map((show, index) => ({
  show, index, count: show.episodes.filter(item => props.watched.has(episodeKey(show, item))).length,
})));
const continueWatching = computed(() => catalog.value.flatMap(({show, index, count}) => {
  if (!count || count === show.episodes.length) return [];
  const position = show.episodes.findIndex(item => !props.watched.has(episodeKey(show, item)));
  return [{show, index, position, item: show.episodes[position]}];
}).slice(0, 6));
const {episodes: recent, loadMore} = useLatestEpisodes(6);
onMounted(loadMore);
const latest = computed(() => recent.value.map(item => ({
  show: {
    catalogId: item.anime_id,
    title: item.animes?.title || 'أنمي',
    image: /^https?:\/\//i.test(item.animes?.image_url ?? '') ? item.animes.image_url : null,
  },
  item: {number: item.number, title: 'الحلقة ' + item.number},
})));

const posters = computed(() => filter(catalog.value.map(entry => ({
  ...entry, name: entry.show.title, search: entry.show.title,
}))));
</script>

<template>
  <SearchToolbar v-model:query="query" v-model:order="order" placeholder="ابحث عن أنمي…" />
  <template v-if="!query.trim()">
    <EpisodeShelf label="متابعة المشاهدة" :entries="continueWatching" />
    <EpisodeShelf label="أحدث الحلقات" :entries="latest" />
  </template>
  <section class="stream-section">
    <h2>جميع الأنميات</h2>

<div class="stream-posters">
    <RouterLink v-for="{show,index,count} in posters" :key="animeHref(show,index)" :to="animeHref(show,index)" class="stream-poster" data-tv>
      <div class="stream-art"><img v-if="show.image" :src="show.image" alt="" loading="lazy" referrerpolicy="no-referrer" @error="$event.target.hidden = true"></div>
      <strong dir="auto">{{ show.title }}</strong>
      <span>{{ count }} من {{ show.episodes.length }} حلقة</span>
    </RouterLink>
  </div>

    <p v-if="!posters.length" role="status">{{ query.trim() ? 'لا توجد نتائج مطابقة.' : 'لا توجد عناصر لعرضها.' }}</p>
  </section>
</template>

<style scoped>
.stream-posters { grid-template-columns: repeat(auto-fill, minmax(min(100%, 10rem), 1fr)); }
.stream-art { aspect-ratio: 2 / 3; overflow: hidden; border-radius: .8rem .8rem 0 0; background: var(--raised); }
.stream-art img { width: 100%; height: 100%; object-fit: cover; }
.stream-poster > strong, .stream-poster > span { display: block; padding: .4rem .65rem; }
.stream-poster > span { padding-top: 0; }
.stream-posters { display: grid; gap: .9rem; }
.stream-poster { color: var(--text); background: var(--surface); text-decoration: none; border-radius: .8rem; }
.stream-poster { border: 1px solid var(--line); }
.stream-poster:hover, .stream-poster:focus-visible { background: var(--raised); }
.stream-poster strong { overflow-wrap: anywhere; }
.stream-poster > span { color: var(--muted); font-size: .85rem; }
@media (max-width: 38rem) { .stream-posters { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: .65rem; } }
</style>
