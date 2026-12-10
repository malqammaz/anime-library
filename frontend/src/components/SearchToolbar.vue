<script setup>
defineProps({placeholder: {type: String, required: true}});
const query = defineModel('query', {type: String, required: true});
const order = defineModel('order', {type: String, required: true});
</script>

<template>
  <div class="stream-toolbar">
    <input v-model="query" type="search" :placeholder="placeholder" aria-label="بحث" data-tv>
    <div class="sort-control">
      <select v-model="order" aria-label="الترتيب" data-tv>
        <option value="">الترتيب الافتراضي</option>
        <option value="name">حسب الاسم</option>
      </select>
    </div>
  </div>
</template>

<style scoped>
.stream-toolbar { display: flex; flex-wrap: wrap; gap: .65rem; margin-bottom: .9rem; }
.stream-toolbar input, .sort-control select {
  min-height: 44px;
  border: 1px solid var(--line);
  border-radius: .65rem;
  background: var(--surface);
  color: var(--text);
  padding-inline: .85rem;
  font: inherit;
}
.stream-toolbar input { min-width: 0; flex: 1 1 12rem; }
.sort-control { position: relative; }
.sort-control select { appearance: none; width: 100%; padding-inline-end: 2.3rem; cursor: pointer; }
.sort-control::after {
  content: '';
  position: absolute;
  top: 50%;
  inset-inline-end: .95rem;
  width: .45rem;
  height: .45rem;
  border: solid var(--accent);
  border-width: 0 2px 2px 0;
  transform: translateY(-70%) rotate(45deg);
  pointer-events: none;
}
@media (max-width: 32rem) { .stream-toolbar input { flex-basis: 100%; } }
</style>
