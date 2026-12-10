<script setup>
import { computed } from 'vue';
import SearchToolbar from '../components/SearchToolbar.vue';
import UiIcon from '../components/UiIcon.vue';
import { useCollectionFilter } from '../composables/useCollectionFilter.js';
const props = defineProps({ episode: Object, hasPlayer: Boolean });
defineEmits(['focus-player']);
const { query, order, filter } = useCollectionFilter();
const internal =
  /^https:\/\/github\.com\/malqammaz\/anime-library\/releases\/download\/episode-videos\/episode-[a-f0-9]{64}\.(?:mp4|mkv|webm|mov|m4v|avi)$/;
const internalLink = computed(
  () => props.hasPlayer && props.episode.links.find((link) => internal.test(link.url)),
);
const sources = computed(() =>
  filter(
    props.episode.links
      .filter((link) => !props.hasPlayer || !internal.test(link.url))
      .map((link) => {
        const label = link.label.trim(),
          quality = link.quality.trim(),
          suffix = ' ' + quality;
        const name =
          quality && label.toLowerCase().endsWith(suffix.toLowerCase())
            ? label.slice(0, -suffix.length)
            : label;
        return {
          ...link,
          name,
          quality,
          search: [label, quality, new URL(link.url).hostname].join(' '),
        };
      }),
  ),
);
</script>
<template>
  <section class="stream-section">
    <div class="section-head">
      <h2>مصادر المشاهدة</h2>
      <span>{{ episode.links.length }} مصدر</span>
    </div>
    <button
      v-if="internalLink"
      class="source-card internal"
      type="button"
      @click="$emit('focus-player')"
      data-tv
    >
      <span class="source-provider"
        ><span class="provider-icon"><UiIcon name="monitor" /></span
        ><span class="source-info"
          ><strong>المشغّل الداخلي</strong><small>مشاهدة داخل المكتبة</small></span
        ><span v-if="internalLink.quality" class="source-quality" dir="ltr">{{
          internalLink.quality
        }}</span></span
      >
      <span class="ui-button primary"><UiIcon name="play" />تشغيل</span>
    </button>
    <SearchToolbar
      v-if="sources.length || query.trim()"
      v-model:query="query"
      v-model:order="order"
      placeholder="ابحث عن مصدر…"
    />
    <div class="stream-links">
      <a v-for="link in sources" :key="link.url" :href="link.url" class="source-card" data-tv>
        <span class="source-provider"
          ><span class="provider-icon"><UiIcon name="server" /></span
          ><span class="source-info"
            ><strong dir="auto">{{ link.name }}</strong
            ><small>مصدر خارجي</small></span
          ><span v-if="link.quality" class="source-quality" dir="ltr">{{
            link.quality
          }}</span></span
        >
        <span class="source-action"
          >{{ link.type === 'host-link' ? 'صفحة الاستضافة' : 'فتح المشاهدة'
          }}<UiIcon name="external"
        /></span>
      </a>
    </div>
    <p v-if="!sources.length && (!internalLink || query.trim())" class="empty-state" role="status">
      {{ query.trim() ? 'لا توجد نتائج مطابقة.' : 'لا توجد مصادر لهذه الحلقة.' }}
    </p>
  </section>
</template>
<style scoped>
.source-card {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 0.7rem;
  min-height: 66px;
  width: 100%;
  padding: 0.75rem 1rem;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: var(--surface);
  color: var(--text);
  text-decoration: none;
  text-align: start;
  transition:
    background var(--transition),
    border-color var(--transition);
}
.source-card:hover,
.source-card:focus-visible {
  background: var(--raised);
  border-color: var(--accent);
}
.source-card.internal {
  border-color: var(--accent);
  margin-bottom: 1rem;
}
.source-provider {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.65rem;
  min-width: 0;
  overflow-wrap: anywhere;
}
.provider-icon {
  display: grid;
  place-items: center;
  background: var(--raised);
  border-radius: var(--button-radius);
  width: 44px;
  height: 44px;
  color: var(--muted);
  font-size: 1.4rem;
}
.internal .provider-icon {
  color: var(--accent);
}
.source-info {
  display: grid;
  gap: 0.2rem;
}
.source-info small {
  color: var(--muted);
  font-size: 0.8rem;
}
.source-quality {
  padding: 0.25rem 0.5rem;
  background: var(--raised);
  border-radius: 6px;
  color: var(--text);
  font-size: 0.8rem;
}
.source-action {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  color: var(--muted);
  font-size: 0.85rem;
}
</style>
