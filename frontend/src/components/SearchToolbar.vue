<script setup>
import UiIcon from './UiIcon.vue';
defineProps({
  placeholder: { type: String, required: true },
  options: {
    type: Array,
    default: () => [
      { value: '', label: 'الترتيب الافتراضي' },
      { value: 'name', label: 'حسب الاسم' },
    ],
  },
});
const query = defineModel('query', { type: String, required: true });
const order = defineModel('order', { type: String, required: true });
</script>
<template>
  <div class="stream-toolbar">
    <label class="search-field"
      ><UiIcon name="search" /><input
        v-model="query"
        type="search"
        :placeholder="placeholder"
        aria-label="بحث"
        data-tv
    /></label>
    <div class="sort-control">
      <select v-model="order" aria-label="الترتيب" data-tv>
        <option v-for="option in options" :key="option.value" :value="option.value">
          {{ option.label }}
        </option>
      </select>
    </div>
  </div>
</template>
<style scoped>
.stream-toolbar {
  display: flex;
  flex-wrap: wrap;
  gap: 0.7rem;
  margin-bottom: 0.55rem;
}
.search-field {
  display: flex;
  align-items: center;
  gap: 0.65rem;
  flex: 1 1 13rem;
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: var(--button-radius);
  padding-inline: 0.85rem;
  color: var(--muted);
}
.search-field:focus-within {
  outline: 2px solid var(--focus);
  outline-offset: 2px;
}
.search-field input {
  min-height: 48px;
  width: 100%;
  min-width: 0;
  background: none;
  border: 0;
  color: var(--text);
  outline: none;
}
.search-field input::placeholder {
  color: var(--muted);
}
.sort-control {
  position: relative;
}
.sort-control select {
  appearance: none;
  min-height: 48px;
  width: 100%;
  padding: 0.5rem 0.85rem;
  padding-inline-end: 2.25rem;
  border: 1px solid var(--line);
  border-radius: var(--button-radius);
  background: var(--surface);
  color: var(--text);
}
.sort-control::after {
  content: '';
  position: absolute;
  top: 50%;
  inset-inline-end: 0.9rem;
  width: 0.4rem;
  height: 0.4rem;
  border: solid var(--muted);
  border-width: 0 2px 2px 0;
  transform: translateY(-70%) rotate(45deg);
  pointer-events: none;
}
@media (max-width: 32rem) {
  .stream-toolbar { gap: 0.4rem; }
  .search-field { flex: 1 1 8rem; min-width: 0; padding-inline: 0.5rem; gap: 0.35rem; }
  .sort-control { flex: 0 1 45%; min-width: 0; }
  .sort-control select { font-size: 0.8rem; text-overflow: ellipsis; padding-inline-start: 0.5rem; }
  .search-field input { font-size: 0.85rem; }
}
</style>
