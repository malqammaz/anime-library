<script setup>
import {onMounted, ref} from 'vue';

const pageSize = 5;
const endpoint = new URL('/rest/v1/episodes', 'https://kkeccyhbpwevqfxpvuek.supabase.co');
const episodes = ref([]);
const loading = ref(false);
const hasMore = ref(false);
const error = ref(false);
const checked = ref('');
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
