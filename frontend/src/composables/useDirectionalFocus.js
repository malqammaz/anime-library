export function moveFocus(event) {
  const directions = {
    ArrowLeft: [-1, 0],
    ArrowRight: [1, 0],
    ArrowUp: [0, -1],
    ArrowDown: [0, 1],
  };
  const vector = directions[event.key];
  if (!vector || event.defaultPrevented || !event.target.matches?.('[data-tv]:not(input):not(select)'))
    return;
  const origin = event.target.getBoundingClientRect();
  const [x, y] = vector;
  let best;
  let score = Infinity;
  for (const node of document.querySelectorAll('[data-tv]')) {
    if (node === event.target || node.disabled || !node.getClientRects().length) continue;
    const rect = node.getBoundingClientRect();
    const dx = rect.left + rect.width / 2 - origin.left - origin.width / 2;
    const dy = rect.top + rect.height / 2 - origin.top - origin.height / 2;
    const forward = dx * x + dy * y;
    const across = Math.abs(dx * y + dy * x);
    if (forward <= 0 || across > forward) continue;
    const distance = forward + 2 * across;
    if (distance < score) {
      best = node;
      score = distance;
    }
  }
  if (best) {
    event.preventDefault();
    best.focus({ preventScroll: true });
    best.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
}
