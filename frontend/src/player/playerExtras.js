import { formatTime } from './progressSummary.js';
import { readPreferences, updatePreferences } from '../utils/preferences.js';

export function mountPlayerExtras({
  video,
  stage,
  seek,
  send,
  document = globalThis.document,
  window = globalThis.window,
}) {
  const $ = (id) => document.getElementById(id);
  const timeline = $('timeline-preview'),
    pip = $('pip'),
    picker = $('episode-picker'),
    list = $('episode-options'),
    pickerToggle = $('episodes'),
    skip = $('skip-segment');
  const marker = $('segment-status');
  const menu = $('player-settings-panel'), menuToggle = $('player-settings');
  const editor = $('segment-editor');
  function setMenu(open, focus = true) {
    if (!menu || !menuToggle) return;
    menu.hidden = !open;
    menuToggle.setAttribute('aria-expanded', String(open));
    if (open) {
      if (picker) picker.hidden = true;
      if (editor) editor.hidden = true;
      if (focus) menu.querySelector('#close-player-settings')?.focus();
    } else if (focus) menuToggle.focus();
  }
  if (menuToggle) menuToggle.onclick = () => setMenu(menu.hidden);
  if ($('close-player-settings')) $('close-player-settings').onclick = () => setMenu(false);
  if (typeof ResizeObserver !== 'undefined') {
    const controls = document.querySelector('.controls');
    if (controls) new ResizeObserver(() => stage.style.setProperty('--controls-height', controls.offsetHeight + 'px')).observe(controls);
  }
  let key,
    segments = [],
    thumbnails = [],
    draft = null,
    lastTap = 0,
    lastSide = 0;
  function configure(data = {}) {
    key = data.key || key;
    segments = Array.isArray(data.segments) ? data.segments : [];
    thumbnails = Array.isArray(data.thumbnails) ? data.thumbnails : [];
    draft = null;
    renderSegments();
    if (list && Array.isArray(data.episodes)) {
      list.replaceChildren();
      for (const entry of data.episodes) {
        const option = document.createElement('button');
        option.type = 'button';
        option.textContent = entry.title;
        option.className = 'episode-option';
        if (entry.current) option.setAttribute('aria-current', 'true');
        option.addEventListener('click', () => {
          picker.hidden = true;
          send('episode-select-request', { position: entry.position });
        });
        list.append(option);
      }
    }
    if (pickerToggle) pickerToggle.hidden = !list?.children.length;
    if (picker) picker.hidden = true;
    if (editor) editor.hidden = true;
    setMenu(false, false);
  }
  function ranges() {
    const custom = key ? readPreferences().segments[key] : null;
    return custom?.length ? custom : segments;
  }
  function renderSegments() {
    if (!skip) return;
    const active = ranges().find(
      (s) => video.currentTime >= s.start && video.currentTime < s.end && s.end <= video.duration,
    );
    skip.hidden = !active;
    if (active) {
      skip.textContent = active.kind === 'intro' ? 'تخطّي المقدمة' : 'تخطّي النهاية';
      skip.onclick = () => seek(active.end);
    }
    if (marker)
      marker.textContent = draft
        ? 'تم تحديد البداية عند ' + formatTime(draft.start)
        : 'حدّد بداية ونهاية المقطع عند موضع التشغيل.';
  }
  if (timeline) {
    const slider = $('seek');
    slider.addEventListener('pointermove', (event) => {
      if (!Number.isFinite(video.duration) || video.duration <= 0) return;
      const rect = slider.getBoundingClientRect(),
        fraction = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
      const time = fraction * video.duration;

      $('timeline-time').textContent = formatTime(time);
      const img = $('timeline-image');
      const cue = thumbnails.find((t) => time >= t.start && time < t.end);
      if (cue) {
        img.src = cue.url;
        img.hidden = false;
      } else img.hidden = true;
      timeline.hidden = false;
      // Measure the actual tooltip, including any thumbnail, and keep it inside the track.
      const track = timeline.parentElement.getBoundingClientRect();
      const half = timeline.offsetWidth / 2;
      const center = rect.left - track.left + fraction * rect.width;
      timeline.style.left = Math.max(half, Math.min(track.width - half, center)) + 'px';
    });
    slider.addEventListener('pointerleave', () => {
      timeline.hidden = true;
    });
  }
  if (pip) {
    pip.hidden = !document.pictureInPictureEnabled || !video.requestPictureInPicture;
    pip.onclick = async () => {
      try {
        if (document.pictureInPictureElement) await document.exitPictureInPicture();
        else await video.requestPictureInPicture();
      } catch {
        $('status').textContent = 'الصورة داخل الصورة غير متاحة.';
      }
    };
  }
  if (pickerToggle)
    pickerToggle.onclick = () => {
      picker.hidden = !picker.hidden;
      if (!picker.hidden) {
        setMenu(false, false);
        if (editor) editor.hidden = true;
        const current = list.querySelector('[aria-current]');
        current?.scrollIntoView({ block: 'nearest' });
        current?.focus();
      }
    };
  if ($('close-episodes'))
    $('close-episodes').onclick = () => {
      picker.hidden = true;
      pickerToggle.focus();
    };
  if ($('segment-start'))
    $('segment-start').onclick = () => {
      draft = { kind: $('segment-kind').value, start: Math.floor(video.currentTime) };
      renderSegments();
    };
  if ($('segment-end'))
    $('segment-end').onclick = () => {
      if (!draft || !key || video.currentTime <= draft.start) {
        if (marker) marker.textContent = 'حدّد البداية أولاً ثم انتقل إلى نهاية المقطع.';
        return;
      }
      const end = Math.min(Math.ceil(video.currentTime), Math.floor(video.duration));
      if (!Number.isFinite(end) || end <= draft.start) return;
      const preferences = readPreferences(),
        saved = ranges().filter((s) => s.kind !== draft.kind);
      updatePreferences({
        segments: { ...preferences.segments, [key]: [...saved, { ...draft, end }] },
      });
      draft = null;
      renderSegments();
    };
  if ($('segment-clear'))
    $('segment-clear').onclick = () => {
      if (key) {
        const preferences = readPreferences();
        const saved = { ...preferences.segments };
        delete saved[key];
        updatePreferences({ segments: saved });
      }
      draft = null;
      renderSegments();
    };
  if ($('segment-settings'))
    $('segment-settings').onclick = () => {
      editor.hidden = false;
      setMenu(false, false);
      if (picker) picker.hidden = true;
      $('segment-kind')?.focus();
    };
  if ($('close-segments'))
    $('close-segments').onclick = () => {
      $('segment-editor').hidden = true;
      setMenu(true);
    };
  document.addEventListener('keydown', (event) => {
    const panel = document.activeElement?.closest?.('.player-panel');
    if (panel && !panel.hidden && document.activeElement?.tagName !== 'SELECT' && ['ArrowUp', 'ArrowDown'].includes(event.key)) {
      const options = [...panel.querySelectorAll('button:not([disabled]), select, input')].filter(node => node.getClientRects().length);
      const index = options.indexOf(document.activeElement);
      const direction = event.key === 'ArrowUp' ? -1 : 1;
      options[Math.max(0, Math.min(options.length - 1, index + direction))]?.focus();
      event.preventDefault();
    }
    if (event.key === 'Escape') {
      if (menu && !menu.hidden) { setMenu(false); event.preventDefault(); return; }
      if (picker && !picker.hidden) {
        picker.hidden = true;
        pickerToggle?.focus();
      }
      if ($('segment-editor') && !$('segment-editor').hidden) {
        $('segment-editor').hidden = true;
        setMenu(true);
      }
    }
  });
  video.addEventListener('timeupdate', renderSegments);
  video.addEventListener('seeked', renderSegments);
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
  return { configure };
}
