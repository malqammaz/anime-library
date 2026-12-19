<script setup>
import { computed, ref, onUnmounted } from 'vue';
import { animeHref } from '../routing.js';
const props = defineProps({ rows: Array });
const now = ref(Date.now());
const timer = setInterval(() => (now.value = Date.now()), 30000);
onUnmounted(() => clearInterval(timer));
const hours = computed(() =>
  (
    props.rows
      .flatMap((r) => r.entries)
      .reduce(
        (sum, e) =>
          sum +
          (e.watched ? e.progress?.duration || e.progress?.seconds || 0 : e.progress?.seconds || 0),
        0,
      ) / 3600
  ).toFixed(1),
);
const week = computed(() =>
  props.rows
    .map((r) => ({ ...r, time: Date.parse(r.show.next_episode_at) }))
    .filter((r) => r.time >= now.value && r.time < now.value + 7 * 86400000)
    .sort((a, b) => a.time - b.time),
);
function remaining(time) {
  const minutes = Math.ceil((time - now.value) / 60000);
  return Math.floor(minutes / 60) + ' س ' + (minutes % 60) + ' د';
}
const enabled = ref(localStorage.getItem('episode-alerts') === 'yes');
const message = ref('');
async function toggle() {
  if (
    !enabled.value &&
    (!('Notification' in window) || (await Notification.requestPermission()) !== 'granted')
  ) {
    message.value = 'الإشعارات غير متاحة أو لم يُمنح الإذن';
    return;
  }
  enabled.value = !enabled.value;
  localStorage.setItem('episode-alerts', enabled.value ? 'yes' : 'no');
  message.value = enabled.value ? 'ستصلك التنبيهات أثناء فتح المكتبة' : '';
}
</script>
<template>
  <details class="overview">
    <summary data-tv>جدول الأسبوع · {{ week.length }} مواعيد · {{ hours }} ساعة مشاهدة تقديرية</summary>
    <p>التقدير من مواضع التشغيل والمدد المسجلة، ولا يحتسب إعادة المشاهدة.</p>
    <button class="ui-button" data-tv :aria-pressed="enabled" @click="toggle">
      {{ enabled ? 'إيقاف' : 'تفعيل' }} إشعارات الحلقات
    </button>
    <p role="status">{{ message }}</p>
    <p v-if="!week.length">لا توجد مواعيد مسجلة للأيام السبعة المقبلة.</p>
    <RouterLink v-for="r in week" :key="r.index" :to="animeHref(r.show, r.index)" data-tv>
      <b dir="auto">{{ r.name }}</b>
      <span
        >{{
          new Date(r.time).toLocaleString('ar-JO', {
            weekday: 'long',
            hour: 'numeric',
            minute: '2-digit',
          })
        }}
        · بعد {{ remaining(r.time) }}</span
      >
    </RouterLink>
  </details>
</template>
<style scoped>
.overview {
  background: #17191f;
  border: 1px solid #ffffff20;
  border-radius: 14px;
  padding: 1rem;
  margin-block: 1rem;
  color: #eee;
}
summary {
  cursor: pointer;
  font-weight: bold;
}
p {
  font-size: 0.9rem;
  color: #b9beca;
}
a {
  display: flex;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 0.5rem;
  padding-block: 0.8rem;
  border-top: 1px solid #ffffff20;
}
span {
  color: #ff979f;
}
</style>
