<script setup>
import {computed} from 'vue';
import SearchToolbar from '../components/SearchToolbar.vue';
import {useCollectionFilter} from '../composables/useCollectionFilter.js';
import {episodeHref} from '../routing.js';
import {episodeKey} from '../../../watch-history.js';

const props = defineProps({anime: Object, animeIndex: Number, busy: Boolean, watchReady: Boolean, watched: Set});
const emit = defineEmits(['set-watched']);
const {query, order, filter} = useCollectionFilter();
const isWatched = (show, item) => props.watched.has(episodeKey(show, item));
const watchedCount = computed(() => props.anime.episodes.filter(item => isWatched(props.anime, item)).length);
const nextPosition = computed(() => props.anime.episodes.findIndex(item => !isWatched(props.anime, item)));
const episodes = computed(() => filter(props.anime.episodes.map((item, position) => ({
  item, position, name: item.title, search: item.title + ' ' + item.number,
}))));
</script>

<template>
  <section class="series-header">
    <img v-if="anime.image" :src="anime.image" alt="" referrerpolicy="no-referrer" @error="$event.target.hidden = true">
    <div>
      <slot name="title" />
      <p>{{ watchedCount }} من {{ anime.episodes.length }} حلقة شوهدت</p>
      <RouterLink v-if="nextPosition >= 0" :to="episodeHref(anime, animeIndex, anime.episodes[nextPosition], nextPosition)"
        class="series-resume" data-tv>{{ watchedCount ? 'متابعة المشاهدة' : 'ابدأ المشاهدة' }}</RouterLink>
    </div>
  </section>
  <section class="stream-section">
    <h2>الحلقات</h2>
    <SearchToolbar v-model:query="query" v-model:order="order" placeholder="ابحث عن حلقة…" />

<div class="stream-links">
    <div v-for="{item,position} in episodes" :key="position" class="stream-episode">
      <RouterLink :to="episodeHref(anime,animeIndex,item,position)" class="stream-entry" data-tv>{{ item.title }}</RouterLink>
      <button type="button" :disabled="busy || !watchReady" :aria-pressed="isWatched(anime,item)" @click="emit('set-watched', episodeKey(anime,item), !isWatched(anime,item))" data-tv>{{ isWatched(anime,item) ? '✓ تمت المشاهدة' : 'وضع علامة كمُشاهد' }}</button>
    </div>
  </div>

    <p v-if="!episodes.length" role="status">{{ query.trim() ? 'لا توجد نتائج مطابقة.' : 'لا توجد عناصر لعرضها.' }}</p>
  </section>
</template>

<style scoped>
.series-header { display: flex; align-items: center; gap: clamp(1rem, 4vw, 2rem); padding: clamp(1rem, 4vw, 2rem); border: 1px solid var(--line); border-radius: 1rem; background: linear-gradient(120deg, var(--surface), var(--raised)); }
.series-header img { width: clamp(64px, 16vw, 125px); aspect-ratio: 2 / 3; object-fit: cover; border-radius: .5rem; }
.series-header div { min-width: 0; }
.series-resume { display: inline-flex; align-items: center; min-height: 44px; padding: .45rem .85rem; border-radius: .55rem; background: var(--accent); color: var(--background); font-weight: 700; text-decoration: none; }


.stream-episode {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: .5rem .75rem;
  padding: .65rem .85rem;
}
.stream-episode .stream-entry {
  flex: 1 1 8rem;
  min-width: 0;
  min-height: 44px;
  padding: .25rem 0;
  overflow-wrap: anywhere;
}
.stream-episode button { min-height: 44px; }
@media (max-width: 30rem) {
  .stream-episode { padding: .55rem .7rem; }
}
</style>
