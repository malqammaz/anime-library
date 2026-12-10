<script setup>
defineProps({placeholder: {type: String, required: true}});
const query = defineModel('query', {type: String, required: true});
const order = defineModel('order', {type: String, required: true});
</script>

<template>
<div class="stream-toolbar">
            <input v-model="query" type="search" :placeholder="placeholder" aria-label="بحث" data-tv>
            <select v-model="order" aria-label="الترتيب" data-tv><option value="">الترتيب الافتراضي</option><option value="name">حسب الاسم</option></select>
          </div>
</template>

<style scoped>
.stream-toolbar { display: flex; flex-wrap: wrap; gap: .65rem; margin-bottom: .9rem; }
.stream-toolbar input { min-width: 0; min-height: 44px; flex: 1 1 12rem; border: 1px solid var(--line); border-radius: .65rem; background: var(--surface); color: var(--text); padding-inline: .75rem; font: inherit; }
</style>
