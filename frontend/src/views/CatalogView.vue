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
      <span class="poster-details">
        <strong dir="auto">{{ show.title }}</strong>
        <span class="poster-count">{{ count }} من {{ show.episodes.length }} حلقة</span>
        <progress v-if="count > 0" :value="count" :max="show.episodes.length" aria-label="تقدّم المشاهدة"></progress>
      </span>
    </RouterLink>
  </div>

    <p v-if="!posters.length" role="status">{{ query.trim() ? 'لا توجد نتائج مطابقة.' : 'لا توجد عناصر لعرضها.' }}</p>
  </section>
</template>

<style scoped>
.stream-posters { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 13rem), 1fr)); gap: clamp(.65rem, 1.6vw, 1.25rem); }
.stream-poster { display: flex; flex-direction: column; min-width: 0; color: var(--text); background: var(--surface); text-decoration: none; border: 1px solid var(--line); border-radius: .8rem; }
.stream-poster:hover, .stream-poster:focus-visible { background: var(--raised); border-color: var(--accent); }
.stream-art { position: relative; aspect-ratio: 2 / 3; overflow: hidden; border-radius: .75rem .75rem 0 0; background: linear-gradient(145deg, var(--raised), var(--background)); }
.stream-art img { display: block; width: 100%; height: 100%; object-fit: cover; }
.poster-details { display: flex; flex: 1; flex-direction: column; gap: .4rem; padding: .65rem .75rem .8rem; }
.poster-details strong { overflow-wrap: anywhere; line-height: 1.4; }
.poster-count { margin-block-start: auto; padding-block-start: .25rem; color: var(--muted); font-size: .85rem; }
progress { width: 100%; height: .35rem; accent-color: var(--accent); }
@media (max-width: 38rem) { .stream-posters { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
</style>
