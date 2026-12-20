export function bindVideoGestures(video, seek, window) {
  let lastTap = 0,
    lastSide = 0;
  let hold, previousSpeed, start, ignoreTap = false;
  function release() {
    start = undefined;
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
    ignoreTap = false;
    start = { x: event.clientX, y: event.clientY };
    video.setPointerCapture?.(event.pointerId);
    hold = setTimeout(() => {
      ignoreTap = true;
      previousSpeed = video.playbackRate;
      video.playbackRate = 2;
    }, 450);
  });
  video.addEventListener('pointermove', event => {
    if (start && Math.hypot(event.clientX - start.x, event.clientY - start.y) > 15) {
      ignoreTap = true;
      lastTap = 0;
      release();
    }
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture', 'pause', 'emptied'])
    video.addEventListener(type, release);
  window.addEventListener('blur', release);
  video.addEventListener('pointercancel', () => { ignoreTap = false; lastTap = 0; });
  // Touch-only double-tap, with separate left/right tap zones.
  video.addEventListener('pointerup', (event) => {
    if (event.pointerType !== 'touch' || ignoreTap) return;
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
