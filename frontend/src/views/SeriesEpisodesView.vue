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
const episodes = computed(() => filter(props.anime.episodes.map((item, position) => ({
  item, position, name: item.title, search: item.title + ' ' + item.number,
}))));
</script>

<template>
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
.stream-episode { display: flex; align-items: center; gap: .5rem; padding-inline-end: .5rem; }
.stream-episode .stream-entry { flex: 1; }
</style>
