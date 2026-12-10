<script setup>
import {episodeHref} from '../routing.js';
import {formatTime,percent,isPartial} from '../player/progressSummary.js';
import UiIcon from './UiIcon.vue';
defineProps({label:String,entries:Array});
</script>
<template>
  <section v-if="entries.length" class="stream-section">
    <div class="section-head"><h2>{{label}}</h2></div>
    <div class="stream-row">
      <RouterLink v-for="{show,index,item,position,progress} in entries" :key="episodeHref(show,index,item,position)" :to="episodeHref(show,index,item,position)" class="stream-tile" data-tv>
        <div class="tile-art"><UiIcon name="image" class="fallback-art"/><img v-if="show.image" :src="show.image" alt="" loading="lazy" referrerpolicy="no-referrer" @error="$event.target.hidden=true"><span class="tile-play"><UiIcon name="play"/></span></div>
        <span class="stream-caption"><strong dir="auto">{{show.title}}</strong><span dir="auto">{{item.title}}</span>
          <template v-if="isPartial(progress)">
            <small>{{progress.duration ? 'متبقٍ '+formatTime(Math.max(0,progress.duration-progress.seconds)) : 'توقفت عند '+formatTime(progress.seconds)}}</small>
            <progress v-if="percent(progress)!==null" class="ui-progress" :value="percent(progress)" max="100" aria-label="تقدّم الحلقة"/>
          </template>
        </span>
      </RouterLink>
    </div>
  </section>
</template>
<style scoped>
.stream-row { display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); gap:.9rem; }
.stream-tile { display:flex; flex-direction:column; min-width:0; background:var(--surface); border:1px solid var(--line); border-radius:var(--radius); overflow:hidden; text-decoration:none; transition:transform var(--transition),border-color var(--transition); }
.tile-art { position:relative; display:grid; place-items:center; aspect-ratio:16/9; overflow:hidden; background:var(--raised); }
.tile-art img { position:absolute; inset:0; width:100%; height:100%; object-fit:cover; object-position:center 28%; }
.fallback-art { color:var(--muted); font-size:1.8rem; }
.tile-play { display:grid; place-items:center; position:absolute; inset-inline-end:.65rem; bottom:.65rem; width:36px; height:36px; background:#0c0b0cbd; border:1px solid #ffffff70; border-radius:50%; color:#fff; }
.stream-caption { display:grid; gap:.35rem; padding:.8rem; }
.stream-caption strong,.stream-caption span { overflow:hidden; display:-webkit-box; -webkit-line-clamp:2; -webkit-box-orient:vertical; line-height:1.4; overflow-wrap:anywhere; }
.stream-caption span,.stream-caption small { color:var(--muted); font-size:.82rem; }
.stream-tile:hover,.stream-tile:focus-visible { border-color:var(--accent); transform:translateY(-2px); }
@media(max-width:60rem){.stream-row{grid-template-columns:repeat(3,minmax(0,1fr));}}
@media(max-width:38rem){.stream-row{grid-template-columns:repeat(2,minmax(0,1fr));gap:.65rem;}.stream-caption{padding:.6rem;}}
</style>
