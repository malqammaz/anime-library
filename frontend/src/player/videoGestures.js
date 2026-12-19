export function bindVideoGestures(video, seek, window) {
  let lastTap = 0,
    lastSide = 0;
  let hold, previousSpeed;
  function release() {
    clearTimeout(hold);
    if (previousSpeed !== undefined) {
      video.playbackRate = previousSpeed;
      previousSpeed = undefined;
      lastTap = 0;
    }
  }
  video.addEventListener('pointerdown', (event) => {
    if (!event.isPrimary || event.button !== 0 || video.paused) return;
    release();
    video.setPointerCapture?.(event.pointerId);
    hold = setTimeout(() => {
      previousSpeed = video.playbackRate;
      video.playbackRate = 2;
    }, 450);
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture', 'pause', 'emptied'])
    video.addEventListener(type, release);
  window.addEventListener('blur', release);
  // Touch-only double-tap, with separate left/right tap zones.
  video.addEventListener('pointerup', (event) => {
    if (event.pointerType !== 'touch') return;
    const rect = video.getBoundingClientRect(),
      fraction = (event.clientX - rect.left) / rect.width;
    const side = fraction < 0.4 ? -1 : fraction > 0.6 ? 1 : 0;
    const now = Date.now();
    if (side && side === lastSide && now - lastTap < 350) {
      seek(video.currentTime + side * 10);
      lastTap = 0;
      lastSide = 0;
    } else {
      lastTap = now;
      lastSide = side;
    }
  });
}
