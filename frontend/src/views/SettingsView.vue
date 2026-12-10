<script setup>
import { computed, ref } from 'vue';
import { currentSession, signIn, signOut } from '../../../supabase-client.js';
import { speeds } from '../utils/preferences.js';
const props = defineProps({ preferences: Object, anime: Array });
const emit = defineEmits(['preferences', 'session-change']);
const set = (key, value) => emit('preferences', { [key]: value });
const session = ref(currentSession()),
  email = ref(''),
  password = ref(''),
  authBusy = ref(false),
  authStatus = ref('');
async function login() {
  authBusy.value = true;
  authStatus.value = '';
  try {
    await signIn(email.value, password.value);
    session.value = currentSession();
    emit('session-change');
  } catch {
    authStatus.value = 'تعذّر تسجيل الدخول. تحقق من البيانات.';
  } finally {
    password.value = '';
    authBusy.value = false;
  }
}
async function logout() {
  await signOut();
  session.value = null;
  emit('session-change');
}
const saved = computed(() => props.preferences.dismissed.length);
</script>
<template>
  <section class="settings">
    <h1 tabindex="-1">الإعدادات</h1>
    <p>تُحفظ تفضيلات الواجهة والمشغّل على هذا الجهاز.</p>
    <div class="settings-group">
      <h2>التشغيل</h2>
      <label class="setting-row"
        ><span>التشغيل التلقائي للحلقة التالية</span
        ><input
          type="checkbox"
          :checked="preferences.autoAdvance"
          @change="set('autoAdvance', $event.target.checked)"
          data-tv
      /></label>
      <label class="setting-row"
        ><span>مدة العد التنازلي (ثوانٍ)</span
        ><select
          :value="preferences.countdown"
          @change="set('countdown', Number($event.target.value))"
          data-tv
        >
          <option v-for="n in [5, 10, 15, 20, 30]" :key="n">{{ n }}</option>
        </select></label
      >
      <label class="setting-row"
        ><span>مستوى الصوت · {{ Math.round(preferences.volume * 100) }}%</span
        ><input
          type="range"
          min="0"
          max="1"
          step=".05"
          :value="preferences.volume"
          @input="set('volume', Number($event.target.value))"
          data-tv
      /></label>
      <label class="setting-row"
        ><span>سرعة التشغيل</span
        ><select
          :value="preferences.speed"
          @change="set('speed', Number($event.target.value))"
          data-tv
        >
          <option v-for="n in speeds" :key="n" :value="n">{{ n }}×</option>
        </select></label
      >
    </div>
    <div class="settings-group">
      <h2>المكتبة</h2>
      <label class="setting-row"
        ><span>عرض الحلقات الافتراضي</span
        ><select :value="preferences.layout" @change="set('layout', $event.target.value)" data-tv>
          <option value="list">قائمة</option>
          <option value="grid">شبكة</option>
        </select></label
      >
      <div class="setting-row">
        <span>العناصر المخفية من متابعة المشاهدة ({{ saved }})</span
        ><button
          class="ui-button"
          type="button"
          :disabled="!saved"
          @click="set('dismissed', [])"
          data-tv
        >
          إظهار الكل
        </button>
      </div>
    </div>
    <div class="settings-group">
      <h2>الوصول الخاص (اختياري)</h2>
      <p>
        للمكتبات التي فُعّل فيها تقييد كتابة سجل المشاهدة، استخدم حساب Supabase المشترك المصرّح له.
      </p>
      <div v-if="session" class="setting-row">
        <span dir="auto">{{ session.email }}</span
        ><button class="ui-button" @click="logout" data-tv>تسجيل الخروج</button>
      </div>
      <form v-else @submit.prevent="login" class="auth-form">
        <label
          >البريد الإلكتروني<input
            v-model="email"
            type="email"
            autocomplete="username"
            required
            dir="ltr"
            data-tv /></label
        ><label
          >كلمة المرور<input
            v-model="password"
            type="password"
            autocomplete="current-password"
            required
            data-tv /></label
        ><button class="ui-button primary" :disabled="authBusy" type="submit" data-tv>
          تسجيل الدخول
        </button>
      </form>
      <p v-if="authStatus" role="status">{{ authStatus }}</p>
    </div>
  </section>
</template>
<style scoped>
.settings {
  max-width: 48rem;
  margin-inline: auto;
}
.settings-group {
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: var(--radius);
  padding: 1rem;
  margin-block: 1.25rem;
}
.settings-group h2 {
  font-size: 1.2rem;
  margin: 0.25rem 0 0.75rem;
}
.setting-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 0.7rem;
  padding: 0.85rem 0;
  border-top: 1px solid var(--line);
}
.setting-row input {
  accent-color: var(--accent);
}
.setting-row select {
  min-height: 44px;
  padding: 0.4rem;
  border-radius: var(--button-radius);
  background: var(--raised);
  color: var(--text);
  border: 1px solid var(--line);
}
.auth-form {
  display: grid;
  gap: 0.75rem;
}
.auth-form label {
  display: grid;
  gap: 0.35rem;
}
.auth-form input {
  background: var(--raised);
  border: 1px solid var(--line);
  border-radius: 8px;
  color: var(--text);
  padding: 0.7rem;
  min-height: 44px;
}
</style>
