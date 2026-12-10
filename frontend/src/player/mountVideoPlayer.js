import {createEpisodeProgress} from './episodeProgress.js';
import {cacheProgress,readCachedProgress} from './progressSummary.js';

export function mountVideoPlayer() {
  const $ = id => document.getElementById(id);
  const video = document.querySelector('video');
  const controls = document.querySelector('.controls');
  const params = new URLSearchParams(location.search);
  const asset = params.get('asset') ?? '';
  const progress = createEpisodeProgress((key, record) => {
    cacheProgress({...readCachedProgress(), [key]:record});
    if (window.parent !== window) window.parent.postMessage({type:'playback-progress-saved',key,record}, location.origin);
  });
  function setTitle(title) {
    $('player-title').textContent = typeof title === 'string' ? title : '';
    $('player-title').hidden = !$('player-title').textContent;
  }
  setTitle(params.get('title'));
  let currentProgressKey=params.get('progress');
  let loadingVideo = true;
  let lastSaveAt = 0;
  let loadToken = 0;
  let canAdvance = params.get('next') === '1' && window.parent !== window;
  const nextButton = $('next');
  const countdown = $('next-countdown');
  let advanceTimer;
  let autoAdvanceCancelled = false;

  function stopCountdown() {
    clearInterval(advanceTimer);
    advanceTimer = undefined;
    countdown.hidden = true;
  }

  function cancelAutoAdvance() {
    if (nextButton.hidden) return;
    autoAdvanceCancelled = true;
    stopCountdown();
  }

  function cancelVisibleCountdown() {
    if (advanceTimer === undefined || countdown.hidden) return;
    cancelAutoAdvance();
  }

  function canCountDown() {
    return !loadingVideo && !nextButton.hidden && !nextButton.disabled &&
      !autoAdvanceCancelled && (!video.paused || video.ended) && !video.seeking;
  }

  function updateCountdown() {
    if (!canCountDown()) {
      stopCountdown();
      return;
    }
    if (advanceTimer !== undefined) return;
    const deadline = performance.now() + 10_000;
    countdown.textContent = '10';
    countdown.hidden = false;
    advanceTimer = setInterval(() => {
      const seconds = Math.ceil((deadline - performance.now()) / 1000);
      if (seconds > 0) countdown.textContent = String(seconds);
      else if (canCountDown()) nextButton.click();
      else stopCountdown();
    }, 200);
  }

  const send = type => window.parent.postMessage({type}, location.origin);
  function timeFormat(seconds) {
    const total = Math.max(0, Math.floor(seconds));
    const hours = Math.floor(total / 3600);
    const minutes = Math.floor(total / 60) % 60;
    const remainder = String(total % 60).padStart(2, '0');
    return hours ? `${hours}:${String(minutes).padStart(2, '0')}:${remainder}` : `${minutes}:${remainder}`;
  }
  function update() {
    const duration = Number.isFinite(video.duration) ? video.duration : 0;
    $('seek').max = Math.ceil(duration);
    $('seek').value = Math.floor(video.currentTime);
    $('seek').style.setProperty('--played', (duration ? Math.min(100, video.currentTime / duration * 100) : 0) + '%');
    $('seek').disabled = duration <= 0;
    $('time').textContent = timeFormat(video.currentTime) + ' / ' + timeFormat(duration);
    $('seek').setAttribute('aria-valuetext', timeFormat(video.currentTime));
    $('play').setAttribute('aria-pressed', String(!video.paused));
    $('play').title = video.paused ? 'تشغيل' : 'إيقاف مؤقت';
    $('play').setAttribute('aria-label', $('play').title);
    const remaining = duration - video.currentTime;
    const hideNext = loadingVideo || !canAdvance || Boolean(video.error) || duration <= 0 || remaining > 90;
    if (hideNext && document.activeElement === $('next')) $('play').focus();
    nextButton.hidden = hideNext;
    updateCountdown();
  }
  function seek(time) {
    if (Number.isFinite(video.duration)) video.currentTime = Math.min(video.duration, Math.max(0, time));
  }
  $('seek').oninput = event => seek(Number(event.target.value));
  $('backward').onclick = () => seek(video.currentTime - 10);
  $('forward').onclick = () => seek(video.currentTime + 10);
  $('restart').onclick = () => seek(0);
  $('mute').onclick = () => { video.muted = !video.muted; if (!video.muted && video.volume === 0) video.volume = .5; };
  $('volume').oninput = event => { video.volume = Number(event.target.value); video.muted = video.volume === 0; };
  const speeds = [.75,1,1.25,1.5,2];
  $('speed').onclick = () => { video.playbackRate = speeds[(speeds.indexOf(video.playbackRate) + 1) % speeds.length]; };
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
  for (const event of ['waiting','stalled','seeking']) video.addEventListener(event, () => { $('buffering').hidden = false; });
  for (const event of ['canplay','playing','seeked','pause','ended','error']) video.addEventListener(event, () => { $('buffering').hidden = true; });
  let hideTimer;
  function showControls() {
    clearTimeout(hideTimer);
    if (controls.classList.contains('idle')) send('player-controls-active');
    controls.classList.remove('idle');
    stage.classList.remove('cursor-idle');
    if (!video.paused && !video.ended) {
      hideTimer = setTimeout(() => {
        if (controls.contains(document.activeElement)) $('stage').focus({preventScroll: true});
        controls.classList.add('idle');
        stage.classList.add('cursor-idle');
        send('player-controls-idle');
      }, 4000);
    }
  }
  const stage = $('stage');
  stage.addEventListener('pointermove', cancelVisibleCountdown);
  stage.addEventListener('pointerdown', cancelVisibleCountdown);
  for (const interaction of ['pointermove', 'pointerdown', 'focusin', 'input']) {
    stage.addEventListener(interaction, showControls);
  }
  video.addEventListener('click', () => {
    stage.focus({preventScroll: true});
    showControls();
  });
  for (const event of ['playing', 'pause', 'ended', 'waiting', 'error']) video.addEventListener(event, showControls);
  $('play').onclick = () => {
    if (!video.paused) video.pause();
    else video.play().then(() => { $('status').textContent = ''; }).catch(() => { $('status').textContent = 'تعذّر بدء التشغيل.'; });
  };
  $('full').hidden = !document.fullscreenEnabled;
  $('full').onclick = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await $('stage').requestFullscreen();
    } catch { $('status').textContent = 'تعذّر فتح ملء الشاشة.'; }
  };
  document.addEventListener('fullscreenchange', () => {
    $('full').setAttribute('aria-pressed', String(Boolean(document.fullscreenElement)));
    $('full').title = document.fullscreenElement ? 'خروج من ملء الشاشة' : 'ملء الشاشة';
    $('full').setAttribute('aria-label', $('full').title);
  });
  nextButton.onclick = () => {
    cancelAutoAdvance();
    nextButton.disabled = true;
    $('status').textContent = 'جارٍ حفظ المشاهدة…';
    send('next-episode-request');
  };
  window.addEventListener('message', event => {
    if (event.origin !== location.origin || event.source !== window.parent) return;
    if (event.data?.type === 'show-player-controls') { showControls(); return; }
    if (event.data?.type === 'play-next-episode') {
      stopCountdown();
      autoAdvanceCancelled = false;
      canAdvance = event.data.next === true;
      $('next').disabled = false;
      $('next').hidden = true;
      $('status').textContent = '';
      $('play').focus();
      setTitle(event.data.title);
      savePosition();
      void loadVideo(event.data.asset, event.data.progress);
      return;
    }
    if (event.data?.type !== 'next-episode-error') return;
    $('next').disabled = false;
    $('next').focus();
    $('status').textContent = 'تعذّر حفظ المشاهدة. حاول مجددًا.';
  });
  document.addEventListener('keydown', event => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    cancelVisibleCountdown();
    showControls();
    const current = document.activeElement;
    if (current === $('volume') && event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
    if (event.code === 'Space' && current?.tagName === 'BUTTON' && current !== $('play')) return;
    if (event.code === 'Space') {
      if (!event.repeat) $('play').click();
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      seek(video.currentTime + (event.key === 'ArrowRight' ? 5 : -5));
    } else if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
      const options = [$('seek'), $('backward'), $('play'), $('forward'), $('mute'), $('volume'), $('speed'), $('restart'), $('full'), $('next')].filter(control => !control.disabled && !control.hidden);
      const index = options.indexOf(current);
      const offset = event.key === 'ArrowUp' ? -1 : 1;
      (index < 0 ? $('play') : options[index + offset])?.focus();
    } else return;
    event.preventDefault();
  });
  for (const event of ['timeupdate', 'durationchange', 'play', 'pause', 'volumechange', 'seeking', 'seeked', 'ended', 'error']) {
    video.addEventListener(event, update);
  }
  video.addEventListener('error', () => { $('status').textContent = 'تعذّر تشغيل هذه الحلقة في المتصفح.'; });
  controls.hidden = false;
  video.controls = false;
  update();
  stage.focus();
  function savePosition() {
    if (!loadingVideo && video.readyState >= 1) progress.save(video.currentTime, video.duration);
  }

  video.addEventListener('timeupdate', () => {
    if (performance.now() - lastSaveAt < 10_000) return;
    lastSaveAt = performance.now();
    savePosition();
  });
  for (const event of ['pause', 'seeked', 'ended']) video.addEventListener(event, savePosition);
  video.addEventListener('ended',()=>{if(!loadingVideo&&currentProgressKey&&window.parent!==window)window.parent.postMessage({type:'episode-finished',key:currentProgressKey},location.origin);});
  window.addEventListener('pagehide', savePosition);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') savePosition();
  });

  async function loadVideo(asset, key) {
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

    currentProgressKey=key;
    const saved = await progress.open(key);
    if (token !== loadToken) return;
    video.addEventListener('loadedmetadata', () => {
      if (token !== loadToken) return;
      if (saved > 0 && saved < video.duration - 3) video.currentTime = saved;
      loadingVideo = false;
      $('buffering').hidden = true;
      lastSaveAt = performance.now();
      update();
      video.play().catch(() => { $('status').textContent = 'اضغط تشغيل لبدء الحلقة.'; });
    }, {once: true});
    video.src = 'https://github.com/malqammaz/anime-library/releases/download/episode-videos/' + asset;
  }
  video.autoplay = false;
  void loadVideo(asset, params.get('progress'));
}
