// Everything that moves on the landing page: the 3D story, the sample chat, the filling sentence, the stack, the email.
// The markup is rendered by app/page.tsx; this only changes styles, classes and the two empty boxes (quiz and email),
// and it can be started and stopped any number of times.
import { abs, clamp, ease, exp, floor, min, part } from './maths';
import { drawArt, SPOTS, STORY } from './story';
import { makeWorld } from './draw';

const QUIZ = [
  ['A cell sits in very salty water. What happens?', ['It shrinks', 'It swells', 'Nothing'], 0, 'Water leaves, toward the saltier side.'],
  ['What moves through the cell’s membrane?', ['Mostly salt', 'Water', 'Sugar'], 1, 'Water gets through. Most of the salt can’t.'],
  ['Which cell would swell up?', ['One in salt water', 'One in syrup', 'One in pure water'], 2, 'The salt is inside, so water moves in.'],
];

/** Starts the page. Returns a function that stops all of it. */
export function start(root) {
  const $ = (q, from = root) => from.querySelector(q), $$ = (q, from = root) => [...from.querySelectorAll(q)];
  const stop = new AbortController(), on = (target, type, run, options) => target.addEventListener(type, run, { ...options, signal: stop.signal });
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches, story = $('.lp-story'), view = $('.lp-view', story), canvas = $('canvas', view);
  let running = true;

  // how far through a tall pinned section you are, 0 to 1
  const through = (el) => { const r = el.getBoundingClientRect(); return clamp(-r.top / Math.max(r.height - innerHeight, 1)); };
  const near = (el, room = 0.1) => { const r = el.getBoundingClientRect(); return r.bottom > -innerHeight * room && r.top < innerHeight * (1 + room); };

  // ---------- the words over the 3D scene ----------
  const title = $('h1', view), under = $('.lp-sub', view), lockup = $('.lp-lockup', view), cue = $('.lp-cue', view), titleWords = $$('i', title);
  const lines = $$('p.lp-line', view).map((el, i) => ({ ...STORY.lines[i], el, words: $$('i', el) }));
  const showWords = (words, inside, out) => words.forEach((w, i) => { const a = ease(inside * (1 + words.length * 0.16) - i * 0.16), b = ease(out * (1 + words.length * 0.1) - i * 0.1); w.style.transform = `translateY(${(1 - a) * 115 - b * 115}%)`; });
  const words = (p) => {
    showWords(titleWords, 1, part(p, 0.095, 0.14)); title.style.transform = `scale(${1 - 0.16 * part(p, 0, 0.12)})`; title.style.visibility = p > 0.145 ? 'hidden' : 'visible'; under.style.opacity = 1 - part(p, 0.02, 0.06); cue.style.opacity = 1 - part(p, 0.005, 0.03);
    for (const l of lines) { const seen = p > l.from - 0.001 && p < l.to + 0.03; l.el.style.visibility = seen ? 'visible' : 'hidden'; if (!seen) continue; showWords(l.words, clamp((p - l.from) / 0.032), clamp((p - l.to) / 0.026)); l.el.style.transform = `scale(${1.05 - 0.1 * clamp((p - l.from) / (l.to - l.from))})`; }
    const end = part(p, 0.895, 0.93); lockup.style.opacity = end; lockup.style.transform = `translateY(${(1 - end) * 40}px)`;
  };

  // ---------- the scene: drawn only while it's on screen, with fewer pixels when the computer falls behind ----------
  let world = null, gl = null, art = null, q = 0, clock = 0, before = 0, late = 0, shrink = 1, lost = 0, raf = 0, px = 0, py = 0, tx = 0, ty = 0, glide = 0, carry = 0;
  // No WebGL, or a computer that can't keep up: seven pictures that change as you scroll, under the same words. With Reduce Motion: the same pictures in a plain list.
  const pictures = $$('.lp-stillset figure', view), turns = [0, 0.155, 0.31, 0.48, 0.597, 0.688, 0.852]; let slides = false;
  const asStills = () => { world = null; slides = !calm; story.classList.remove('live'); story.classList.add(calm ? 'stills' : 'slides'); $$('img', view).forEach((im) => { im.loading = 'eager'; }); if (slides) { q = through(story); flip(q); words(q); } scrolled(); };
  const flip = (p) => pictures.forEach((el, i) => { const next = turns[i + 1] ?? 1.01, here = i ? part(p, turns[i] - 0.012, turns[i] + 0.012) : 1; el.style.opacity = p > next + 0.02 ? 0 : here; el.firstElementChild.nextElementSibling.style.transform = `scale(${1.07 - 0.07 * clamp((p - turns[i]) / (next - turns[i]))})`; });
  const begin = () => {
    if (!running) return;
    if (!calm) {
      try { gl = canvas.getContext('webgl', { antialias: true, alpha: false, powerPreference: 'high-performance' }); world = gl && makeWorld(gl, { art, small: innerWidth < 760 || (navigator.deviceMemory || 8) < 4 }); } catch (e) { console.warn('The 3D story could not start, showing pictures instead.', e); world = null; }
    }
    if (!world) asStills(); else { q = through(story); on(canvas, 'webglcontextlost', (e) => { e.preventDefault(); if (running) asStills(); }); }
    raf = requestAnimationFrame(frame);
  };
  const paint = (dt) => {
    const w = view.clientWidth, h = view.clientHeight, dense = min(devicePixelRatio || 1, 2, Math.sqrt(3.4e6 / (w * h))) * shrink, W = Math.round(w * dense), H = Math.round(h * dense);
    if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
    tx += (px - tx) * (1 - exp(-3 * dt)); ty += (py - ty) * (1 - exp(-3 * dt)); world(q, clock, W, H, { tiltX: tx, tiltY: ty }); story.classList.add('live');
  };
  const frame = (now) => {
    raf = requestAnimationFrame(frame); const gap = (now - before) / 1000; before = now; if (gap > 0.5) return; const dt = min(gap, 0.05); clock += dt;
    if (slides && near(story, 0.02)) { const goal = through(story); q += (goal - q) * (1 - exp(-9 * dt)); flip(q); words(q); }
    if (world && near(story, 0.02)) {
      const goal = through(story); q += (goal - q) * (1 - exp(-9 * dt)); if (abs(goal - q) < 1e-5) q = goal; words(q); paint(dt);
      late += ((gap > 0.021 ? 1 : 0) - late) * 0.05; if (late > 0.7) { if (shrink > 0.42) { shrink *= 0.82; late = 0; } else if (gap > 0.06 && ++lost > 90) asStills(); }
    }
    if (glide) { carry += glide * innerHeight * dt; const step = floor(carry); carry -= step; if (step) { const open = through(close) < 1; scrollBy({ top: step, behavior: 'instant' }); if (open && through(close) >= 1) glide = 0; } }
  };
  on(window, 'pointermove', (e) => { px = (e.clientX / innerWidth) * 2 - 1; py = 1 - (e.clientY / innerHeight) * 2; }, { passive: true });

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

  // ---------- a sentence that fills in, a card that tips over, a stack that settles, an email and its answer ----------
  const fills = $$('[data-fill]').map((el) => ({ el: el.closest('.lp-pinned'), words: $$('span', el) })), tips = $$('[data-tip]'), cards = $$('.lp-stack > li');
  const close = $('.lp-close'), mail = $('.lp-mail', close), typed = $('.lp-mail p', close), answer = $('.lp-answer', close), message = typed.getAttribute('aria-label'), strokes = $$('.lp-answer path', close).map((el) => ({ el, long: el.getTotalLength() })), point = $('.lp-answer circle', close), nav = $('.lp-nav');
  let lastY = scrollY;
  function scrolled() {
    const y = scrollY; nav.classList.toggle('solid', y > (calm ? 20 : story.offsetHeight - 90)); if (abs(y - lastY) > 1) { nav.classList.toggle('away', y > lastY && y > 200); lastY = y; }
    if (near(works)) stepWorks();
    if (calm) { fills.forEach((f) => f.words.forEach((w) => w.classList.add('on'))); typed.textContent = message; return; }
    for (const f of fills) if (near(f.el)) { const n = through(f.el) * 1.18 * f.words.length; f.words.forEach((w, i) => w.classList.toggle('on', i < n)); }
    for (const el of tips) { const k = ease((innerHeight * 0.52 - el.parentElement.getBoundingClientRect().top) / (innerHeight * 0.5)); el.style.transform = `perspective(1400px) rotateX(${k * 24}deg) scale(${1 - k * 0.04})`; el.style.opacity = 1 - k * 0.35; }
    cards.forEach((c, i) => { const next = cards[i + 1]; if (next) c.style.transform = `scale(${1 - 0.05 * clamp((innerHeight * 0.95 - next.getBoundingClientRect().top) / (innerHeight * 0.8))})`; });
    if (!near(close)) return;
    const p = through(close); typed.textContent = message.slice(0, Math.round(clamp((p - 0.04) / 0.38) * message.length));
    const go = part(p, 0.5, 0.64); mail.style.transform = `translateY(${-go * 80}vh) rotate(${-go * 5}deg)`; mail.style.opacity = 1 - part(p, 0.56, 0.64); mail.style.visibility = go >= 1 ? 'hidden' : 'visible';
    const come = part(p, 0.57, 0.7); answer.style.opacity = come; answer.style.transform = `translateY(${(1 - come) * 90}px)`; answer.style.visibility = come ? 'visible' : 'hidden';
    strokes.forEach(({ el, long }, i) => { const from = 0.62 + i * 0.05; el.style.strokeDasharray = `${long} ${long + 40}`; el.style.strokeDashoffset = (1 - part(p, from, from + 0.14)) * long; el.style.opacity = p > from + 0.005 ? 1 : 0; }); point.style.transform = `scale(${part(p, 0.9, 0.95)})`;
  }
  on(window, 'scroll', scrolled, { passive: true }); on(window, 'resize', scrolled);
  const seen = new IntersectionObserver((list) => list.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); seen.unobserve(e.target); } }), { threshold: 0.25 }); $$('.lp-rise, .lp-stack > li').forEach((el) => seen.observe(el));
  const face = $('[data-clock]'); let rest = 18 * 60 + 42; const tick = setInterval(() => { rest = rest > 1 ? rest - 1 : 1500; face.textContent = `${floor(rest / 60)}:${String(rest % 60).padStart(2, '0')}`; }, 1000);

  // ---------- for filming: G glides down at a steady speed (1 to 4 set it), H hides the menu, Esc stops, and it stops by itself on the ending line ----------
  const speeds = { 1: 0.16, 2: 0.24, 3: 0.36, 4: 0.55 };
  on(window, 'keydown', (e) => { if (e.metaKey || e.ctrlKey || e.altKey || /input|textarea|select/i.test(e.target.tagName || '')) return; const k = e.key.toLowerCase(); if (k === 'g') glide = glide ? 0 : speeds[2]; else if (speeds[k] && glide) glide = speeds[k]; else if (k === 'h') root.classList.toggle('quiet'); else if (k === 'escape') glide = 0; });
  for (const type of ['wheel', 'touchstart', 'pointerdown']) on(window, type, () => { glide = 0; }, { passive: true });

  // ---------- go, once the two typefaces are in (the pages of notes are drawn with them) ----------
  drawQuiz(0); scrolled(); words(through(story));
  const look = getComputedStyle(root), serif = look.getPropertyValue('--serif'), sans = look.getPropertyValue('--sans');
  Promise.race([Promise.all([`italic 78px ${serif}`, `112px ${serif}`, `500 46px ${sans}`].map((f) => document.fonts.load(f))), new Promise((r) => setTimeout(r, 1500))]).catch(() => {}).then(() => {
    if (!running) return;
    art = drawArt(document.createElement('canvas'), STORY.lesson, { serif, sans });
    for (const c of $$('[data-art]')) { const [x, y, w, h] = SPOTS[c.dataset.art]; c.width = w; c.height = h; c.getContext('2d').drawImage(art, x, y, w, h, 0, 0, w, h); }
    setTimeout(begin, 30);
  });

  return () => { running = false; stop.abort(); cancelAnimationFrame(raf); clearInterval(tick); seen.disconnect(); };
}
