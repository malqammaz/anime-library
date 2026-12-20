import { createEpisodeProgress } from './episodeProgress.js';
import { cacheProgress, readCachedProgress, formatTime } from './progressSummary.js';
import { mountPlayerExtras } from './playerExtras.js';
import { createAutoAdvance } from './autoAdvance.js';
import { readPreferences, updatePreferences, syncPreferences, subscribePreferences, speeds } from '../utils/preferences.js';

export function mountVideoPlayer() {
  const $ = (id) => document.getElementById(id);
  const video = document.querySelector('video');
  const controls = document.querySelector('.controls');
  const params = new URLSearchParams(location.search);
  const asset = params.get('asset') ?? '';
  const progress = createEpisodeProgress((key, record) => {
    cacheProgress({ ...readCachedProgress(), [key]: record });
    if (window.parent !== window)
      window.parent.postMessage({ type: 'playback-progress-saved', key, record }, location.origin);
  });
  function setTitle(title) {
    $('player-title').textContent = typeof title === 'string' ? title : '';
    $('player-title').hidden = !$('player-title').textContent;
  }
  setTitle(params.get('title'));
  let currentProgressKey = params.get('progress');
  let alternatives=[], recoveryTimer, attempts=0, resumeAt=0;
  function choices(data) {
    alternatives=[...new Set((data?.alternatives||[]).filter(url=>
      /^https:\/\/[^/]+\/.*\.(?:mp4|webm|m4v|mov)(?:[?#].*)?$/i.test(url)))];
  }
  let loadingVideo = true;
  let lastSaveAt = 0;
  let loadToken = 0;
  let canAdvance = params.get('next') === '1' && window.parent !== window;
  const nextButton = $('next');
  const countdown = $('next-countdown');
  const autoAdvance = createAutoAdvance({
    eligible: () =>
      !loadingVideo &&
      !nextButton.hidden &&
      !nextButton.disabled &&
      (!video.paused || video.ended) &&
      !video.seeking,
    visible: () => !nextButton.hidden,
    countdown,
    advance: () => nextButton.click(),
    seconds: () => readPreferences().countdown,
    enabled: () => readPreferences().autoAdvance,
    now: () => performance.now(),
    schedule: setInterval,
    cancelTimer: clearInterval,
  });
  const send = (type, data = {}) => window.parent.postMessage({ type, ...data }, location.origin);
  function update() {
    const duration = Number.isFinite(video.duration) ? video.duration : 0;
    $('seek').max = Math.ceil(duration);
    $('seek').value = Math.floor(video.currentTime);
    $('seek').style.setProperty(
      '--played',
      (duration ? Math.min(100, (video.currentTime / duration) * 100) : 0) + '%',
    );
    $('seek').disabled = duration <= 0;
    $('time').textContent = formatTime(video.currentTime) + ' / ' + formatTime(duration);
    $('seek').setAttribute('aria-valuetext', formatTime(video.currentTime));
    $('play').setAttribute('aria-pressed', String(!video.paused));
    $('play').title = video.paused ? 'تشغيل' : 'إيقاف مؤقت';
    $('play').setAttribute('aria-label', $('play').title);
    const remaining = duration - video.currentTime;
    const hideNext =
      loadingVideo || !canAdvance || Boolean(video.error) || duration <= 0 || remaining > 90;
    if (hideNext && document.activeElement === $('next')) $('play').focus();
    nextButton.hidden = hideNext;
    autoAdvance.update();
  }
  function seek(time) {
    if (Number.isFinite(video.duration))
      video.currentTime = Math.min(video.duration, Math.max(0, time));
  }
  $('seek').oninput = (event) => seek(Number(event.target.value));
  $('backward').onclick = () => seek(video.currentTime - 10);
  $('forward').onclick = () => seek(video.currentTime + 10);
  $('restart').onclick = () => seek(0);
  $('mute').onclick = () => {
    video.muted = !video.muted;
    if (!video.muted && video.volume === 0) video.volume = 0.5;
    updatePreferences({ volume: video.volume, muted: video.muted });
  };
  $('volume').oninput = (event) => {
    video.volume = Number(event.target.value);
    video.muted = video.volume === 0;
  };
  $('volume').onchange = () => updatePreferences({ volume: video.volume, muted: video.muted });
  const initialPreferences = readPreferences();
  video.volume = initialPreferences.volume;
  video.muted = initialPreferences.muted;
  video.playbackRate = initialPreferences.speed;
  $('speed').onclick = () => {
    video.playbackRate = speeds[(speeds.indexOf(video.playbackRate) + 1) % speeds.length];
    updatePreferences({ speed: video.playbackRate });
  };
  function updateAudio() {
    const muted = video.muted || video.volume === 0;
    $('mute').setAttribute('aria-pressed', String(muted));
    $('mute').setAttribute('aria-label', muted ? 'تشغيل الصوت' : 'كتم الصوت');
    $('mute').title = muted ? 'تشغيل الصوت' : 'كتم الصوت';
    $('volume').value = muted ? 0 : video.volume;
    $('speed').textContent = video.playbackRate + '×';
    $('speed').setAttribute('aria-label', 'سرعة التشغيل ' + video.playbackRate + '×');

  }
  video.addEventListener('volumechange', updateAudio);
  video.addEventListener('ratechange', updateAudio);
  updateAudio();
  const applySharedPreferences = (value) => {
    video.volume = value.volume;
    video.muted = value.muted;
    video.playbackRate = value.speed;
    updateAudio();
    autoAdvance.update();
  };
  const unsubscribePreferences = subscribePreferences(applySharedPreferences);
  window.addEventListener('pagehide', unsubscribePreferences);
  void syncPreferences();
  for (const event of ['waiting', 'stalled', 'seeking'])
    video.addEventListener(event, () => {
      $('buffering').hidden = false;
    });
  for (const event of ['canplay', 'playing', 'seeked', 'pause', 'ended', 'error'])
    video.addEventListener(event, () => {
      $('buffering').hidden = true;
    });
  let hideTimer;
  function showControls() {
    clearTimeout(hideTimer);
    if (controls.classList.contains('idle')) send('player-controls-active');
    controls.classList.remove('idle');
    stage.classList.remove('cursor-idle');
    if (!video.paused && !video.ended) {
      hideTimer = setTimeout(() => {
        if (document.querySelector('.player-panel:not([hidden])')) return;
        if (controls.contains(document.activeElement)) $('stage').focus({ preventScroll: true });
        controls.classList.add('idle');
        stage.classList.add('cursor-idle');
        send('player-controls-idle');
      }, 4000);
    }
  }
  const stage = $('stage');
  const extras = mountPlayerExtras({ video, stage, seek, send, document, window });
  stage.addEventListener('pointermove', autoAdvance.cancelVisible);
  stage.addEventListener('pointerdown', autoAdvance.cancelVisible);
  for (const interaction of ['pointermove', 'pointerdown', 'focusin', 'input']) {
    stage.addEventListener(interaction, showControls);
  }
  video.addEventListener('click', () => {
    stage.focus({ preventScroll: true });
    showControls();
  });
  for (const event of ['playing', 'pause', 'ended', 'waiting', 'error'])
    video.addEventListener(event, showControls);
  $('play').onclick = () => {
    if(video.error){userPaused=false;attempts=0;recover();return;}
    if (!video.paused) video.pause();
    else
      video
        .play()
        .then(() => {
          $('status').textContent = '';
        })
        .catch(() => {
          $('status').textContent = 'تعذّر بدء التشغيل.';
        });
  };
  $('full').hidden = !document.fullscreenEnabled;
  $('full').onclick = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await $('stage').requestFullscreen();
    } catch {
      $('status').textContent = 'تعذّر فتح ملء الشاشة.';
    }
  };
  document.addEventListener('fullscreenchange', () => {
    $('full').setAttribute('aria-pressed', String(Boolean(document.fullscreenElement)));
    $('full').title = document.fullscreenElement ? 'خروج من ملء الشاشة' : 'ملء الشاشة';
    $('full').setAttribute('aria-label', $('full').title);
  });
  nextButton.onclick = () => {
    autoAdvance.cancel();
    nextButton.disabled = true;
    $('status').textContent = 'جارٍ حفظ المشاهدة…';
    send('next-episode-request');
  };
  window.addEventListener('message', (event) => {
    if (event.origin !== location.origin || event.source !== window.parent) return;
    if (event.data?.type === 'player-configuration') {
      choices(event.data);
      extras.configure(event.data);
      return;
    }
    if (event.data?.type === 'show-player-controls') {
      showControls();
      return;
    }
    if (event.data?.type === 'play-next-episode') {
      autoAdvance.reset();
      canAdvance = event.data.next === true;
      $('next').disabled = false;
      $('next').hidden = true;
      $('status').textContent = '';
      $('play').focus();
      setTitle(event.data.title);
      choices(event.data.configuration);
      extras.configure(event.data.configuration || {});
      savePosition();
      void loadVideo(event.data.asset, event.data.progress);
      return;
    }
    if (event.data?.type !== 'next-episode-error') return;
    $('next').disabled = false;
    $('next').focus();
    $('status').textContent = 'تعذّر الانتقال إلى الحلقة التالية. حاول مجددًا.';
  });
  document.addEventListener('keydown', (event) => {
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
    autoAdvance.cancelVisible();
    showControls();
    const current = document.activeElement;
    if (current?.closest?.('.player-panel')) return;
    if (current === $('volume') && event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
    if (event.code === 'Space' && current?.tagName === 'BUTTON' && current !== $('play')) return;
    if (['Enter', 'MediaPlayPause'].includes(event.key) && current === stage) {
      if (!event.repeat) $('play').click();
    } else if (event.code === 'Space') {
      if (!event.repeat) $('play').click();
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      seek(video.currentTime + (event.key === 'ArrowRight' ? 5 : -5));
    } else if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
      const options = [
        $('seek'),
        $('backward'),
        $('play'),
        $('forward'),
        $('mute'),
        $('episodes'),
        $('player-settings'),
        $('full'),
        $('skip-segment'),
        $('next'),
      ].filter((control) => control && !control.disabled && !control.hidden);
      const index = options.indexOf(current);
      const offset = event.key === 'ArrowUp' ? -1 : 1;
      (index < 0 ? $('play') : options[(index + offset + options.length) % options.length])?.focus();
    } else return;
    event.preventDefault();
  });
  for (const event of [
    'timeupdate',
    'durationchange',
    'play',
    'pause',
    'volumechange',
    'seeking',
    'seeked',
    'ended',
    'error',
  ]) {
    video.addEventListener(event, update);
  }
  let retryEvents;
  let pendingResume = false;
  let userPaused = false;
  video.addEventListener('pause', () => {
    if (!loadingVideo && !video.error && !video.ended) {
      userPaused = true;
      pendingResume = false;
    }
  });
  video.addEventListener('play', () => { userPaused = false; });
  function recover() {
    clearTimeout(recoveryTimer);
    if (!video.src || !video.error) return;
    if (window.navigator?.onLine===false) {
      $('status').textContent='بانتظار عودة الإنترنت…';
      return;
    }
    const token=loadToken;
    const original=video.src;
    alternatives=alternatives.filter(url=>url!==original);
    if (attempts>=2 && !alternatives.length) {
      $('status').textContent='تعذّر تشغيل الحلقة. اضغط تشغيل لإعادة المحاولة.';
      return;
    }
    $('status').textContent='جارٍ استعادة التشغيل…';
    recoveryTimer=setTimeout(()=>{
      if(token!==loadToken || !video.error) return;
      attempts++;
      const next=attempts>=2 && alternatives.length ? alternatives.shift() : original;
      loadingVideo=true;
      pendingResume=false;
      retryEvents?.abort();
      retryEvents=new AbortController();
      video.addEventListener('loadedmetadata',()=>{
        if(token!==loadToken) return;
        if(resumeAt>0 && resumeAt<video.duration) video.currentTime=resumeAt;
        loadingVideo=false;
        $('status').textContent='';
        if (!userPaused) video.play().catch(()=>{$('status').textContent='اضغط تشغيل';});
      },{once:true,signal:retryEvents.signal});
      video.src=next;
    },attempts===0?1000:2500);
  }
  video.addEventListener('error',recover);
  video.addEventListener('timeupdate',()=>{if(!loadingVideo && !video.error) resumeAt=video.currentTime;});
  window.addEventListener('online',()=>{if(video.error){attempts=0;recover();}});
  controls.hidden = false;
  video.controls = false;
  update();
  stage.focus();
  window.addEventListener('offline', () => {
    pendingResume = !video.paused && !video.ended;
    savePosition();
  });
  window.addEventListener('online', () => {
    if (pendingResume && !userPaused && !video.error && !video.ended) {
      pendingResume = false;
      video.play().catch(() => { $('status').textContent = 'اضغط تشغيل لاستئناف الحلقة'; });
    }
  });
  function savePosition() {
    if (!loadingVideo && video.readyState >= 1) progress.save(video.currentTime, video.duration);
  }

  video.addEventListener('timeupdate', () => {
    if (performance.now() - lastSaveAt < 10_000) return;
    lastSaveAt = performance.now();
    savePosition();
  });
  for (const event of ['pause', 'seeked', 'ended']) video.addEventListener(event, savePosition);
  video.addEventListener('ended', () => {
    if (!loadingVideo && currentProgressKey && window.parent !== window)
      window.parent.postMessage(
        { type: 'episode-finished', key: currentProgressKey },
        location.origin,
      );
  });
  window.addEventListener('pagehide', savePosition);
  window.addEventListener('online', () => progress.retry?.());
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') savePosition();
  });

  async function loadVideo(asset, key) {
    clearTimeout(recoveryTimer);
    retryEvents?.abort();
    pendingResume = false;
    userPaused = false;
    attempts=0;
    const token = ++loadToken;
    loadingVideo = true;
    update();
    video.pause();
    $('buffering').hidden = false;
    if (!/^episode-[a-f0-9]{64}\.(?:mp4|mkv|webm|mov|m4v|avi)$/.test(asset)) {
      $('buffering').hidden = true;
      $('status').textContent = 'تعذّر تشغيل هذه الحلقة في المتصفح.';
      return;
    }

    currentProgressKey = key;
    const saved = await progress.open(key);
    if (token !== loadToken) return;
    resumeAt=saved||0;
    video.addEventListener(
      'loadedmetadata',
      () => {
        if (token !== loadToken) return;
        if (saved > 0 && saved < video.duration - 3) video.currentTime = saved;
        loadingVideo = false;
        $('buffering').hidden = true;
        lastSaveAt = performance.now();
        update();
        video.play().catch(() => {
          $('status').textContent = 'اضغط تشغيل لبدء الحلقة.';
        });
      },
      { once: true },
    );
    video.src =
      'https://github.com/malqammaz/anime-library/releases/download/episode-videos/' + asset;
  }
  video.autoplay = false;
  void loadVideo(asset, params.get('progress'));
  if (window.parent !== window) send('player-ready');
}
