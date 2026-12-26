<script setup>
import EpisodeAlerts from '../components/EpisodeAlerts.vue';
import { computed } from 'vue';
import { speeds } from '../utils/preferences.js';
const props = defineProps({ preferences: Object, anime: Array });
const emit = defineEmits(['preferences']);
const set = (key, value) => emit('preferences', { [key]: value });
const saved = computed(() => props.preferences.dismissed.length);
</script>
<template>
  <section class="settings">
    <h1 tabindex="-1">الإعدادات</h1>
    <p>تتم مزامنة التفضيلات والمفضلة تلقائياً عبر جميع الأجهزة دون تسجيل دخول.</p>
    <EpisodeAlerts />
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
          @change="set('volume', Number($event.target.value))"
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
</style>
