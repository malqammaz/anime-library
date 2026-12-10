import {createEpisodeProgress} from './episodeProgress.js';

export function mountVideoPlayer() {
  const $ = id => document.getElementById(id);
  const video = document.querySelector('video');
  const controls = document.querySelector('.controls');
  const params = new URLSearchParams(location.search);
  const asset = params.get('asset') ?? '';
  const progress = createEpisodeProgress();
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

  function cancelRunningCountdown() {
    if (advanceTimer !== undefined) cancelAutoAdvance();
  }

  function updateCountdown() {
    if (nextButton.hidden || nextButton.disabled || autoAdvanceCancelled || (video.paused && !video.ended) || video.seeking) {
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
      else {
        stopCountdown();
        if ((!video.paused || video.ended) && !video.seeking && !nextButton.hidden && !nextButton.disabled && !autoAdvanceCancelled) nextButton.click();
      }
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
    if (hideNext) {
      autoAdvanceCancelled = false;
      if (document.activeElement === nextButton) $('play').focus();
    }
    nextButton.hidden = hideNext;
    updateCountdown();
  }
  function seek(time) {
    if (Number.isFinite(video.duration)) video.currentTime = Math.min(video.duration, Math.max(0, time));
  }
  $('seek').oninput = event => seek(Number(event.target.value));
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
  stage.addEventListener('pointermove', cancelRunningCountdown);
  stage.addEventListener('pointerdown', cancelRunningCountdown);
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
    cancelRunningCountdown();
    showControls();
    const current = document.activeElement;
    if (event.code === 'Space') {
      if (!event.repeat) $('play').click();
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      seek(video.currentTime + (event.key === 'ArrowRight' ? 5 : -5));
    } else if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
      const options = [$('seek'), $('play'), $('full'), $('next')].filter(control => !control.disabled && !control.hidden);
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
    if (!loadingVideo && video.readyState >= 1) progress.save(video.currentTime);
  }

  video.addEventListener('timeupdate', () => {
    if (performance.now() - lastSaveAt < 10_000) return;
    lastSaveAt = performance.now();
    savePosition();
  });
  for (const event of ['pause', 'seeked', 'ended']) video.addEventListener(event, savePosition);
  window.addEventListener('pagehide', savePosition);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') savePosition();
  });

  async function loadVideo(asset, key) {
    const token = ++loadToken;
    loadingVideo = true;
    update();
    video.pause();
    if (!/^episode-[a-f0-9]{64}\.(?:mp4|mkv|webm|mov|m4v|avi)$/.test(asset)) {
      $('status').textContent = 'تعذّر تشغيل هذه الحلقة في المتصفح.';
      return;
    }

    const saved = await progress.open(key);
    if (token !== loadToken) return;
    video.addEventListener('loadedmetadata', () => {
      if (token !== loadToken) return;
      if (saved > 0 && saved < video.duration - 3) video.currentTime = saved;
      loadingVideo = false;
      lastSaveAt = performance.now();
      update();
      video.play().catch(() => { $('status').textContent = 'اضغط تشغيل لبدء الحلقة.'; });
    }, {once: true});
    video.src = 'https://github.com/malqammaz/anime-library/releases/download/episode-videos/' + asset;
  }
  video.autoplay = false;
  void loadVideo(asset, params.get('progress'));
}
