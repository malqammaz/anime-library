<script setup>
defineProps({posters: Array, animeHref: Function});
</script>

<template>
<div class="stream-posters">
            <a v-for="{show,index,count} in posters" :key="animeHref(show,index)" :href="animeHref(show,index)" class="stream-poster" data-tv>
              <div class="stream-art"><img v-if="show.image" :src="show.image" alt="" loading="lazy" referrerpolicy="no-referrer" @error="$event.target.hidden = true"></div>
              <strong dir="auto">{{ show.title }}</strong>
              <span>{{ count }} من {{ show.episodes.length }} حلقة</span>
            </a>
          </div>
</template>
