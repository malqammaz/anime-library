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
