<script setup>
import {computed} from 'vue';
import SearchToolbar from '../components/SearchToolbar.vue';
import {useCollectionFilter} from '../composables/useCollectionFilter.js';
import {assetOf} from '../composables/useEpisodePlayer.js';

const props = defineProps({episode: Object});
const emit = defineEmits(['play']);
const {query, order, filter} = useCollectionFilter();
const primary = computed(() => props.episode.links.find(assetOf));
const sources = computed(() => filter(props.episode.links.filter(link => link !== primary.value).map(link => {
  const label = link.label.trim();
  const quality = link.quality.trim();
  const suffix = ' ' + quality;
  const name = quality && label.toLowerCase().endsWith(suffix.toLowerCase())
    ? label.slice(0, -suffix.length) : label;
  return {...link, name, quality, search: [label, quality, new URL(link.url).hostname].join(' ')};
})));
</script>

<template>
  <section class="stream-section">
    <a v-if="primary" :href="primary.url" aria-haspopup="dialog" class="primary-play"
      @click="emit('play', $event, primary)" data-tv><span aria-hidden="true">▶</span> شاهد الآن</a>
    <h2>{{ primary ? 'مصادر بديلة' : 'مصادر المشاهدة' }}</h2>
    <SearchToolbar v-if="sources.length || query.trim()" v-model:query="query" v-model:order="order" placeholder="ابحث عن مصدر…" />
    <div class="stream-links">
      <a v-for="link in sources" :key="link.url" :href="link.url" class="source-card"
        :aria-haspopup="assetOf(link) ? 'dialog' : undefined" @click="emit('play', $event, link)" data-tv>
        <span class="source-provider"><strong dir="auto">{{ link.name }}</strong><span v-if="link.quality" class="source-quality" dir="ltr">{{ link.quality }}</span></span>
        <span class="source-action">{{ link.type === 'host-link' ? 'صفحة الاستضافة' : 'فتح المشاهدة' }}</span>
      </a>
    </div>
    <p v-if="!sources.length" role="status">{{ query.trim() ? 'لا توجد نتائج مطابقة.' : primary ? 'لا توجد مصادر بديلة.' : 'لا توجد مصادر لهذه الحلقة.' }}</p>
  </section>
</template>

<style scoped>
.primary-play { display: inline-flex; align-items: center; gap: .6rem; min-height: 48px; padding: .6rem 1.2rem; margin-bottom: 1.5rem; border-radius: .65rem; background: var(--accent); color: var(--background); font-weight: 800; text-decoration: none; }
.source-card { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: .65rem; min-height: 56px; padding: .65rem .85rem; border: 1px solid var(--line); border-radius: .65rem; background: var(--surface); color: var(--text); text-decoration: none; }
.source-card:hover, .source-card:focus-visible { background: var(--raised); }
.source-provider { display: inline-flex; align-items: center; flex-wrap: wrap; gap: .55rem; min-width: 0; overflow-wrap: anywhere; }
.source-quality { padding: .1rem .4rem; border-radius: .35rem; background: var(--raised); color: var(--muted); font-size: .8rem; }
.source-action { color: var(--accent); font-size: .85rem; }
</style>
