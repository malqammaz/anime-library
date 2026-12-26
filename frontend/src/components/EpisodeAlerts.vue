<script setup>
import { onMounted, ref } from 'vue';
import { callRpc } from '../../../supabase-client.js';
const busy = ref(false),
  enabled = ref(false),
  message = ref('');
const supported =
  window.isSecureContext &&
  'Notification' in window &&
  'PushManager' in window &&
  'serviceWorker' in navigator;
const storageKey = 'episode-alerts';
const getMode = () => {
  try {
    return localStorage.getItem(storageKey);
  } catch {
    return null;
  }
};
function setMode(mode) {
  try {
    localStorage.setItem(storageKey, mode);
  } catch {
    /* optional */
  }
}
const previous = ref(getMode() === 'yes');
function decodeKey(text) {
  if (!text) throw Error('No key');
  const base = text.replace(/-/g, '+').replace(/_/g, '/');
  return Uint8Array.from(atob(base.padEnd(Math.ceil(base.length / 4) * 4, '=')), (c) =>
    c.charCodeAt(0),
  );
}
async function registration() {
  const reg = await navigator.serviceWorker.getRegistration(
    new URL(import.meta.env.BASE_URL, location.origin),
  );
  if (!reg?.active) {
    return Promise.race([
      navigator.serviceWorker.ready,
      new Promise((_,reject)=>setTimeout(()=>reject(Error('Worker not ready')),6000)),
    ]);
  }
  return reg;
}
onMounted(async () => {
  if (!supported || Notification.permission !== 'granted') return;
  busy.value = true;
  try {
    const sub = await (await registration()).pushManager.getSubscription();
    enabled.value = Boolean(sub && getMode() === 'push');
    if (!sub && getMode() === 'push')
      message.value = 'انتهى اشتراك هذا الجهاز. فعّل الإشعارات من جديد.';
  } catch {
    /* The worker may still be installing. */
  } finally {
    busy.value = false;
  }
});
async function toggle() {
  if (busy.value) return;
  busy.value = true;
  message.value = '';
  let created;
  try {
    if (!enabled.value && Notification.permission !== 'granted') {
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') {
        message.value =
          permission === 'denied'
            ? 'الإشعارات محظورة. اسمح بها لهذا الموقع من إعدادات المتصفح.'
            : 'لم تمنح إذن الإشعارات.';
        return;
      }
    }
    const reg = await registration();
    let sub = await reg.pushManager.getSubscription();
    if (enabled.value) {
      if (sub) {
        const device = sub.toJSON();
        await sub.unsubscribe();
        await callRpc('episode_push_register', { device, remove_device: true }).catch(() => {});
      }
      setMode('no');
      enabled.value = false;
      previous.value = false;
      message.value = 'أوقفت الإشعارات على هذا الجهاز.';
      return;
    }
    if (!sub) {
      const key = decodeKey(await callRpc('episode_push_key'));
      created = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: key,
      });
      sub = created;
    }
    if (!(await callRpc('episode_push_register', { device: sub.toJSON() })))
      throw Error('Registration failed');
    setMode('push');
    enabled.value = true;
    previous.value = false;
    message.value = 'تم التفعيل. سيصلك تنبيه عند إضافة حلقة جديدة.';
  } catch {
    if (created) await created.unsubscribe().catch(() => {});
    message.value = enabled.value
      ? 'تعذّر إيقاف الإشعارات. حاول مجددًا.'
      : 'تعذّر تسجيل الجهاز. تحقّق من الاتصال وحدّث الصفحة ثم حاول مجددًا.';
  } finally {
    busy.value = false;
  }
}
</script>
<template>
  <div class="episode-alerts">
    <button
      class="ui-button"
      type="button"
      data-tv
      :aria-pressed="enabled"
      :disabled="busy || !supported"
      @click="toggle"
    >
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="1.8"
        aria-hidden="true"
        width="20"
        height="20"
      >
        <path d="M5 10a7 7 0 0 1 14 0v4l2 3H3l2-3zM9 20q3 3 6 0" />
      </svg>
      {{ busy ? 'جارٍ التحقق…' : enabled ? 'إيقاف إشعارات الحلقات' : 'تفعيل إشعارات الحلقات' }}
    </button>
    <button v-if="previous && !enabled" type="button" class="ui-button" data-tv
      @click="setMode('no'); previous = false; message = 'أوقفت تنبيهات التصفح.'">إيقاف تنبيهات التصفح</button>
    <small role="status">{{
      !supported
        ? 'يتطلب التنبيه متصفحًا يدعم الإشعارات. على iPhone افتح التطبيق من الشاشة الرئيسية.'
        : message ||
          (enabled
            ? 'مفعّلة على هذا الجهاز حتى عند إغلاق المكتبة.'
            : previous
              ? 'تنبيهاتك تعمل أثناء التصفح فقط. فعّلها لتصلك عند إغلاق التطبيق.'
              : 'تنبيه على هذا الجهاز عند إضافة حلقة للمكتبة، حتى عند إغلاق التطبيق.')
    }}</small>
  </div>
</template>
<style scoped>
.episode-alerts {
  display: flex;
  align-items: center;
  gap: 0.65rem 1rem;
  flex-wrap: wrap;
  margin: 0.9rem 0;
}
.episode-alerts small {
  color: var(--muted);
  line-height: 1.65;
  flex: 1 1 15rem;
}
.episode-alerts button {
  display: inline-flex;
  gap: 0.5rem;
  align-items: center;
  min-height: 44px;
}
.episode-alerts button[aria-pressed='true'] {
  color: var(--green);
  border-color: var(--green);
}
</style>
