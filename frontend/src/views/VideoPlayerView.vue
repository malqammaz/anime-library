<script setup>
import {onMounted} from 'vue';
import {mountVideoPlayer} from '../player/mountVideoPlayer.js';

onMounted(mountVideoPlayer);
</script>

<template>
<main id="stage" tabindex="0" aria-label="مشغّل الحلقة" aria-keyshortcuts="Space ArrowLeft ArrowRight">
  <video controls playsinline aria-label="فيديو الحلقة"></video>
  <div id="player-title" class="player-title" dir="auto" hidden></div>
  <div id="buffering" class="buffering" role="status" aria-label="جارٍ تحميل الفيديو" hidden><span class="spinner" aria-hidden="true"></span></div>
  <section class="controls" aria-label="أدوات التشغيل" hidden>
    <input id="seek" type="range" min="0" max="0" value="0" step="1" dir="ltr" aria-label="موضع التشغيل">
    <div class="actions" dir="ltr">
      <button id="backward" class="icon-button skip-control" type="button" title="رجوع 10 ثوانٍ" aria-label="رجوع 10 ثوانٍ"><svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M6 13a11 11 0 1 1 1 10M6 5v8h8"/><text x="16" y="22" text-anchor="middle" font-size="10" fill="currentColor" stroke="none">10</text></svg></button>
      <button id="play" class="icon-button" type="button" aria-pressed="false" aria-label="تشغيل" title="تشغيل"><svg class="play-symbol" width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M8 5v14l11-7z"/></svg><svg class="pause-symbol" width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M6 5h4v14H6zm8 0h4v14h-4z"/></svg></button>
      <button id="forward" class="icon-button skip-control" type="button" title="تقديم 10 ثوانٍ" aria-label="تقديم 10 ثوانٍ"><svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M26 13a11 11 0 1 0-1 10M26 5v8h-8"/><text x="16" y="22" text-anchor="middle" font-size="10" fill="currentColor" stroke="none">10</text></svg></button>
      <span id="time" dir="ltr">0:00 / 0:00</span>
      <div class="player-spacer"/>
      <button id="mute" class="icon-button" type="button" title="كتم الصوت" aria-label="كتم الصوت" aria-pressed="false"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M3 9h4l5-4v14l-5-4H3z"/><path class="sound-waves" d="M15 9a4 4 0 0 1 0 6m2-9a8 8 0 0 1 0 12"/><path class="sound-muted" d="m16 9 5 6m0-6-5 6"/></svg></button>
      <input id="volume" type="range" min="0" max="1" step=".05" value="1" aria-label="مستوى الصوت" title="مستوى الصوت">
      <label class="speed-control"><span class="visually-hidden">سرعة التشغيل</span><select id="speed" aria-label="سرعة التشغيل" title="سرعة التشغيل"><option value=".75">0.75×</option><option value="1" selected>1×</option><option value="1.25">1.25×</option><option value="1.5">1.5×</option><option value="2">2×</option></select></label>
      <button id="restart" class="icon-button" type="button" title="إعادة من البداية" aria-label="إعادة من البداية"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M3 12a9 9 0 1 1 3 7M3 5v7h7"/></svg></button>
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
  html, body, #app { margin: 0; height: 100%; background: var(--background); color: #fff; font-size: 16px; font-family: "Tajawal", "Cairo", "Inter", system-ui, sans-serif; }
  main { position: relative; height: 100%; background: var(--background); }
  video { display: block; width: 100%; height: 100%; object-fit: contain; }
  .controls { position: absolute; inset: auto 0 0; padding: clamp(.65rem, 2.5vw, 2rem); background: linear-gradient(transparent, var(--background) 55%); }
  .actions { display: flex; flex-wrap: wrap; align-items: center; gap: .55rem; }
  button { padding: .5rem .85rem; min-height: 44px; background: var(--raised); border: 1px solid #777b90; border-radius: .65rem; color: inherit; font: inherit; cursor: pointer; }
  button:disabled { opacity: .55; }
  button:focus-visible, input:focus-visible { outline: 3px solid var(--focus); outline-offset: 3px; }
  #next { background: var(--button-red); border-color: transparent; color: #fff; font-weight: 700; }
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
  .player-spacer { flex: 1; }
  .actions { gap: clamp(.1rem,1vw,.55rem); }
  .actions .icon-button { flex: 0 0 auto; }
  .player-title { position:absolute; inset:0 0 auto; padding:1rem 1.25rem 2.5rem; background:linear-gradient(#000b,transparent); color:#fff; font-weight:650; font-size:clamp(.8rem,1.7vw,1.2rem); pointer-events:none; transition:opacity var(--transition); }
  #stage.cursor-idle .player-title { opacity:0; }
  .buffering { position:absolute; inset:0; display:grid; place-items:center; pointer-events:none; }
  .spinner { width:42px; height:42px; border:3px solid #ffffff45; border-top-color:var(--accent); border-radius:50%; animation:spin .8s linear infinite; }
  @keyframes spin { to { transform:rotate(360deg); } }
  #mute[aria-pressed="true"] .sound-waves, #mute[aria-pressed="false"] .sound-muted { display:none; }
  #volume { width:clamp(45px,8vw,95px); accent-color:var(--accent); min-width:0; }
  .speed-control select { min-height:40px; background:#191719; color:#fff; border:1px solid #ffffff45; border-radius:var(--button-radius); padding:.25rem .35rem; }
  .visually-hidden { position:absolute; width:1px; height:1px; padding:0; margin:-1px; clip-path:inset(50%); overflow:hidden; }
  @media(max-width:550px) { .actions .icon-button { width:36px; min-height:40px; } .actions .icon-button svg { width:24px; height:24px; } #volume { width:45px; } .actions { flex-wrap:wrap; } .player-spacer { flex:1; } #next { bottom:8rem; } }
  @media(max-width:380px) { #volume { flex:1 1 40px; } .actions #time { font-size:.72rem; } }
  .actions #time { white-space: nowrap; }
  #seek { appearance: none; background: transparent; cursor: pointer; }
  #seek::-webkit-slider-runnable-track { height: 5px; border-radius: 5px; background: linear-gradient(90deg, var(--accent) var(--played, 0%), #ffffff70 var(--played, 0%)); }
  #seek::-webkit-slider-thumb { appearance: none; width: 18px; height: 18px; margin-top: -6.5px; border-radius: 50%; background: var(--accent); }
  #seek::-moz-range-track { height: 5px; border-radius: 5px; background: #ffffff50; }
  #seek::-moz-range-progress { height: 5px; border-radius: 5px; background: var(--accent); }
  #stage.cursor-idle, #stage.cursor-idle * { cursor: none; }
  #next-countdown:not([hidden]) { display: inline-grid; place-items: center; min-width: 2rem; height: 2rem; padding: 0 .35rem; border-radius: .45rem; background: transparent; font-variant-numeric: tabular-nums; font-weight: 800; }
  #next-countdown[hidden] { display: none; }
</style>
