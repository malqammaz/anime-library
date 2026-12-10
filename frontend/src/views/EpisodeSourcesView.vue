<script setup>
import {computed} from 'vue';
import SearchToolbar from '../components/SearchToolbar.vue';
import {useCollectionFilter} from '../composables/useCollectionFilter.js';
import {assetOf} from '../composables/useEpisodePlayer.js';

const props = defineProps({episode: Object});
const emit = defineEmits(['play']);
const {query, order, filter} = useCollectionFilter();
const sources = computed(() => filter(props.episode.links.map(link => ({
  ...link, name: assetOf(link) ? 'شاهد الآن' : link.label,
  search: [link.label, link.quality, new URL(link.url).hostname].join(' '),
}))));
</script>

<template>
  <section class="stream-section">
    <h2>مصادر المشاهدة</h2>
    <SearchToolbar v-model:query="query" v-model:order="order" placeholder="ابحث عن مصدر…" />

<div class="stream-links">
    <a v-for="link in sources" :key="link.url" :href="link.url" :aria-haspopup="assetOf(link) ? 'dialog' : undefined" class="stream-entry" @click="emit('play', $event, link)" data-tv>
      <strong dir="auto">{{ link.name }}</strong><span>{{ link.quality }}</span>
    </a>
  </div>

    <p v-if="!sources.length" role="status">{{ query.trim() ? 'لا توجد نتائج مطابقة.' : 'لا توجد عناصر لعرضها.' }}</p>
  </section>
</template>

<style scoped>
.stream-entry[aria-haspopup="dialog"] { color: var(--background); background: var(--accent); }
</style>
