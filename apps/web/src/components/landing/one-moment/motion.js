// Everything that moves on the landing page. app/page.tsx renders the markup; this only changes classes and draws the live picture
// behind it, and it can be started and stopped any number of times.

/** Starts the page. Returns a function that stops all of it. */
export function start(root) {
  const stop = new AbortController(), on = (target, type, run, options) => target.addEventListener(type, run, { ...options, signal: stop.signal }), button = root.querySelector('[data-play]'); let live = null;
  const label = () => { button.textContent = live.ride.paused ? 'Play' : 'Pause'; };
  const begin = (s) => { live = s; root.querySelectorAll('[data-go]').forEach((el) => on(el, 'click', () => s.ride.jump(+el.dataset.go))); };
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) root.classList.add('flat');
  else import('../live/stage.js').then(async ({ startLive, startPictures }) => {
    if (stop.signal.aborted) return; const s = await startLive(root).catch(() => null); if (stop.signal.aborted) { s?.stop(); return; }
    begin(s || startPictures(root)); if (!s) return; button.hidden = false; label(); on(button, 'click', () => { live.ride.pause(!live.ride.paused); label(); });
  }).catch(() => root.classList.add('flat'));

  // for filming: G plays the whole page by itself in 15 seconds, H hides the menu and the buttons, and Esc or your own scroll stops
  on(window, 'keydown', (e) => { if (e.metaKey || e.ctrlKey || e.altKey || !live || /input|textarea|select/i.test(e.target.tagName || '')) return; const k = e.key.toLowerCase(); if (k === 'g') live.ride.film(); else if (k === 'h') root.classList.toggle('quiet'); else if (k === 'escape') live.ride.halt(); });
  for (const type of ['wheel', 'touchstart', 'pointerdown']) on(window, type, () => live?.ride.halt(), { passive: true });
  return () => { stop.abort(); live?.stop(); };
}
