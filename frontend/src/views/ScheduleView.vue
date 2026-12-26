<script setup>
import EpisodeAlerts from '../components/EpisodeAlerts.vue';
import { computed, ref, onMounted, onUnmounted } from 'vue';
import { animeHref } from '../routing.js';
import { charts, seasonRow } from '../utils/schedule.js';
import UiIcon from '../components/UiIcon.vue';
const props = defineProps({ seasons: { type: Array, required: true } });
const emit = defineEmits(['refresh']);
const now = ref(Date.now()),
  media = ref([]),
  updated = ref(0),
  loading = ref(false),
  error = ref(false);
const filter = ref('all'),
  search = ref('');
const stamp = new Intl.DateTimeFormat('ar-JO-u-nu-latn', {
  timeZone: 'Asia/Amman',
  weekday: 'long',
  day: 'numeric',
  month: 'short',
  hour: 'numeric',
  minute: '2-digit',
});
const clock = new Intl.DateTimeFormat('ar-JO-u-nu-latn', {
  timeZone: 'Asia/Amman',
  hour: 'numeric',
  minute: '2-digit',
});
const cacheKey = 'anime-public-charts-v1';
let controller, timer;
async function refresh(manual = false) {
  if (loading.value) return;
  loading.value = true;
  if (manual) emit('refresh');
  controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    const list = await charts(controller.signal);
    media.value = list;
    updated.value = Date.now();
    error.value = false;
    try {
      localStorage.setItem(cacheKey, JSON.stringify({ at: updated.value, list }));
    } catch {
      /* optional */
    }
  } catch {
    error.value = true;
  } finally {
    clearTimeout(timeout);
    loading.value = false;
  }
}
onMounted(() => {
  try {
    const cached = JSON.parse(localStorage.getItem(cacheKey));
    if (cached?.at > Date.now() - 86400000 && Array.isArray(cached.list)) {
      media.value = cached.list;
      updated.value = cached.at;
    }
  } catch {
    /* ignore invalid cache */
  }
  if (Date.now() - updated.value > 900000) refresh();
  timer = setInterval(() => {
    now.value = Date.now();
    if (!document.hidden && Date.now() - updated.value > 900000 && !error.value) refresh();
  }, 30000);
});
onUnmounted(() => {
  clearInterval(timer);
  controller?.abort();
});
const rows = computed(() =>
  props.seasons
    .map((s, index) => ({ ...seasonRow(s, media.value, now.value), href: animeHref(s, index) }))
    .sort(
      (a, b) =>
        (a.upcoming || Infinity) - (b.upcoming || Infinity) ||
        b.gaps.length - a.gaps.length ||
        a.show.title.localeCompare(b.show.title),
    ),
);
const groups = computed(() => ({
  all: rows.value,
  soon: rows.value.filter((r) => r.upcoming),
  missing: rows.value.filter((r) => r.gaps.length),
  done: rows.value.filter((r) => r.done && r.total > 0 && !r.gaps.length && r.available === r.total),
}));
const labels = { all: 'الكل', soon: 'قريبًا', missing: 'حلقات ناقصة', done: 'انتهى عرضه' };
const visible = computed(() =>
  groups.value[filter.value].filter((r) =>
    r.show.title.toLowerCase().includes(search.value.trim().toLowerCase()),
  ),
);
const first = computed(() => visible.value.find(r => r.upcoming));
const remaining = computed(() => {
  const mins = Math.ceil((first.value?.upcoming - now.value) / 60000);
  return [Math.floor(mins / 1440), Math.floor(mins / 60) % 24, mins % 60].map((n) =>
    String(n).padStart(2, '0'),
  );
});
</script>
<template>
  <section class="schedule">
    <header class="top">
      <div>
        <h1>مواعيد الحلقات</h1>
        <small
          >بتوقيت عمّان · <bdi>AniList</bdi>
          <span v-if="updated" class="updated">آخر تحديث {{ clock.format(updated) }}</span></small
        >
      </div>
      <button type="button" :disabled="loading" data-tv @click="refresh(true)">
        <span aria-hidden="true">↻</span> {{ loading ? 'جارٍ التحديث' : 'تحديث' }}
      </button>
    </header>
    <EpisodeAlerts />
    <p v-if="error" role="status" class="notice">
      تعذّر تحديث جدول العرض.
      {{ updated ? 'تظهر آخر بيانات محفوظة.' : 'نعرض بيانات المكتبة والمواسم المعروفة فقط.' }}
    </p>
    <RouterLink v-if="first" :to="first.href" class="feature" data-tv>
      <img
        :key="first.show.image"
        @error="$event.target.hidden = true"
        v-if="first.show.image"
        :src="first.show.image"
        alt=""
      />
      <div class="lead">
        <strong
          >العرض القادم
          <template v-if="first.number"> · الحلقة {{ first.number }}</template></strong
        >
        <h2 dir="auto">{{ first.show.title }}</h2>
        <time :datetime="new Date(first.upcoming).toISOString()">{{
          stamp.format(first.upcoming)
        }}</time>
      </div>
      <div class="countdown" dir="ltr">
        <div v-for="(v, i) in remaining" :key="i">
          <b>{{ v }}</b
          ><small>{{ ['يوم', 'ساعة', 'دقيقة'][i] }}</small>
        </div>
      </div>
    </RouterLink>
    <div class="tools">
      <div class="filters">
        <button
          v-for="(label, id) in labels"
          :key="id"
          type="button"
          data-tv
          :aria-pressed="filter === id"
          @click="filter = id"
        >
          {{ label }} <b>{{ groups[id].length }}</b>
        </button>
      </div>
      <label
        ><UiIcon name="search" /><input
          type="search"
          v-model="search"
          data-tv
          aria-label="بحث باسم الأنمي"
          placeholder="بحث باسم الأنمي"
          dir="auto"
      /></label>
    </div>
    <p v-if="filter === 'done'" class="hint">المواسم التي انتهى عرضها وتتوفر كل حلقاتها في المكتبة.</p>
    <p v-else class="hint">
      المتوقع حسب موعد العرض، وقد تتأخر الترجمة. نحسب المتاح من روابط المكتبة بترقيم كل موسم على
      حدة.
    </p>
    <div class="grid">
      <article v-for="r in visible" :key="r.show.catalogId || r.href">
        <RouterLink :to="r.href" class="poster" data-tv :aria-label="r.show.title"
          ><UiIcon name="image" /><img
            @error="$event.target.hidden = true"
            v-if="r.show.image"
            :src="r.show.image"
            loading="lazy"
            alt=""
        /></RouterLink>
        <div class="info">
          <div class="status">
            <span :class="{ finished: r.done }">{{
              r.done
                ? 'انتهى العرض'
                : r.upcoming
                  ? r.expected === 0
                    ? 'لم يبدأ'
                    : 'يعرض حاليًا'
                  : 'الموعد غير محدد'
            }}</span>
            <a
              v-if="r.anilist"
              :href="'https://anilist.co/anime/' + r.anilist"
              target="_blank"
              rel="noreferrer"
              data-tv
              >AniList ↗</a
            >
          </div>
          <h3 dir="auto">
            <RouterLink :to="r.href" data-tv>{{ r.show.title }}</RouterLink>
          </h3>
          <div class="numbers">
            <span
              >المتاح <b>{{ r.available }}</b></span
            ><span
              >المتوقع <b>{{ r.expected ?? '—' }}</b></span
            ><span
              >الإجمالي <b>{{ r.total ?? '—' }}</b></span
            >
          </div>
          <div v-if="r.total" class="track">
            <i :style="{ width: Math.min(100, (r.available / r.total) * 100) + '%' }"></i>
          </div>
          <p v-if="r.upcoming" class="date">
            <UiIcon name="calendar" /><span
              ><template v-if="r.number">الحلقة {{ r.number }} · </template
              >{{ stamp.format(r.upcoming) }}</span
            >
          </p>
          <p v-if="r.gaps.length" class="missing">
            الناقص ({{ r.gaps.length }}) · <bdi>{{ r.gaps.join('، ') }}</bdi>
          </p>
          <p v-else-if="r.expected != null" class="ok">
            <UiIcon name="check" />{{ r.done ? 'الموسم مكتمل في المكتبة' : 'لا توجد حلقات ناقصة' }}
          </p>
          <p v-else class="hint">لا تتوفر بيانات كافية لتأكيد الاكتمال</p>
          <details v-if="r.messages.length" class="sync-warning" :open="r.gaps.length > 0">
            <summary data-tv>تنبيهات آخر مزامنة</summary>
            <p v-for="message in r.messages" :key="message">{{ message }}</p>
          </details>
        </div>
      </article>
    </div>
    <div v-if="!visible.length" class="empty-state" role="status">
      {{
        loading
          ? 'جارٍ تحميل المواعيد…'
          : search
            ? 'لا توجد نتائج لهذا البحث'
            : filter === 'missing'
              ? 'لا توجد فجوات معروفة'
              : filter === 'soon'
                ? 'لا توجد مواعيد مؤكدة حاليًا'
                : 'لا توجد مواسم هنا'
      }}
    </div>
  </section>
</template>
<style scoped>
.schedule {
  max-width: 1250px;
  margin: auto;
  padding-bottom: 3rem;
}
.top,
.tools,
.filters,
.status,
.numbers,
.date,
.ok,
label,
button,
.feature,
.countdown {
  display: flex;
  align-items: center;
  gap: 0.55rem;
}
.top,
.tools,
.status {
  justify-content: space-between;
}
h1,
h2,
h3,
p {
  margin: 0;
}
h1 {
  font-size: clamp(1.55rem, 4vw, 2.2rem);
  line-height: 1.4;
}
small,
.hint,
.numbers,
.status a {
  color: var(--muted);
}
.updated::before {
  content: ' · ';
}
@media (max-width: 480px) {
  .updated {
    display: block;
  }
  .updated::before {
    content: none;
  }
}
.top {
  margin: 1.4rem 0;
}
button,
label {
  background: var(--surface);
  color: var(--text);
  border: 1px solid var(--line);
  border-radius: 10px;
  min-height: 44px;
  padding: 0.55rem 0.9rem;
}
button {
  cursor: pointer;
  font-size: 0.91rem;
  font-weight: 600;
}
button span {
  font-size: 1.35rem;
}
button:hover,
label:focus-within,
article:hover,
.feature:hover {
  border-color: var(--accent);
}
button[aria-pressed='true'] {
  background: var(--button-red);
  color: white;
  border-color: transparent;
}
button b {
  font-size: 0.79rem;
  opacity: 0.88;
}
input {
  width: 100%;
  min-width: 0;
  background: none;
  color: inherit;
  border: 0;
  outline: none;
}
label {
  width: 18rem;
  color: var(--muted);
}
.feature {
  position: relative;
  isolation: isolate;
  overflow: hidden;
  padding: 1.4rem 2rem;
  gap: 1.4rem;
  border: 1px solid #813844;
  border-radius: 18px;
  background:
    radial-gradient(ellipse at 92% 110%, #832434, transparent 70%),
    linear-gradient(125deg, #181619, #36151f);
  color: white;
}
.feature img {
  width: 6.2rem;
  aspect-ratio: 0.72;
  object-fit: cover;
  border-radius: 10px;
  box-shadow: 0 6px 18px #0006;
}
.lead {
  flex: 1;
  min-width: 0;
}
.lead strong {
  color: #ffb4ba;
}
h2 {
  font-size: clamp(1.2rem, 2.3vw, 1.9rem);
  text-align: right;
  margin: 0.55rem 0;
  overflow-wrap: anywhere;
}
.countdown div {
  display: grid;
  text-align: center;
  background: #ffffff0c;
  border: 1px solid #ffffff24;
  border-radius: 12px;
  min-width: 4.7rem;
  padding: 0.7rem;
}
.countdown b {
  font-size: 1.85rem;
  font-variant-numeric: tabular-nums;
}
.countdown small {
  color: #eedee2;
}
.tools {
  margin: 1.6rem 0 0.8rem;
  flex-wrap: wrap;
}
.filters {
  flex-wrap: wrap;
}
.hint {
  font-size: 0.88rem;
  line-height: 1.6;
}
.grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 31rem), 1fr));
  gap: 1rem;
  margin-top: 1rem;
}
article {
  display: flex;
  align-items: stretch;
  gap: 1rem;
  background: var(--surface);
  padding: 0.9rem;
  border: 1px solid var(--line);
  border-radius: 16px;
  min-width: 0;
}
.poster {
  width: 25%;
  max-width: 8rem;
  position: relative;
  display: grid;
  place-items: center;
  min-height: 9rem;
  background: var(--raised);
  border-radius: 10px;
  overflow: hidden;
  align-self: flex-start;
  aspect-ratio: 0.7;
}
.poster img {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
}
a {
  text-decoration: none;
}
.info {
  flex: 1;
  min-width: 0;
  align-self: center;
}
.status {
  font-size: 0.8rem;
  color: var(--focus);
}
.finished {
  color: var(--muted);
}
h3 {
  text-align: right;
  font-size: 1.08rem;
  line-height: 1.45;
  margin: 0.55rem 0 0.8rem;
  overflow-wrap: anywhere;
}
.numbers {
  font-size: 0.86rem;
  gap: 1rem;
  flex-wrap: wrap;
}
.numbers b {
  color: var(--text);
}
.track {
  margin: 0.6rem 0;
  height: 4px;
  background: var(--line);
  border-radius: 4px;
  overflow: hidden;
}
.track i {
  display: block;
  background: var(--accent);
  height: 100%;
}
.info p {
  font-size: 0.86rem;
  margin-top: 0.48rem;
  line-height: 1.55;
}
.ok {
  color: var(--green);
}
.sync-warning {
  margin-top: .75rem;
  padding: .6rem .75rem;
  border-inline-start: 3px solid #e4ac59;
  border-radius: .4rem;
  background: #e4ac5910;
  font-size: .85rem;
  color: var(--muted);
}
.sync-warning summary {cursor:pointer;color:#efbf77;font-weight:700}
.missing {
  color: var(--focus);
  font-weight: 700;
}
.ui-icon {
  width: 1rem;
  height: 1rem;
  flex: none;
}
@media (max-width: 760px) {
  .feature {
    flex-wrap: wrap;
    padding: 1rem;
    gap: 1rem;
  }
  .feature img {
    width: 4.8rem;
  }
  .countdown {
    width: 100%;
  }
  .countdown div {
    flex: 1;
    padding: 0.4rem;
    min-width: 0;
  }
  .countdown b {
    font-size: 1.35rem;
  }
  label,
  .filters {
    width: 100%;
  }
  .filters {
    display: grid;
    grid-template-columns: repeat(2, 1fr);
    gap: 0.4rem;
  }
  .filters button {
    justify-content: space-between;
    font-size: 0.84rem;
    padding: 0.45rem 0.65rem;
  }
  .top button {
    padding: 0.45rem;
    flex: none;
  }
  .top small {
    display: block;
    line-height: 1.6;
  }
  .top h1 {
    font-size: 1.35rem;
  }
  .top > div {
    min-width: 0;
  }
  article {
    padding: 0.65rem;
    gap: 0.75rem;
  }
  .poster {
    min-height: 0;
    width: 24%;
  }
  .numbers {
    gap: 0.3rem 0.7rem;
    font-size: 0.78rem;
  }
  h3 {
    font-size: 1rem;
  }
  time,
  .lead strong {
    font-size: 0.85rem;
  }
}
</style>
