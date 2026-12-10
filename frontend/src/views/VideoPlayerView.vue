<script setup>
import {onMounted} from 'vue';
import {mountVideoPlayer} from '../player/mountVideoPlayer.js';

onMounted(mountVideoPlayer);
</script>

<template>
<main id="stage" tabindex="0" aria-label="مشغّل الحلقة" aria-keyshortcuts="Space ArrowLeft ArrowRight">
  <video controls autoplay playsinline aria-label="فيديو الحلقة"></video>
  <section class="controls" aria-label="أدوات التشغيل" hidden>
    <input id="seek" type="range" min="0" max="0" value="0" step="1" dir="ltr" aria-label="موضع التشغيل">
    <div class="actions" dir="ltr">
      <button id="play" class="icon-button" type="button" aria-pressed="false" aria-label="تشغيل" title="تشغيل"><svg class="play-symbol" width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M8 5v14l11-7z"/></svg><svg class="pause-symbol" width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M6 5h4v14H6zm8 0h4v14h-4z"/></svg></button>
      <span id="time" dir="ltr">0:00 / 0:00</span>
      <button id="full" class="icon-button" type="button" aria-pressed="false" aria-label="ملء الشاشة" title="ملء الشاشة"><svg class="enter-symbol" width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2" d="M14 4h6v6m0-6-7 7M10 20H4v-6m0 6 7-7"/></svg><svg class="exit-symbol" width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2" d="M20 4l-7 7m0-6v6h6M4 20l7-7m0 6v-6H5"/></svg></button>
    </div>
  </section>
  <button id="next" type="button" hidden><span id="next-countdown" aria-hidden="true" hidden></span><span dir="rtl">الحلقة التالية</span><svg class="next-arrow" width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2" d="M4 12h15m-6-6 6 6-6 6"/></svg></button>
  <p id="status" role="status"></p>
</main>
</template>

<style>
  @import "../theme.css";
* { box-sizing: border-box; }
  html, body, #app { margin: 0; height: 100%; background: var(--background); color: #fff; font: 16px system-ui, sans-serif; }
  main { position: relative; height: 100%; background: var(--background); }
  video { display: block; width: 100%; height: 100%; object-fit: contain; }
  .controls { position: absolute; inset: auto 0 0; padding: clamp(.65rem, 2.5vw, 2rem); background: linear-gradient(transparent, var(--background) 55%); }
  .actions { display: flex; flex-wrap: wrap; align-items: center; gap: .55rem; }
  button { padding: .5rem .85rem; min-height: 44px; background: var(--raised); border: 1px solid #777b90; border-radius: .65rem; color: inherit; font: inherit; cursor: pointer; }
  button:disabled { opacity: .55; }
  button:focus-visible, input:focus-visible { outline: 3px solid var(--focus); outline-offset: 3px; }
  #next { background: var(--accent); border-color: transparent; color: var(--background); font-weight: 700; }
  #seek { display: block; width: 100%; height: 32px; accent-color: var(--accent); }
  #time { font-variant-numeric: tabular-nums; margin-inline-start: 0; }
  #status { margin: .35rem 0; }
  #status:empty { display: none; }
  #stage:focus { outline: none; }
  .controls { padding-block-start: 2.5rem; background: linear-gradient(transparent, rgba(9,10,16,.95)); transition: opacity .18s ease; }
  .controls.idle { opacity: 0; pointer-events: none; }
  #next { position: absolute; right: clamp(.65rem, 2.5vw, 2rem); bottom: 7rem; }
  #stage:has(.controls.idle) #next { bottom: 1.25rem; }
  #status { position: absolute; top: 1rem; inset-inline: 1rem; width: fit-content; padding: .55rem .85rem; background: #191b28; border-radius: .65rem; }
  #time { color: #dedfeb; font-size: .875rem; }
  @media (prefers-reduced-motion: reduce) { .controls { transition: none; } }
  .icon-button {
    display: inline-grid;
    place-items: center;
    width: 48px;
    min-height: 48px;
    padding: 0;
    background: transparent;
    border: 0;
  }
  .icon-button svg { width: 30px; height: 30px; }
  #play[aria-pressed="true"] .play-symbol, #play[aria-pressed="false"] .pause-symbol,
  #full[aria-pressed="true"] .enter-symbol, #full[aria-pressed="false"] .exit-symbol,
  .icon-button[hidden] { display: none; }
  #next:not([hidden]) { display: inline-flex; align-items: center; gap: .55rem; direction: ltr; }
  .actions { flex-wrap: nowrap; }
  .actions #full { margin-left: auto; }
  .actions #time { white-space: nowrap; }
  #seek { appearance: none; background: transparent; cursor: pointer; }
  #seek::-webkit-slider-runnable-track { height: 5px; border-radius: 5px; background: linear-gradient(90deg, var(--accent) var(--played, 0%), #ffffff70 var(--played, 0%)); }
  #seek::-webkit-slider-thumb { appearance: none; width: 18px; height: 18px; margin-top: -6.5px; border-radius: 50%; background: var(--accent); }
  #seek::-moz-range-track { height: 5px; border-radius: 5px; background: #ffffff50; }
  #seek::-moz-range-progress { height: 5px; border-radius: 5px; background: var(--accent); }
  #stage.cursor-idle, #stage.cursor-idle * { cursor: none; }
  #next-countdown:not([hidden]) { display: inline-grid; place-items: center; min-width: 2rem; height: 2rem; padding: 0 .35rem; border-radius: .45rem; background: rgba(0,0,0,.18); font-variant-numeric: tabular-nums; font-weight: 800; }
  #next-countdown[hidden] { display: none; }
</style>
