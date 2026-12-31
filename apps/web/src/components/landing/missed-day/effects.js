// Everything that moves on the landing page after it loads: the opening film's controls, the sample chat, the quiz, the
// email. The markup is rendered by app/page.tsx; this only changes styles, classes and the empty boxes (quiz and email),
// and it can be started and stopped any number of times.
const { abs, exp, floor } = Math;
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

  // ---------- the opening film: plays once by itself, then hands over to a quiet loop of its last moment ----------
  const film = $('.lp-film'), reel = $('.lp-reel', film), say = $('.lp-say', film), [main, idle] = $$('video', film), button = $('[data-play]', film), marks = $$('.lp-parts li', film), starts = marks.map((el) => Number(el.dataset.from));
  let done = false, stopped = false, glideAfter = 0;
  const label = (text) => { if (button.textContent !== text) button.textContent = text; };
  const showFilm = () => {
    const t = done ? 1e3 : main.currentTime, long = main.duration || 8;
    marks.forEach((el, i) => { const k = clamp((t - starts[i]) / ((starts[i + 1] ?? long) - starts[i])); el.style.setProperty('--k', k); el.classList.toggle('on', t >= starts[i] && (done ? i === marks.length - 1 : k < 1)); el.classList.toggle('past', k >= 1 && !(done && i === marks.length - 1)); });
    label(done ? 'Replay' : main.paused ? 'Play' : 'Pause');
  };
  const play = (v) => v.play().catch(() => { film.classList.remove(v === main ? 'rolling' : 'resting'); showFilm(); });
  const fromStart = () => { done = false; stopped = false; film.classList.remove('resting'); idle.pause(); main.currentTime = 0; play(main); };
  if (!calm) {
    // one file for wide screens and a closer crop for phones; the loop only loads once the film is running
    const upright = matchMedia('(max-width: 760px), (max-aspect-ratio: 1/1)'), file = (v) => v.dataset.film + (upright.matches ? '-phone.mp4' : '.mp4');
    on(upright, 'change', () => { const at = main.currentTime; main.src = file(main); if (idle.src) idle.src = file(idle); if (!done) main.currentTime = at; if (!stopped) play(done ? idle : main); });
    main.src = file(main); main.preload = 'auto'; button.hidden = false;
    on(main, 'playing', () => { film.classList.add('rolling'); if (!idle.src) { idle.src = file(idle); idle.preload = 'auto'; } });
    on(main, 'ended', () => { done = true; idle.currentTime = 0; play(idle); if (glideAfter) { glide = glideAfter; glideAfter = 0; } });
    on(idle, 'playing', () => { if (done) film.classList.add('resting'); });
    on(button, 'click', () => { if (done) fromStart(); else if (main.paused) { stopped = false; play(main); } else { stopped = true; main.pause(); } });
    // it waits while it's off screen or the tab is hidden, and carries on from the same place
    const watch = new IntersectionObserver(([e]) => { const v = done ? idle : main; if (!e.isIntersecting) v.pause(); else if (!stopped && !document.hidden) play(v); }, { threshold: 0.15 }); watch.observe(film); stop.signal.addEventListener('abort', () => { watch.disconnect(); main.pause(); idle.pause(); });
    on(document, 'visibilitychange', () => { if (!document.hidden && !stopped && near(film, 0)) play(done ? idle : main); });
  } else { done = true; marks.forEach((el) => el.classList.add('past')); }

  // the picture leans a little with the pointer, and tucks itself into a card as you scroll away
  let raf = 0, before = 0, px = 0, py = 0, tx = 0, ty = 0, glide = 0, carry = 0;
  const frame = (now) => {
    raf = requestAnimationFrame(frame); const gap = (now - before) / 1000; before = now; if (gap > 0.5) return; const dt = Math.min(gap, 0.05);
    if (!calm && near(film, 0)) {
      showFilm(); tx += (px - tx) * (1 - exp(-2.6 * dt)); ty += (py - ty) * (1 - exp(-2.6 * dt)); const out = clamp(scrollY / film.offsetHeight);
      reel.style.transform = `translate(${-tx * 9}px, ${-ty * 6}px) scale(${1.018 - out * 0.1})`; reel.style.borderRadius = `${Math.min(out * 160, 40)}px`; say.style.transform = `translate(${tx * 4}px, ${ty * 3 - out * 90}px)`; say.style.opacity = 1 - part(out, 0.35, 0.8);
    }
    if (!calm) stepFall(dt);
    if (glide) { carry += glide * innerHeight * dt; const step = floor(carry); carry -= step; if (step) { const open = through(close) < 1; scrollBy({ top: step, behavior: 'instant' }); if (open && through(close) >= 1) glide = 0; } }
  };
  on(window, 'pointermove', (e) => { if (e.pointerType === 'mouse') { px = (e.clientX / innerWidth) * 2 - 1; py = (e.clientY / innerHeight) * 2 - 1; } }, { passive: true });

  // ---------- pages fall out of the film as you scroll, and one of them lands in the sample chat as its first message ----------
  const fall = $('.lp-fall'), HINGES = 9, spread = (a, b, k) => a + (b - a) * k; let landed = calm, drop = 0;
  // a page is a chain of strips, each hinged on the one above it, so it curls like paper
  const sheet = (src) => { const page = document.createElement('div'), shade = document.createElement('s'), hinges = []; let into = page; for (let i = 0; i < HINGES; i++) { const h = document.createElement('i'); h.style.setProperty('--page-img', `url(${src})`); h.style.backgroundPosition = `0 0, 0 ${(i / (HINGES - 1)) * 100}%`; into.append(h); hinges.push(h); into = h; } fall.append(shade, page); return { page, shade, hinges }; };
  // where each page starts and ends (share of the screen), how big it is, how it's turned at the start and how far it curls
  const pages = calm ? [] : [
    { ...sheet('/film/note.jpg'), x: 0.8, y: -0.34, big: 1.5, turn: [38, -46, 34], curl: 9, from: 0.06, to: 1.16 },
    { ...sheet('/film/note1.jpg'), x: 0.6, y: -0.5, endX: 0.44, endY: 1.5, big: 1.15, turn: [-28, 40, -54], curl: -10, from: 0.04, to: 0.9 },
    { ...sheet('/film/note2.jpg'), x: 0.93, y: -0.5, endX: 0.98, endY: 1.7, big: 1.75, turn: [36, 30, 50], curl: 11, from: 0.01, to: 0.62 },
  ];
  const stepFall = (dt) => {
    const y = scrollY / film.offsetHeight, wide = innerWidth, high = innerHeight; if (y > 2.2 && landed) { fall.style.visibility = 'hidden'; return; } fall.style.visibility = 'visible';
    drop += (y - drop) * (1 - exp(-9 * dt)); if (abs(y - drop) < 1e-4) drop = y;
    const chat = $('.lp-chat', works).getBoundingClientRect(), w = Math.min(230, (chat.width - 40) * 0.46), h = w * 1.3;
    pages.forEach((p, n) => {
      const k = clamp((drop - p.from) / (p.to - p.from)), lands = n === 0, home = [chat.right - 20 - w / 2, chat.bottom - 18 - h / 2];
      const settle = lands ? ease(k) : k, sway = Math.sin(k * 7.5 + n * 2) * (1 - settle), left = spread(p.x * wide, lands ? home[0] : p.endX * wide, settle) + sway * wide * 0.05, top = spread(p.y * high, lands ? home[1] : p.endY * high, lands ? spread(k, settle, 0.7) : k), size = lands ? spread(p.big, 1, settle) : p.big, loose = lands ? 1 - settle : 1;
      const [rx, ry, rz] = p.turn, wave = Math.cos(k * 9 + n);
      p.page.style.transform = `translate3d(${left - w / 2}px, ${top - h / 2}px, 0) scale(${size}) rotateX(${(rx * wave + k * 16) * loose}deg) rotateY(${ry * Math.sin(k * 6 + 1 + n) * loose}deg) rotateZ(${(rz * (1 - k * 1.4) + sway * 14) * loose}deg)`;
      // the shadow lies flat behind the page, on its own, so a curled strip never cuts through it
      p.shade.style.transform = `translate(${left - w / 2 + 8}px, ${top - h / 2 + 26 * size}px) scale(${size * (0.9 + 0.1 * abs(wave))}) rotate(${(rz * (1 - k * 1.4) + sway * 14) * loose}deg)`; p.shade.style.opacity = loose;
      for (const el of [p.page, p.shade]) { el.style.width = `${w}px`; el.style.height = `${h}px`; el.style.visibility = k <= 0 || k >= 1 ? 'hidden' : 'visible'; }
      // each strip is as dark as it is tilted, blended into its neighbours so the page looks bent and not folded
      let bend = rx * wave * loose; const dark = p.hinges.map((el, i) => { const a = i ? p.curl * loose * Math.sin(k * 8 + i * 0.35 + n) : 0; bend += a; if (i) el.style.transform = `rotateX(${a}deg)`; return clamp(abs(Math.sin(bend * 0.0175)) * 0.3 + (bend > 0 ? 0.04 : 0)) * loose; });
      const mix = dark.map((d, i) => Math.round((d + (dark[i - 1] ?? d)) * 40) / 80); mix.push(dark[HINGES - 1]); p.hinges.forEach((el, i) => { const key = `${mix[i]} ${mix[i + 1]}`; if (el.key !== key) { el.key = key; el.style.setProperty('--dark', mix[i]); el.style.setProperty('--dark2', mix[i + 1]); } });
      if (lands) { const now = k >= 1; if (now !== landed) { landed = now; stepWorks(); } }
    });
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
    const line = clamp(p / 0.92); rail.style.scale = `${line} 1`; dot.style.left = `${line * 100}%`; items.forEach((n, i) => n.classList.toggle('on', i ? p >= from[i] : landed || p > 0.12)); items[0].classList.toggle('read', p > 0.15);
    const many = ease((p - 0.31) / 0.12) * replyWords.length; replyWords.forEach((w, i) => w.classList.toggle('on', i < many)); pickMe.classList.toggle('pick', p > 0.53);
    // the quiz answers itself as you scroll, unless you tap first
    const n = p < 0.74 ? 0 : p < 0.86 ? 1 : 2, done = [0.68, 0.8, 0.92]; let changed = n !== asked;
    answers = answers.map((a, i) => { if (a === null && p >= done[i]) { changed = true; return QUIZ[i][2]; } if (a !== null && p < 0.6) { changed = true; return null; } return a; });
    if (changed) drawQuiz(n);
  };

  // ---------- a card that tips over, an email and its answer ----------
  const tips = $$('[data-tip]'), inks = $$('[data-ink]').map((el) => [el, $$('span', el)]), fan = $('[data-fan]'), sheets = [...fan.children], panel = fan.closest('section');
  const close = $('.lp-close'), mail = $('.lp-mail', close), typed = $('.lp-mail p', close), answer = $('.lp-answer', close), message = typed.getAttribute('aria-label'), strokes = $$('.lp-answer path', close).map((el) => ({ el, long: el.getTotalLength() })), point = $('.lp-answer circle', close), nav = $('.lp-nav');
  let lastY = scrollY;
  function scrolled() {
    const y = scrollY; nav.classList.toggle('solid', y > film.offsetHeight - 90); if (abs(y - lastY) > 1) { nav.classList.toggle('away', y > lastY && y > 24); lastY = y; }
    if (near(works)) stepWorks();
    if (calm) { typed.textContent = message; inks.forEach(([, list]) => list.forEach((w) => w.classList.add('on'))); return; }
    for (const el of tips) { const k = ease((innerHeight * 0.52 - el.parentElement.getBoundingClientRect().top) / (innerHeight * 0.5)); el.style.transform = `perspective(1400px) rotateX(${k * 24}deg) scale(${1 - k * 0.04})`; el.style.opacity = 1 - k * 0.35; }
    // sentences ink in word by word
    for (const [el, list] of inks) { const k = clamp((innerHeight * 0.9 - el.getBoundingClientRect().top) / (innerHeight * 0.38)) * list.length; list.forEach((w, i) => w.classList.toggle('on', i < k)); }
    // the green panel widens as it arrives, and its cards slide out of one untidy pile, like notes being sorted
    if (near(panel)) {
      const open = part(innerHeight - panel.getBoundingClientRect().top, 0, innerHeight * 0.75); panel.style.clipPath = open < 1 ? `inset(0 ${(1 - open) * 5}% round ${(1 - open) * 56}px)` : 'none';
      const top = fan.getBoundingClientRect().top, wide = fan.offsetWidth, mid = (sheets.length - 1) / 2, row = sheets[1].offsetTop === sheets[0].offsetTop;
      sheets.forEach((el, i) => { const k = 1 - part(innerHeight - top, innerHeight * (0.08 + i * 0.03), innerHeight * (0.56 + i * 0.05)); el.style.transform = k ? `translate(${row ? (mid - i) * k * (wide / sheets.length) * 0.86 : (i % 2 ? 1 : -1) * k * 26}px, ${k * (70 + (i % 2) * 34)}px) rotate(${k * [-9, 5, -4, 8][i % 4]}deg)` : 'none'; });
    }
    if (!near(close)) return;
    const p = through(close); typed.textContent = message.slice(0, Math.round(clamp((p - 0.04) / 0.38) * message.length));
    const go = part(p, 0.5, 0.64); mail.style.transform = `translateY(${-go * 80}vh) rotate(${-go * 5}deg)`; mail.style.opacity = 1 - part(p, 0.56, 0.64); mail.style.visibility = go >= 1 ? 'hidden' : 'visible';
    const come = part(p, 0.57, 0.7); answer.style.opacity = come; answer.style.transform = `translateY(${(1 - come) * 90}px)`; answer.style.visibility = come ? 'visible' : 'hidden';
    strokes.forEach(({ el, long }, i) => { const from = 0.62 + i * 0.05; el.style.strokeDasharray = `${long} ${long + 40}`; el.style.strokeDashoffset = (1 - part(p, from, from + 0.14)) * long; el.style.opacity = p > from + 0.005 ? 1 : 0; }); point.style.transform = `scale(${part(p, 0.9, 0.95)})`;
  }
  on(window, 'scroll', scrolled, { passive: true }); on(window, 'resize', scrolled);
  const seen = new IntersectionObserver((list) => list.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); seen.unobserve(e.target); } }), { threshold: 0.25 }); $$('.lp-rise').forEach((el) => seen.observe(el));

  // ---------- for filming: G plays the film from the start and then glides down at a steady speed (1 to 4 set it), H hides the menu
  // and the film's button, Esc stops, and it stops by itself on the ending line ----------
  const speeds = { 1: 0.16, 2: 0.24, 3: 0.36, 4: 0.55 };
  on(window, 'keydown', (e) => { if (e.metaKey || e.ctrlKey || e.altKey || /input|textarea|select/i.test(e.target.tagName || '')) return; const k = e.key.toLowerCase(); if (k === 'g') { if (glide || glideAfter) glide = glideAfter = 0; else if (!calm && scrollY < innerHeight * 0.5) { scrollTo({ top: 0, behavior: 'instant' }); glideAfter = speeds[2]; fromStart(); } else glide = speeds[2]; } else if (speeds[k] && glide) glide = speeds[k]; else if (speeds[k] && glideAfter) glideAfter = speeds[k]; else if (k === 'h') root.classList.toggle('quiet'); else if (k === 'escape') glide = glideAfter = 0; });
  for (const type of ['wheel', 'touchstart', 'pointerdown']) on(window, type, () => { glide = glideAfter = 0; }, { passive: true });

  drawQuiz(0); scrolled(); showFilm(); raf = requestAnimationFrame(frame);

  return () => { stop.abort(); cancelAnimationFrame(raf); seen.disconnect(); fall.replaceChildren(); };
}
