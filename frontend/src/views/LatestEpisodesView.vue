<script setup>
import {onMounted, ref} from 'vue';

import {useLatestEpisodes} from '../composables/useLatestEpisodes.js';

const {episodes, loading, hasMore, error, loadMore} = useLatestEpisodes();
const checked = ref('');

async function showLastCheck() {
  const url = 'https://api.github.com/repos/malqammaz/anime-library/actions/workflows/sync-library.yml/runs?branch=main&status=success&per_page=1';
  try {
    const response = await fetch(url, {signal: AbortSignal.timeout(8000)});
    if (!response.ok) return;
    const [run] = (await response.json()).workflow_runs;
    if (!run?.updated_at) return;
    checked.value = new Intl.DateTimeFormat('ar', {
      dateStyle: 'medium', timeStyle: 'short',
    }).format(new Date(run.updated_at));
  } catch {
    // Episodes remain available when GitHub is unreachable or rate-limited.
  }
}


onMounted(() => {
  void loadMore();
  void showLastCheck();
});
</script>

<template>
  <section class="stream-section">
    <p v-if="checked">آخر مزامنة ناجحة: {{ checked }}</p>
    <p v-if="loading" role="status">جارٍ تحميل الحلقات…</p>
    <p v-else-if="error" role="status">تعذّر تحميل الحلقات.</p>
    <p v-else-if="!episodes.length" role="status">لا توجد حلقات مسجّل لها تاريخ إضافة بعد.</p>
    <ul class="latest-episode-items">
      <li v-for="episode in episodes" :key="episode.anime_id + ':' + episode.number">
        <RouterLink :to="'/anime-id/' + episode.anime_id + '/episode/' + encodeURIComponent(episode.number)" data-tv>
          <div class="latest-episode-artwork" aria-hidden="true">
            ▤
            <img v-if="/^https?:\/\//i.test(episode.animes?.image_url ?? '')" :src="episode.animes.image_url"
              alt="" loading="lazy" referrerpolicy="no-referrer" @error="$event.target.hidden = true">
          </div>
          <div class="latest-details">
            <strong dir="auto">{{ episode.animes?.title || 'أنمي' }}</strong>
            <span class="meta">الحلقة {{ episode.number }}</span>
          </div>
        </RouterLink>
      </li>
    </ul>
    <button v-if="hasMore || error" type="button" :disabled="loading" @click="loadMore" data-tv>
      {{ error ? 'إعادة المحاولة' : 'عرض المزيد' }}
    </button>
  </section>
</template>
