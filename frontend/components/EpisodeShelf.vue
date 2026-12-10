<script setup>
defineProps({label: String, entries: Array, episodeHref: Function});
</script>

<template>
<section v-if="entries.length" class="stream-section">
            <h2>{{ label }}</h2>
            <div class="stream-row">
              <a v-for="{show,index,item,position} in entries" :key="episodeHref(show,index,item,position)" class="stream-tile" :href="episodeHref(show,index,item,position)" data-tv>
                <img v-if="show.image" :src="show.image" alt="" loading="lazy" referrerpolicy="no-referrer" @error="$event.target.hidden = true">
                <span class="stream-caption"><strong dir="auto">{{ show.title }}</strong><span>{{ item.title }}</span></span>
              </a>
            </div>
          </section>
</template>
