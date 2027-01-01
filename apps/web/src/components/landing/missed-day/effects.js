// Everything that moves on the landing page after it loads. The markup is rendered by app/page.tsx; this only changes classes and
// draws the live picture behind it, and it can be started and stopped any number of times.

/** Starts the page. Returns a function that stops all of it. */
export function start(root) {
  const $ = (q, from = root) => from.querySelector(q), $$ = (q, from = root) => [...from.querySelectorAll(q)];
  const stop = new AbortController(), on = (target, type, run, options) => target.addEventListener(type, run, { ...options, signal: stop.signal });
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ---------- the live picture: see ../live. Its code and files load after the page's own text ----------
  const button = $('[data-play]'); let live = null;
  const label = () => { button.textContent = live.ride.paused ? 'Play' : 'Pause'; };
  const begin = (s) => { live = s; $$('[data-job]').forEach((el) => on(el, 'click', () => s.ride.show(+el.dataset.job))); $$('[data-go]').forEach((el) => on(el, 'click', () => s.ride.jump(+el.dataset.go))); };
  if (calm) root.classList.add('flat');
  else import('../live/stage.js').then(async ({ startStory, startPictures }) => {
    if (stop.signal.aborted) return; const s = await startStory(root).catch(() => null); if (stop.signal.aborted) { s?.stop(); return; }
    begin(s || startPictures(root)); if (!s) return; button.hidden = false; label(); on(button, 'click', () => { live.ride.pause(!live.ride.paused); label(); });
  }).catch(() => root.classList.add('flat'));

  // ---------- the menu hides on the way down and during the story, and headings and cards come up as you reach them ----------
  const nav = $('.lp-nav'), day = $('.lp-story'); let lastY = scrollY;
  const scrolled = () => { const y = scrollY; nav.classList.toggle('solid', y > innerHeight * 0.7); if (Math.abs(y - lastY) > 1) { const r = day.getBoundingClientRect(); nav.classList.toggle('away', (y > lastY && y > 24) || (r.top < 2 && r.bottom > innerHeight - 2)); lastY = y; } };
  on(window, 'scroll', scrolled, { passive: true }); on(window, 'resize', scrolled);
  const seen = new IntersectionObserver((list) => list.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); seen.unobserve(e.target); } }), { threshold: 0.25 }); $$('.lp-rise').forEach((el) => seen.observe(el));

  // ---------- for filming: G scrolls the whole page by itself at reading speed, Shift and G plays a short cut of it, H hides
  // the menu and the pause button, and Esc or your own scroll stops ----------
  on(window, 'keydown', (e) => { if (e.metaKey || e.ctrlKey || e.altKey || !live || /input|textarea|select/i.test(e.target.tagName || '')) return; const k = e.key.toLowerCase(); if (k === 'g') live.ride.film(e.shiftKey); else if (k === 'h') root.classList.toggle('quiet'); else if (k === 'escape') live.ride.halt(); });
  for (const type of ['wheel', 'touchstart', 'pointerdown']) on(window, type, () => live?.ride.halt(), { passive: true });

  scrolled();

  return () => { stop.abort(); seen.disconnect(); live?.stop(); };
}
