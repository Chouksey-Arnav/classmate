// Everything that moves on the landing page after it loads: the live story's controls, the sample chat, the quiz, the
// email. The markup is rendered by app/page.tsx; this only changes styles, classes and the empty boxes (quiz and email),
// and it can be started and stopped any number of times.
const { abs, floor } = Math;
const clamp = (x) => Math.min(Math.max(x, 0), 1), ease = (x) => { const k = clamp(x); return k * k * (3 - 2 * k); }, part = (x, from, to) => ease((x - from) / (to - from));

const QUIZ = [
  ['A cell sits in very salty water. What happens?', ['It shrinks', 'It swells', 'Nothing'], 0, 'Water leaves, toward the saltier side.'],
  ['What moves through the cell’s membrane?', ['Mostly salt', 'Water', 'Sugar'], 1, 'Water gets through. Most of the salt can’t.'],
  ['Which cell would swell up?', ['One in salt water', 'One in syrup', 'One in pure water'], 2, 'The salt is inside, so water moves in.'],
];

/** Starts the page. Returns a function that stops all of it. */
export function start(root) {
  const $ = (q, from = root) => from.querySelector(q), $$ = (q, from = root) => [...from.querySelectorAll(q)];
  const stop = new AbortController(), on = (target, type, run, options) => target.addEventListener(type, run, { ...options, signal: stop.signal });
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

  // how far through a tall pinned section you are, 0 to 1
  const through = (el) => { const r = el.getBoundingClientRect(); return clamp(-r.top / Math.max(r.height - innerHeight, 1)); };
  const near = (el, room = 0.1) => { const r = el.getBoundingClientRect(); return r.bottom > -innerHeight * room && r.top < innerHeight * (1 + room); };

  // ---------- the live story at the top: see ../live. Its code and files load after the page's own text ----------
  const story = $('.lp-story'), button = $('[data-play]', story); let live = null, ended = false, glideAfter = 0, glide = 0, carry = 0, raf = 0, before = 0;
  const label = () => { button.textContent = live.paused ? 'Play' : ended ? 'Replay' : 'Pause'; };
  const flat = () => story.classList.add('flat');
  if (calm) flat();
  else import('../live/stage.js').then(({ startStory }) => stop.signal.aborted ? null : startStory(story, { onDone() { ended = true; label(); if (glideAfter) { glide = glideAfter; glideAfter = 0; } } })).then((s) => {
    if (stop.signal.aborted) { s?.stop(); return; } if (!s) { flat(); return; } live = s; button.hidden = false; label();
    on(button, 'click', () => { if (live.paused) live.paused = false; else if (ended) { ended = false; live.replay(); } else live.paused = true; label(); });
  }).catch(flat);

  // for filming: a steady glide down the page
  const frame = (now) => {
    raf = requestAnimationFrame(frame); const gap = (now - before) / 1000; before = now; if (!glide || gap > 0.5) return;
    carry += glide * innerHeight * Math.min(gap, 0.05); const step = floor(carry); carry -= step; if (step) { const open = through(close) < 1; scrollBy({ top: step, behavior: 'instant' }); if (open && through(close) >= 1) glide = 0; }
  };

  // ---------- what goes in, what comes out ----------
  const works = $('.lp-works'), says = $$('.lp-says > div', works), items = $$('.lp-item', works), nodes = $$('.lp-path span', works), rail = $('.lp-path i', works), dot = $('.lp-path u', works), replyWords = $$('[data-words] i', works), pickMe = $('[data-pick]', works), quiz = $('.lp-quiz', works);
  let asked = -1, answers = [null, null, null];
  const make = (tag, text, cls) => { const el = document.createElement(tag); if (text) el.textContent = text; if (cls) el.className = cls; return el; };
  const drawQuiz = (n) => {
    asked = n; const [text, options, right, why] = QUIZ[n], got = answers[n], head = make('small'), because = make('p'); because.setAttribute('aria-live', 'polite');
    head.append(make('span', `Osmosis, question ${n + 1} of 3`), ...answers.map((a, i) => make('i', '', a === null ? '' : a === QUIZ[i][2] ? 'ok' : 'no')));
    const list = options.map((o, i) => { const b = make('button', '', got === null ? '' : i === right ? 'ok' : i === got ? 'no' : ''); b.type = 'button'; b.append(make('b', 'ABC'[i]), o); b.disabled = got !== null; b.addEventListener('click', () => { answers[n] = i; drawQuiz(n); }); return b; });
    if (got !== null) { const mark = make('b', got === right ? 'Right. ' : 'Not quite. ', got === right ? '' : 'no'); because.append(mark, why); }
    quiz.replaceChildren(head, make('strong', text), ...list, because);
  };
  const stepWorks = () => {
    if (calm) { replyWords.forEach((w) => w.classList.add('on')); return; }
    const p = through(works), stage = p < 0.27 ? 0 : p < 0.6 ? 1 : 2, from = [0, 0.07, p < 0.34 ? 0.15 : 9, 0.3, 0.45, 0.61];
    says.forEach((s, i) => { s.classList.toggle('on', i === stage); s.classList.toggle('past', i < stage); }); nodes.forEach((n, i) => n.classList.toggle('on', i <= stage));
    const line = clamp(p / 0.92); rail.style.scale = `${line} 1`; dot.style.left = `${line * 100}%`; items.forEach((n, i) => n.classList.toggle('on', p >= from[i])); items[0].classList.toggle('read', p > 0.15);
    const many = ease((p - 0.31) / 0.12) * replyWords.length; replyWords.forEach((w, i) => w.classList.toggle('on', i < many)); pickMe.classList.toggle('pick', p > 0.53);
    // the quiz answers itself as you scroll, unless you tap first
    const n = p < 0.74 ? 0 : p < 0.86 ? 1 : 2, done = [0.68, 0.8, 0.92]; let changed = n !== asked;
    answers = answers.map((a, i) => { if (a === null && p >= done[i]) { changed = true; return QUIZ[i][2]; } if (a !== null && p < 0.6) { changed = true; return null; } return a; });
    if (changed) drawQuiz(n);
  };

  // ---------- a card that tips over, an email and its answer ----------
  const tips = $$('[data-tip]'), inks = $$('[data-ink]').map((el) => [el, $$('span', el)]);
  const close = $('.lp-close'), mail = $('.lp-mail', close), typed = $('.lp-mail p', close), answer = $('.lp-answer', close), message = typed.getAttribute('aria-label'), strokes = $$('.lp-answer path', close).map((el) => ({ el, long: el.getTotalLength() })), point = $('.lp-answer circle', close), nav = $('.lp-nav');
  let lastY = scrollY;
  function scrolled() {
    const y = scrollY; nav.classList.toggle('solid', y > innerHeight * 0.7); if (abs(y - lastY) > 1) { nav.classList.toggle('away', y > lastY && y > 24); lastY = y; }
    if (near(works)) stepWorks();
    if (calm) { typed.textContent = message; inks.forEach(([, list]) => list.forEach((w) => w.classList.add('on'))); return; }
    for (const el of tips) { const k = ease((innerHeight * 0.52 - el.parentElement.getBoundingClientRect().top) / (innerHeight * 0.5)); el.style.transform = `perspective(1400px) rotateX(${k * 24}deg) scale(${1 - k * 0.04})`; el.style.opacity = 1 - k * 0.35; }
    // sentences ink in word by word
    for (const [el, list] of inks) { const k = clamp((innerHeight * 0.9 - el.getBoundingClientRect().top) / (innerHeight * 0.38)) * list.length; list.forEach((w, i) => w.classList.toggle('on', i < k)); }
    if (!near(close)) return;
    const p = through(close); typed.textContent = message.slice(0, Math.round(clamp((p - 0.04) / 0.38) * message.length));
    const go = part(p, 0.5, 0.64); mail.style.transform = `translateY(${-go * 80}vh) rotate(${-go * 5}deg)`; mail.style.opacity = 1 - part(p, 0.56, 0.64); mail.style.visibility = go >= 1 ? 'hidden' : 'visible';
    const come = part(p, 0.57, 0.7); answer.style.opacity = come; answer.style.transform = `translateY(${(1 - come) * 90}px)`; answer.style.visibility = come ? 'visible' : 'hidden';
    strokes.forEach(({ el, long }, i) => { const from = 0.62 + i * 0.05; el.style.strokeDasharray = `${long} ${long + 40}`; el.style.strokeDashoffset = (1 - part(p, from, from + 0.14)) * long; el.style.opacity = p > from + 0.005 ? 1 : 0; }); point.style.transform = `scale(${part(p, 0.9, 0.95)})`;
  }
  on(window, 'scroll', scrolled, { passive: true }); on(window, 'resize', scrolled);
  const seen = new IntersectionObserver((list) => list.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); seen.unobserve(e.target); } }), { threshold: 0.25 }); $$('.lp-rise').forEach((el) => seen.observe(el));

  // ---------- for filming: G plays the first screen from the start and then glides down at a steady speed (1 to 4 set it), H hides the menu
  // and the pause button, Esc stops, and it stops by itself on the ending line ----------
  const speeds = { 1: 0.16, 2: 0.24, 3: 0.36, 4: 0.55 };
  on(window, 'keydown', (e) => { if (e.metaKey || e.ctrlKey || e.altKey || /input|textarea|select/i.test(e.target.tagName || '')) return; const k = e.key.toLowerCase(); if (k === 'g') { if (glide || glideAfter) glide = glideAfter = 0; else if (!calm && scrollY < innerHeight * 0.5) { scrollTo({ top: 0, behavior: 'instant' }); if (live) { ended = false; live.paused = false; live.replay(); label(); glideAfter = speeds[2]; } else glide = speeds[2]; } else glide = speeds[2]; } else if (speeds[k] && glide) glide = speeds[k]; else if (speeds[k] && glideAfter) glideAfter = speeds[k]; else if (k === 'h') root.classList.toggle('quiet'); else if (k === 'escape') glide = glideAfter = 0; });
  for (const type of ['wheel', 'touchstart', 'pointerdown']) on(window, type, () => { glide = glideAfter = 0; }, { passive: true });

  drawQuiz(0); scrolled(); raf = requestAnimationFrame(frame);

  return () => { stop.abort(); cancelAnimationFrame(raf); seen.disconnect(); live?.stop(); };
}
