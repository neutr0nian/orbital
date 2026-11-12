/** Animate document scrolling with a predictable duration and allow user interruption. */
export function scrollToElement(
  target: HTMLElement,
  { duration = 1800, offset = 32 } = {},
) {
  const start = window.scrollY;
  const end = Math.max(
    0,
    Math.min(
      start + target.getBoundingClientRect().top - offset,
      document.documentElement.scrollHeight - window.innerHeight,
    ),
  );
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    window.scrollTo({ top: end, behavior: "instant" });
    return () => {};
  }
  let frame = 0;
  let started: number | undefined;
  const events = ["wheel", "touchstart", "pointerdown", "keydown"] as const;
  function cancel() {
    window.cancelAnimationFrame(frame);
    events.forEach((event) => window.removeEventListener(event, cancel));
  }
  function tick(now: number) {
    started ??= now;
    const progress = Math.min((now - started) / duration, 1);
    const eased = (1 - Math.cos(Math.PI * progress)) / 2;
    window.scrollTo({
      top: start + (end - start) * eased,
      behavior: "instant",
    });
    if (progress < 1) frame = window.requestAnimationFrame(tick);
    else cancel();
  }
  events.forEach((event) =>
    window.addEventListener(event, cancel, { passive: true }),
  );
  frame = window.requestAnimationFrame(tick);
  return cancel;
}
