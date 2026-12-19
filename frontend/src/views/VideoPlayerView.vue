<script setup>
import { onMounted } from 'vue';
import { mountVideoPlayer } from '../player/mountVideoPlayer.js';

const canCast = typeof window.AnimeCast?.postMessage === 'function';
function castVideo() {
  const video = document.querySelector('#stage video');
  const url = video?.currentSrc;
  if (!url || !url.startsWith('https://')) {
    alert('رابط الفيديو المباشر غير متاح للبث');
    return;
  }
  const bridge = window.AnimeCast;
  let timer;
  try {
    bridge.onmessage = () => clearTimeout(timer);
    timer = setTimeout(() => alert('لم يستجب تطبيق Android لطلب البث. تأكد من تثبيت أحدث إصدار.'), 2500);
    bridge.postMessage(url);
  } catch (error) {
    clearTimeout(timer);
    alert('تعذر إرسال طلب البث إلى التطبيق.');
  }
}
onMounted(mountVideoPlayer);
</script>

<template>
  <main
    id="stage"
    tabindex="0"
    aria-label="مشغّل الحلقة"
    aria-keyshortcuts="Space ArrowLeft ArrowRight"
  >
    <video controls playsinline aria-label="فيديو الحلقة"></video>
    <div id="player-title" class="player-title" dir="auto" hidden></div>
    <div id="buffering" class="buffering" role="status" aria-label="جارٍ تحميل الفيديو" hidden>
      <span class="spinner" aria-hidden="true"></span>
    </div>
    <section class="controls" aria-label="أدوات التشغيل" hidden>
      <div class="timeline-wrap">
        <div id="timeline-preview" hidden>
          <img id="timeline-image" alt="" hidden /><span id="timeline-time"></span>
        </div>
        <input
          id="seek"
          type="range"
          min="0"
          max="0"
          value="0"
          step="1"
          dir="ltr"
          aria-label="موضع التشغيل"
        />
      </div>
      <div class="actions" dir="ltr">
        <button
          id="backward"
          class="icon-button skip-control"
          type="button"
          title="رجوع 10 ثوانٍ"
          aria-label="رجوع 10 ثوانٍ"
        >
          <svg
            viewBox="0 0 32 32"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            aria-hidden="true"
          >
            <path d="M6 13a11 11 0 1 1 1 10M6 5v8h8" />
            <text
              x="16"
              y="22"
              text-anchor="middle"
              font-size="10"
              fill="currentColor"
              stroke="none"
            >
              10
            </text>
          </svg>
        </button>
        <button
          id="play"
          class="icon-button"
          type="button"
          aria-pressed="false"
          aria-label="تشغيل"
          title="تشغيل"
        >
          <svg class="play-symbol" width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
            <path fill="currentColor" d="M8 5v14l11-7z" /></svg
          ><svg class="pause-symbol" width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
            <path fill="currentColor" d="M6 5h4v14H6zm8 0h4v14h-4z" />
          </svg>
        </button>
        <button
          id="forward"
          class="icon-button skip-control"
          type="button"
          title="تقديم 10 ثوانٍ"
          aria-label="تقديم 10 ثوانٍ"
        >
          <svg
            viewBox="0 0 32 32"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            aria-hidden="true"
          >
            <path d="M26 13a11 11 0 1 0-1 10M26 5v8h-8" />
            <text
              x="16"
              y="22"
              text-anchor="middle"
              font-size="10"
              fill="currentColor"
              stroke="none"
            >
              10
            </text>
          </svg>
        </button>
        <span id="time" dir="ltr">0:00 / 0:00</span>
        <div class="player-spacer" />
        <button
          id="mute"
          class="icon-button"
          type="button"
          title="كتم الصوت"
          aria-label="كتم الصوت"
          aria-pressed="false"
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="1.8"
            aria-hidden="true"
          >
            <path d="M3 9h4l5-4v14l-5-4H3z" />
            <path class="sound-waves" d="M15 9a4 4 0 0 1 0 6m2-9a8 8 0 0 1 0 12" />
            <path class="sound-muted" d="m16 9 5 6m0-6-5 6" />
          </svg>
        </button>
        <button
          id="episodes"
          class="icon-button"
          type="button"
          aria-label="اختيار حلقة"
          title="اختيار حلقة"
          hidden
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="1.8"
            aria-hidden="true"
          >
            <path d="M8 6h13M8 12h13M8 18h13M3 6h1M3 12h1M3 18h1" />
          </svg>
        </button>
        <button id="player-settings" class="icon-button" type="button" aria-label="إعدادات المشغّل" title="إعدادات المشغّل" aria-expanded="false" aria-controls="player-settings-panel">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2"/></svg>
        </button>
        <button v-if="canCast" id="cast" class="icon-button" type="button" title="البث إلى التلفاز" aria-label="البث إلى التلفاز" @click.stop.prevent="castVideo">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M3 8V4h18v15H11M3 12a7 7 0 0 1 7 7M3 16a3 3 0 0 1 3 3M3 20h.01"/></svg>
        </button>
        <button
          id="full"
          class="icon-button"
          type="button"
          aria-pressed="false"
          aria-label="ملء الشاشة"
          title="ملء الشاشة"
        >
          <svg class="enter-symbol" width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
            <path
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              d="M14 4h6v6m0-6-7 7M10 20H4v-6m0 6 7-7"
            /></svg
          ><svg class="exit-symbol" width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
            <path
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              d="M20 4l-7 7m0-6v6h6M4 20l7-7m0 6v-6H5"
            />
          </svg>
        </button>
      </div>
    </section>
    <button id="next" type="button" hidden>
      <span id="next-countdown" aria-hidden="true" hidden></span
      ><span dir="rtl">الحلقة التالية</span
      ><svg class="next-arrow" width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
        <path fill="none" stroke="currentColor" stroke-width="2" d="M4 12h15m-6-6 6 6-6 6" />
      </svg>
    </button>
    <button id="skip-segment" type="button" hidden></button>
    <section id="player-settings-panel" class="player-panel" dir="rtl" aria-label="إعدادات المشغّل" hidden>
      <div class="panel-heading"><strong>إعدادات المشغّل</strong><button id="close-player-settings" type="button" aria-label="إغلاق الإعدادات">×</button></div>
      <div class="player-setting-row"><label for="volume">مستوى الصوت</label>        <input
          id="volume"
          type="range"
          min="0"
          max="1"
          step=".05"
          value="1"
          aria-label="مستوى الصوت"
          title="مستوى الصوت"
        />
</div>
      <div class="player-setting-row"><span>سرعة التشغيل</span>        <button id="speed" type="button" aria-label="سرعة التشغيل 1×" title="تغيير سرعة التشغيل">
          1×
        </button>
</div>
              <button
          id="restart"
          class="menu-action"
          type="button"
          title="إعادة من البداية"
          aria-label="إعادة من البداية"
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="1.8"
            aria-hidden="true"
          >
            <path d="M3 12a9 9 0 1 1 3 7M3 5v7h7" />
          </svg><span>إعادة من البداية</span>
        </button>

              <button
          id="pip"
          class="menu-action"
          type="button"
          title="صورة داخل صورة"
          aria-label="صورة داخل صورة"
          hidden
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="1.8"
            aria-hidden="true"
          >
            <rect x="3" y="4" width="18" height="16" rx="2" />
            <rect x="12" y="12" width="7" height="6" rx="1" fill="currentColor" />
          </svg><span>صورة داخل صورة</span>
        </button>

              <button
          id="segment-settings"
          class="menu-action"
          type="button"
          aria-label="تحديد المقدمة والنهاية"
          title="تحديد المقدمة والنهاية"
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="1.8"
            aria-hidden="true"
          >
            <path d="M4 6v12m16-12v12M8 12h8m-4-4 4 4-4 4" />
          </svg><span>تحديد المقدمة والنهاية</span>
        </button>

    </section>
    <section id="episode-picker" class="player-panel" dir="rtl" aria-label="اختيار حلقة" hidden>
      <div class="panel-heading">
        <strong>الحلقات</strong
        ><button id="close-episodes" type="button" aria-label="إغلاق">×</button>
      </div>
      <div id="episode-options"></div>
    </section>
    <section
      id="segment-editor"
      class="player-panel"
      dir="rtl"
      aria-label="تحديد المقدمة والنهاية"
      hidden
    >
      <div class="panel-heading">
        <strong>تحديد مقطع للتخطّي</strong
        ><button id="close-segments" type="button" aria-label="إغلاق">×</button>
      </div>
      <label
        >المقطع
        <select id="segment-kind">
          <option value="intro">المقدمة</option>
          <option value="outro">النهاية</option>
        </select></label
      >
      <p id="segment-status" role="status"></p>
      <div class="segment-buttons">
        <button id="segment-start" type="button">حدد البداية</button
        ><button id="segment-end" type="button">احفظ النهاية</button
        ><button id="segment-clear" type="button">حذف التحديد المشترك</button>
      </div>
    </section>
    <p id="status" role="status"></p>
  </main>
</template>

<style>
@import '../theme.css';
* {
  box-sizing: border-box;
}
html,
body,
#app {
  margin: 0;
  height: 100%;
  background: var(--background);
  color: #fff;
  font-size: 16px;
  font-family: var(--ui-font);
}
main {
  position: relative;
  height: 100%;
  background: var(--background);
}
video {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: contain;
}
.controls {
  position: absolute;
  inset: auto 0 0;
  padding: clamp(0.65rem, 2.5vw, 2rem);
  background: linear-gradient(transparent, var(--background) 55%);
}
.actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.55rem;
}
button {
  padding: 0.5rem 0.85rem;
  min-height: 44px;
  background: var(--raised);
  border: 1px solid #777b90;
  border-radius: 0.65rem;
  color: inherit;
  font: inherit;
  cursor: pointer;
}
button:disabled {
  opacity: 0.55;
}
button:focus-visible,
input:focus-visible {
  outline: 3px solid var(--focus);
  outline-offset: 3px;
}
#next {
  background: var(--button-red);
  border-color: transparent;
  color: #fff;
  font-weight: 700;
}
#seek {
  display: block;
  width: 100%;
  height: 32px;
  accent-color: var(--accent);
}
#time {
  font-variant-numeric: tabular-nums;
  margin-inline-start: 0;
}
#status {
  margin: 0.35rem 0;
}
#status:empty {
  display: none;
}
#stage:focus {
  outline: none;
}
.controls {
  padding-block-start: 2.5rem;
  background: linear-gradient(transparent, rgba(9, 10, 16, 0.95));
  transition: opacity 0.18s ease;
}
.controls.idle {
  opacity: 0;
  pointer-events: none;
}
#next {
  position: absolute;
  right: clamp(0.65rem, 2.5vw, 2rem);
  bottom: calc(var(--controls-height, 100px) + 0.5rem);
}
#stage:has(.controls.idle) #next {
  bottom: 1.25rem;
}
#status {
  position: absolute;
  top: 1rem;
  inset-inline: 1rem;
  width: fit-content;
  padding: 0.55rem 0.85rem;
  background: #191b28;
  border-radius: 0.65rem;
}
#time {
  color: #dedfeb;
  font-size: 0.875rem;
}
@media (prefers-reduced-motion: reduce) {
  .controls {
    transition: none;
  }
}
.icon-button {
  display: inline-grid;
  place-items: center;
  width: 48px;
  min-height: 48px;
  padding: 0;
  background: transparent;
  border: 0;
}
.icon-button svg {
  width: 30px;
  height: 30px;
}
#play[aria-pressed='true'] .play-symbol,
#play[aria-pressed='false'] .pause-symbol,
#full[aria-pressed='true'] .enter-symbol,
#full[aria-pressed='false'] .exit-symbol,
.icon-button[hidden] {
  display: none;
}
#next:not([hidden]) {
  display: inline-flex;
  align-items: center;
  gap: 0.55rem;
  direction: ltr;
}
.actions {
  flex-wrap: nowrap;
}
.player-spacer {
  flex: 1;
}
.actions {
  gap: clamp(0.1rem, 1vw, 0.55rem);
}
.actions .icon-button {
  flex: 0 0 auto;
}
.player-title {
  position: absolute;
  inset: 0 0 auto;
  padding: 1rem 1.25rem 2.5rem;
  background: linear-gradient(#000b, transparent);
  color: #fff;
  font-weight: 650;
  font-size: clamp(0.8rem, 1.7vw, 1.2rem);
  pointer-events: none;
  transition: opacity var(--transition);
}
#stage.cursor-idle .player-title {
  opacity: 0;
}
.buffering {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  pointer-events: none;
}
.spinner {
  width: 42px;
  height: 42px;
  border: 3px solid #ffffff45;
  border-top-color: var(--accent);
  border-radius: 50%;
  animation: spin 0.8s linear infinite;
}
@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}
#mute[aria-pressed='true'] .sound-waves,
#mute[aria-pressed='false'] .sound-muted {
  display: none;
}
#volume {
  width: clamp(45px, 8vw, 95px);
  accent-color: var(--accent);
  min-width: 0;
}
#speed {
  min-height: 40px;
  background: #191719;
  color: #fff;
  border: 1px solid #ffffff45;
  border-radius: var(--button-radius);
  padding: 0.25rem 0.35rem;
}
.visually-hidden {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  clip-path: inset(50%);
  overflow: hidden;
}
@media (max-width: 550px) {
  .actions .icon-button {
    width: 36px;
    min-height: 40px;
  }
  .actions .icon-button svg {
    width: 24px;
    height: 24px;
  }
  #volume {
    width: 45px;
  }
  .actions {
    flex-wrap: wrap;
  }
  .player-spacer {
    flex: 1;
  }
  #next {
    bottom: calc(var(--controls-height, 100px) + 0.5rem);
  }
}
@media (max-width: 380px) {
  #volume {
    flex: 1 1 40px;
  }
  .actions #time {
    font-size: 0.72rem;
  }
}
.actions #time {
  white-space: nowrap;
}
#seek {
  appearance: none;
  background: transparent;
  cursor: pointer;
}
#seek::-webkit-slider-runnable-track {
  height: 5px;
  border-radius: 5px;
  background: linear-gradient(90deg, var(--accent) var(--played, 0%), #ffffff70 var(--played, 0%));
}
#seek::-webkit-slider-thumb {
  appearance: none;
  width: 18px;
  height: 18px;
  margin-top: -6.5px;
  border-radius: 50%;
  background: var(--accent);
}
#seek::-moz-range-track {
  height: 5px;
  border-radius: 5px;
  background: #ffffff50;
}
#seek::-moz-range-progress {
  height: 5px;
  border-radius: 5px;
  background: var(--accent);
}
#stage.cursor-idle,
#stage.cursor-idle * {
  cursor: none;
}
#next-countdown:not([hidden]) {
  display: inline-grid;
  place-items: center;
  min-width: 2rem;
  height: 2rem;
  padding: 0 0.35rem;
  border-radius: 0.45rem;
  background: transparent;
  font-variant-numeric: tabular-nums;
  font-weight: 800;
}
#next-countdown[hidden] {
  display: none;
}
.timeline-wrap {
  position: relative;
}
#timeline-preview {
  position: absolute;
  max-width: 100%;
  bottom: 100%;
  transform: translateX(-50%);
  background: #161416ed;
  border: 1px solid var(--line);
  padding: 0.35rem 0.55rem;
  border-radius: 6px;
  text-align: center;
  pointer-events: none;
  z-index: 2;
}
#timeline-image {
  display: block;
  width: 140px;
  aspect-ratio: 16/9;
  object-fit: cover;
  border-radius: 4px;
}
#timeline-time {
  font-variant-numeric: tabular-nums;
  color: white;
}
#skip-segment {
  position: absolute;
  left: clamp(0.65rem, 2.5vw, 2rem);
  bottom: calc(var(--controls-height, 100px) + 0.5rem);
  background: #191719e8;
  color: #fff;
}
#stage:has(.controls.idle) #skip-segment {
  bottom: 1.25rem;
}
.player-panel {
  position: absolute;
  z-index: 4;
  inset: auto 1rem 6rem auto;
  width: min(26rem, calc(100% - 2rem));
  max-height: calc(100% - 7rem);
  overflow: auto;
  padding: 0.85rem;
  background: #191719f5;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  color: #fff;
}
.panel-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  margin-bottom: 0.6rem;
}
#episode-options {
  display: grid;
  gap: 0.3rem;
}
.episode-option {
  text-align: start;
}
.episode-option[aria-current='true'] {
  border-color: var(--accent);
  color: var(--focus);
}
.segment-buttons {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
}
#segment-kind {
  background: var(--raised);
  color: white;
  min-height: 40px;
}
#segment-status {
  font-size: 0.8rem;
  color: var(--muted);
}
#stage:has(.player-panel:not([hidden])) .controls {
  opacity: 1;
  pointer-events: auto;
}
#stage:has(.player-panel:not([hidden])) * {
  cursor: auto;
}
@media (max-width: 550px) {
  #skip-segment {
    bottom: calc(var(--controls-height, 100px) + 0.5rem);
  }
  .player-panel {
    bottom: 1rem;
    max-height: calc(100% - 2rem);
  }
  .actions {
    justify-content: flex-start;
  }
  .actions .icon-button {
    width: 36px;
  }
  .player-spacer {
    display: none;
  }
}

/* Keep primary playback actions visible; secondary actions live in a labeled panel. */
#stage { overflow: hidden; }
.controls { padding: 1.5rem clamp(0.5rem, 1.8vw, 1rem) 0.55rem; }
.actions { flex-wrap: wrap; gap: 0.25rem; }
.actions .icon-button { width: 44px; min-height: 44px; }
.actions .icon-button svg { width: 25px; height: 25px; }
.player-panel { z-index: 6; inset: auto 0.75rem 0.75rem auto; width: min(24rem, calc(100% - 1.5rem)); max-height: calc(100% - 1.5rem); overscroll-behavior: contain; }
.player-panel .panel-heading button { min-width: 44px; min-height: 44px; padding: 0; }
.player-setting-row { display: flex; align-items: center; justify-content: space-between; gap: 0.7rem; padding: 0.35rem 0; min-height: 44px; }
#player-settings-panel #volume { flex: 0 1 50%; width: 50%; min-height: 44px; }
#player-settings-panel #speed { min-width: 60px; min-height: 44px; }
.menu-action { width: 100%; display: flex; gap: 0.6rem; align-items: center; text-align: start; margin-block: 0.3rem; min-height: 44px; }
.menu-action svg { width: 23px; height: 23px; flex: none; }
#player-settings[aria-expanded='true'] { color: var(--focus); background: var(--raised); }
#seek { margin-inline: 0; }
#timeline-image { max-width: 100%; }
#next, #skip-segment { max-width: calc(100% - 1rem); }
@media (max-width: 650px) {
  .controls { padding: 0.7rem 0.4rem 0.3rem; }
  .actions { justify-content: space-between; gap: 0; }
  .actions #time { order: -1; flex-basis: 100%; font-size: 0.72rem; line-height: 1.1; }
  .actions .icon-button { width: 44px; min-height: 44px; }
  .actions .icon-button svg { width: 23px; height: 23px; }
  .player-spacer { display: none; }
  #seek { height: 25px; }
  #next, #skip-segment { font-size: 0.82rem; padding: 0.3rem 0.5rem; }
  #next-countdown:not([hidden]) { min-width: 1.5rem; padding: 0; }
  #skip-segment { bottom: calc(var(--controls-height, 100px) + 3.6rem); }
  #stage:has(.controls.idle) #skip-segment { bottom: 4.6rem; }
}
</style>
