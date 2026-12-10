// Timer lifetime is independent of the DOM and of the media loading logic.
export function createAutoAdvance({
  eligible,
  visible,
  countdown,
  advance,
  seconds = () => 10,
  enabled = () => true,
  now = () => performance.now(),
  schedule = setInterval,
  cancelTimer = clearInterval,
}) {
  let timer,
    cancelled = false;
  function stop() {
    if (timer !== undefined) cancelTimer(timer);
    timer = undefined;
    countdown.hidden = true;
  }
  function cancel() {
    if (!visible()) return;
    cancelled = true;
    stop();
  }
  function cancelVisible() {
    if (timer !== undefined && !countdown.hidden) cancel();
  }
  function update() {
    if (cancelled || !enabled() || !eligible()) {
      stop();
      return;
    }
    if (timer !== undefined) return;
    const delay = seconds(),
      deadline = now() + delay * 1000;
    countdown.textContent = String(delay);
    countdown.hidden = false;
    timer = schedule(() => {
      if (cancelled || !enabled() || !eligible()) {
        stop();
        return;
      }
      const remaining = Math.ceil((deadline - now()) / 1000);
      if (remaining > 0) countdown.textContent = String(remaining);
      else {
        stop();
        advance();
      }
    }, 200);
  }
  function reset() {
    stop();
    cancelled = false;
  }
  return { update, cancel, cancelVisible, reset, stop };
}
