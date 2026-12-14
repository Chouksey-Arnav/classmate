'use client';
// Classmate on the web: tasks, a Pomodoro timer and your account. The real features are app-only: their tiles open the
// "get the app" popup (components/nudge/DownloadNudge.tsx), which also comes up on its own while you browse.
// Signed out, tasks and the timer live in this browser only. Signed in, they're the same as on the Mac and the iPhone
// (studyStore.ts: storage + sync), and a finished focus block counts toward your focus time once, whichever devices
// showed it. The session is an httpOnly cookie handled by /api/account/*: this file never sees a token.
import Link from 'next/link';
import { openDownload } from '@/components/nudge/DownloadNudge';
import { GetApp, useDevice } from '@/components/landing/GetApp';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { dayToAt, focusId, markCounted, setTasks, setTimer, startSync, stopSync, useStudy, workDone, type Task, type Timer } from './studyStore';

// ---------- storage (settings of this page; tasks and the timer are in studyStore) ----------
type Me = { account: { id: string; ageBand: string; plan: string }; profile: { grade: string | null; focusGoalMin: number | null }; focus: { day: string; minutes: number }[] };
type Device = { id: string; platform: string; appVersion: string | null; lastUsedAt: string; current: boolean };

const K = { lengths: 'classmate.timerLengths.v1', email: 'classmate.email.v1', queue: 'classmate.focusQueue.v1', guest: 'classmate.guest.v1' };
function load<T>(key: string, fallback: T): T {
  try {
    const v = localStorage.getItem(key);
    return v ? (JSON.parse(v) as T) : fallback;
  } catch {
    return fallback;
  }
}
const save = (key: string, v: unknown) => {
  try {
    if (v === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(v));
  } catch {
    /* storage full or blocked: the page still works for this visit */
  }
};
const localDay = (at: number | Date = Date.now()) => {
  const d = new Date(at);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`);

// ---------- Pomodoro (computed from timestamps, so a reload or a sleeping laptop never loses it) ----------
const MIN = 60_000;
type Phase = { phase: 'work' | 'rest' | 'done'; round: number; remainingMs: number; endsAt: number };
function phaseAt(p: Timer, now: number): Phase {
  let t = Math.max(0, (p.pausedAt ?? now) - p.startedAt);
  let edge = p.startedAt;
  for (let round = 1; round <= p.rounds; round++) {
    for (const phase of ['work', 'rest'] as const) {
      if (phase === 'rest' && round === p.rounds) continue;
      const len = (phase === 'work' ? p.work : p.rest) * MIN;
      edge += len;
      if (t < len) return { phase, round, remainingMs: len - t, endsAt: edge };
      t -= len;
    }
  }
  return { phase: 'done', round: p.rounds, remainingMs: 0, endsAt: edge };
}
const mmss = (ms: number) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

// ---------- account API (through /api/account, cookie session) ----------
const ERR: Record<string, string> = {
  bad_email: 'That doesn’t look like an email address.',
  too_soon: 'A code is already on its way. Wait a moment before asking for a new one.',
  too_many: 'Too many tries. Wait a while and try again.',
  wrong_code: 'That code isn’t right.',
  too_many_tries: 'Too many wrong codes. Ask for a new one.',
  expired: 'That code has expired. Ask for a new one.',
  bad_age: 'Pick your age range.',
  must_agree: 'You need to agree to the Terms and Privacy Policy to make an account.',
  email_not_configured: 'Sign-in emails aren’t set up yet.',
  email_failed: 'We couldn’t send the email. Check the address and try again.',
  not_configured: 'Accounts aren’t switched on for this site yet.',
  offline: 'Can’t reach Classmate’s server. Try again in a minute.',
};
class ApiError extends Error {
  code: string;
  status: number;
  constructor(code: string, triesLeft?: number, status = 0) {
    super(code === 'wrong_code' && triesLeft ? `${ERR.wrong_code} ${triesLeft} ${triesLeft === 1 ? 'try' : 'tries'} left.` : (ERR[code] ?? 'Something went wrong. Try again.'));
    this.code = code;
    this.status = status;
  }
}
async function api<T = Record<string, unknown>>(method: string, path: string, body?: unknown): Promise<T> {
  let r: Response;
  try {
    r = await fetch(`/api/account/${path}`, { method, headers: { 'content-type': 'application/json', 'x-classmate': '1' }, body: body === undefined ? undefined : JSON.stringify(body), credentials: 'same-origin' });
  } catch {
    throw new ApiError('offline');
  }
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new ApiError(String(data.error ?? 'server'), data.triesLeft, r.status);
  return data as T;
}

// ---------- what only the app does: each opens the "get the app" popup ----------
const LOCKED = [
  { title: 'Ask Classmate', tag: 'App', small: 'Say “Hey Classmate” over any app and get the next step, out loud.', why: 'Classmate answers from the corner of your screen, over whatever you’re working on, in the Mac app.' },
  { title: 'Classmate Voice', tag: 'App', small: 'Talk, and your words are typed in any app.', why: 'Classmate Voice turns your speech into text on your own computer, so nothing you say is ever sent anywhere. That only works in the Mac app.' },
  { title: 'Auto mode', tag: 'App', small: 'Opens the links, reads the articles, sets up the work.', why: 'Auto mode works on your computer’s screen while you’re away. It needs the Mac app.' },
  { title: 'Notes and quizzes', tag: 'App', small: 'Study notes and practice quizzes from what you’re learning.', why: 'Classmate writes your notes and quizzes from what’s on your screen and what you read, in the Mac app.' },
] as const;
function LockedFeatures() {
  return (
    <div className="st-card">
      <h2 className="st-title">Classmate</h2>
      <p className="st-muted">The web keeps your tasks, timer and account. Classmate itself runs in the app.</p>
      <div className="st-locked">
        {LOCKED.map((f) => (
          <button key={f.title} className="st-lock" onClick={() => openDownload({ title: `${f.title} is in the app.`, body: f.why })}>
            <b>{f.title}<span>{f.tag}</span></b>
            <small>{f.small}</small>
          </button>
        ))}
      </div>
    </div>
  );
}

// ---------- page ----------
// Rendered only in the browser (AppEntry loads it with ssr: false), so state can start straight from localStorage.
export default function StudyApp() {
  const [ready, setReady] = useState(false);
  const [me, setMe] = useState<Me | null>(null);
  const [email, setEmail] = useState(() => load(K.email, ''));
  const refresh = useCallback(async () => {
    try {
      setMe(await api<Me>('GET', 'me'));
    } catch (e) {
      // Only a real "signed out" clears the session here; being offline keeps it.
      if ((e as ApiError).status === 401) setMe(null);
    }
  }, []);
  useEffect(() => {
    let live = true;
    api<Me>('GET', 'me')
      .then((m) => live && setMe(m))
      .catch(() => live && setMe(null))
      .finally(() => live && setReady(true));
    return () => {
      live = false;
    };
  }, []);
  // Signed out on purpose (here, or this browser removed from another device): the account's tasks and timer leave
  // this browser too. They stay on the account.
  const signedOut = useCallback(() => {
    stopSync({ clear: true });
    save(K.email, null);
    save(K.queue, null);
    setMe(null);
  }, []);
  const signedIn = !!me;
  useEffect(() => {
    if (!signedIn) return;
    startSync((m, path, body) => api(m, path, body), signedOut);
    return () => stopSync();
  }, [signedIn, signedOut]);
  const [guest, setGuest] = useState(() => load(K.guest, false));
  const beGuest = (on: boolean) => (save(K.guest, on || null), setGuest(on));
  if (!ready) return <main className="st"><div className="st-muted">Loading…</div></main>;
  // Signed out and not a guest yet: the front door. Sign in, make an account, or continue as a guest.
  if (!signedIn && !guest) return <Welcome onSignedIn={(e) => (save(K.email, e), setEmail(e), beGuest(false), void refresh())} onGuest={() => beGuest(true)} />;
  return (
    <main className="st">
      <header className="st-head">
        <Link href="/" className="st-brand">Classmate</Link>
        <span className="st-muted">Tasks and focus timer</span>
        <button className="btn dark sm st-get" onClick={() => openDownload()}>Get the app</button>
      </header>
      {signedIn ? (
        <div className="st-banner" role="note">
          <b>This is a small part of Classmate.</b> On the web you get your tasks and focus timer. Talking to Classmate, Classmate Voice, Auto mode, notes and quizzes are in the free app.
          <button className="btn link sm" onClick={() => openDownload()}>See what the app does</button>
        </div>
      ) : (
        <div className="st-banner st-guest" role="note">
          <b>You’re a guest.</b> Your tasks and timer stay in this browser only, and nothing else works. Make a free account to keep them everywhere and to use Classmate in the app.
          <button className="btn dark sm" onClick={() => beGuest(false)}>Sign in or make an account</button>
        </div>
      )}
      <div className="st-grid">
        <section>
          <PomodoroCard signedIn={signedIn} onFocus={refresh} />
          <TasksCard />
          <LockedFeatures />
        </section>
        <aside>
          {me ? <AccountCard me={me} email={email} onChange={refresh} onSignedOut={signedOut} /> : <SignInCard onDone={(e) => (save(K.email, e), setEmail(e), void refresh())} />}
          <p className="st-note">
            {me
              ? 'Your tasks and timer are the same here, on your Mac and on your iPhone. A timer you start on one shows on the others. Signing out removes them from this browser; they stay on your account.'
              : 'Signed out, your tasks and timer stay in this browser only. Sign in to see the ones from your Mac and iPhone here, and to count your focus time.'}{' '}
            Everything else Classmate does is in the free app.
          </p>
        </aside>
      </div>
    </main>
  );
}

function PomodoroCard({ signedIn, onFocus }: { signedIn: boolean; onFocus: () => void }) {
  const [lengths, setLengths] = useState(() => load(K.lengths, { work: 25, rest: 5, rounds: 4 }));
  const { timer } = useStudy();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    // A new or changed timer (here or from another device) redraws at once, then every half second while it runs.
    const first = window.setTimeout(() => setNow(Date.now()), 0);
    const i = timer && !timer.pausedAt ? window.setInterval(() => setNow(Date.now()), 500) : null;
    return () => {
      window.clearTimeout(first);
      if (i) window.clearInterval(i);
    };
  }, [timer]);
  const ph = timer ? phaseAt(timer, now) : null;
  const flushQueue = useCallback(async () => {
    const q = load<{ id: string; day: string; minutes: number }[]>(K.queue, []);
    if (!q.length || !signedIn) return;
    try {
      await api('POST', 'me/focus', { sessions: q.slice(0, 50) });
      save(K.queue, load<unknown[]>(K.queue, []).slice(Math.min(50, q.length)));
      onFocus();
    } catch {
      /* kept for next time */
    }
  }, [signedIn, onFocus]);
  useEffect(() => {
    const t = window.setTimeout(() => void flushQueue(), 0);
    return () => window.clearTimeout(t);
  }, [flushQueue]);
  // A work block just ended: count it (signed in only), chime, and notify if allowed.
  const lastPhase = useRef<string>('');
  useEffect(() => {
    if (!timer || !ph) return;
    const done = workDone(timer, now);
    const counted = timer.counted ?? 0;
    if (done > counted) {
      markCounted(done);
      if (signedIn) {
        const t = timer;
        // Same id as the Mac gives this block, so it counts once however many devices showed the timer.
        void Promise.all(
          Array.from({ length: done - counted }, async (_, i) => {
            const endAt = t.startedAt + ((counted + i) * (t.work + t.rest) + t.work) * MIN;
            return { id: await focusId(t.startedAt, endAt), day: localDay(endAt), minutes: t.work };
          }),
        ).then((fresh) => {
          save(K.queue, [...load<unknown[]>(K.queue, []), ...fresh].slice(-500));
          void flushQueue();
        });
      }
    }
    const key = `${timer.startedAt}:${ph.phase}:${ph.round}`;
    if (lastPhase.current && lastPhase.current.split(':')[0] === String(timer.startedAt) && lastPhase.current !== key) {
      chime();
      const title = ph.phase === 'rest' ? `Break · ${timer.rest} min` : ph.phase === 'work' ? `Focus · round ${ph.round}` : timer.label ? `${timer.label} done` : 'Session done';
      if (typeof Notification !== 'undefined' && Notification.permission === 'granted') new Notification(title, { body: ph.phase === 'done' ? (timer.rounds > 1 ? `${timer.rounds} × ${timer.work} min. Nice work.` : `${timer.work} min.`) : 'Classmate timer' });
    }
    if (ph.phase === 'done') setTimer(null); // every device clears a finished timer the same way, so they agree
    lastPhase.current = key;
  }, [now, timer, ph, signedIn, flushQueue]);
  useEffect(() => {
    const what = timer?.label || (ph?.phase === 'work' ? 'Focus' : 'Break');
    document.title = timer && ph && ph.phase !== 'done' ? `${mmss(ph.remainingMs)} · ${what} · Classmate` : 'Classmate';
  }, [timer, ph]);

  const start = () => {
    lastPhase.current = '';
    save(K.lengths, lengths);
    setTimer({ ...lengths, startedAt: Date.now(), counted: 0 });
    if (typeof Notification !== 'undefined' && Notification.permission === 'default') void Notification.requestPermission();
  };
  const pause = () => timer && !timer.pausedAt && setTimer({ ...timer, pausedAt: Date.now() });
  const resume = () => {
    if (!timer?.pausedAt) return;
    const t: Timer = { ...timer, startedAt: timer.startedAt + (Date.now() - timer.pausedAt) };
    delete t.pausedAt;
    lastPhase.current = '';
    setTimer(t);
  };
  const stop = () => setTimer(null);
  const num = (k: 'work' | 'rest' | 'rounds', lo: number, hi: number) => (
    <label className="st-num">
      <span>{k === 'work' ? 'Focus' : k === 'rest' ? 'Break' : 'Rounds'}</span>
      <input type="number" min={lo} max={hi} value={lengths[k]} onChange={(e) => setLengths({ ...lengths, [k]: Math.min(hi, Math.max(lo, Math.round(Number(e.target.value) || lo))) })} />
      {k !== 'rounds' && <small>min</small>}
    </label>
  );
  const single = timer && timer.rounds === 1 && timer.rest === 0;
  return (
    <div className="st-card">
      <h2 className="st-title">{single ? timer.label || 'Timer' : 'Pomodoro'}</h2>
      {timer && ph && ph.phase !== 'done' ? (
        <>
          <div className="st-clock" aria-live="polite">{mmss(ph.remainingMs)}</div>
          <div className="st-muted st-center">{timer.pausedAt ? 'Paused' : single ? `${timer.work} min` : ph.phase === 'work' ? `Focus · round ${ph.round} of ${timer.rounds}` : `Break · then round ${ph.round + 1}`}</div>
          <div className="st-row st-center">
            {timer.pausedAt ? <button className="btn dark sm" onClick={resume}>Resume</button> : <button className="btn dark sm" onClick={pause}>Pause</button>}
            <button className="btn light sm" onClick={stop}>Stop</button>
          </div>
          {signedIn && <p className="st-muted st-center st-small">Also showing on your other signed-in devices.</p>}
        </>
      ) : (
        <>
          <div className="st-row">{num('work', 5, 180)}{num('rest', 1, 60)}{num('rounds', 1, 12)}</div>
          <button className="btn dark sm" onClick={start}>Start focusing</button>
        </>
      )}
    </div>
  );
}

function chime() {
  try {
    const ctx = new AudioContext();
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.frequency.value = 880;
    g.gain.setValueAtTime(0.0001, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.2, ctx.currentTime + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.9);
    o.connect(g).connect(ctx.destination);
    o.start();
    o.stop(ctx.currentTime + 0.9);
  } catch {
    /* no audio */
  }
}

function TasksCard() {
  const { tasks } = useStudy();
  const [title, setTitle] = useState('');
  const [due, setDue] = useState('');
  const add = () => {
    const t = title.trim().slice(0, 300);
    if (!t) return;
    setTasks((all) => [{ id: uid(), title: t, done: false, at: due ? dayToAt(due) : null, dayOnly: !!due, createdAt: Date.now(), source: 'you', ref: null }, ...all]);
    setTitle('');
    setDue('');
  };
  const today = localDay();
  const open = useMemo(() => tasks.filter((t) => !t.done).sort((a, b) => (a.at ?? Infinity) - (b.at ?? Infinity) || b.createdAt - a.createdAt), [tasks]);
  const done = useMemo(() => tasks.filter((t) => t.done && t.doneAt && localDay(t.doneAt) === today), [tasks, today]);
  const dueLabel = (t: Task) => {
    const d = localDay(t.at!);
    const time = t.dayOnly ? '' : ` ${new Date(t.at!).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}`;
    if (d < today) return 'Overdue';
    return (d === today ? 'Today' : new Date(t.at!).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })) + time;
  };
  return (
    <div className="st-card">
      <h2 className="st-title">Tasks</h2>
      <form className="st-row" onSubmit={(e) => (e.preventDefault(), add())}>
        <input className="st-input st-grow" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Add a task, like “bio lab write-up”" aria-label="New task" maxLength={300} />
        <input className="st-input" type="date" value={due} onChange={(e) => setDue(e.target.value)} aria-label="Due date" />
        <button className="btn dark sm" disabled={!title.trim()}>Add</button>
      </form>
      {open.length === 0 && <p className="st-muted">Nothing to do. Add the next thing on your list.</p>}
      <ul className="st-list">
        {open.map((t) => (
          <li key={t.id}>
            <input type="checkbox" checked={false} onChange={() => setTasks((all) => all.map((x) => (x.id === t.id ? { ...x, done: true, doneAt: Date.now() } : x)))} aria-label={`Done: ${t.title}`} />
            <span className="st-grow">{t.title}</span>
            {t.at !== null && <span className={`st-due${localDay(t.at) < today ? ' late' : ''}`}>{dueLabel(t)}</span>}
            <button className="st-x" onClick={() => setTasks((all) => all.filter((x) => x.id !== t.id))} aria-label={`Delete ${t.title}`}>×</button>
          </li>
        ))}
      </ul>
      {done.length > 0 && (
        <>
          <div className="st-sub">Done today</div>
          <ul className="st-list done">
            {done.map((t) => (
              <li key={t.id}>
                <input type="checkbox" checked onChange={() => setTasks((all) => all.map((x) => (x.id === t.id ? { ...x, done: false, doneAt: undefined } : x)))} aria-label={`Not done: ${t.title}`} />
                <span className="st-grow">{t.title}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

// ---------- the front door (signed out, not a guest) ----------
function Welcome({ onSignedIn, onGuest }: { onSignedIn: (email: string) => void; onGuest: () => void }) {
  const device = useDevice();
  const phone = device === 'iphone' || device === 'ipad' || device === 'android';
  return (
    <main className="st st-welcome">
      <header className="st-head">
        <Link href="/" className="st-brand">Classmate</Link>
      </header>
      <div className="st-welcome-grid">
        <section>
          <h1 className="st-welcome-title">Sign in to Classmate</h1>
          <p className="st-muted">One account for the app and the web. We email you a 6-digit code; there’s no password.</p>
          <SignInCard onDone={onSignedIn} />
          <button className="btn link st-guest-btn" onClick={onGuest}>Continue as a guest</button>
          <p className="st-note">As a guest you get a task list and a focus timer in this browser. That’s all: no sync, and none of Classmate itself.</p>
        </section>
        <aside className="st-card st-welcome-app">
          <h2 className="st-title">{phone ? 'Classmate is better in the app' : 'Classmate lives in the app'}</h2>
          <p className="st-muted">{phone ? 'Get it on your phone: ask anything, snap your homework, plan your week.' : 'Say “Hey Classmate” from any app, talk instead of type with Classmate Voice, and hand off the setup to Auto mode. Free.'}</p>
          <GetApp />
        </aside>
      </div>
    </main>
  );
}

function SignInCard({ onDone }: { onDone: (email: string) => void }) {
  const [step, setStep] = useState<'email' | 'code' | 'about'>('email');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [ticket, setTicket] = useState('');
  const [age, setAge] = useState('');
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setMsg('');
    try {
      await fn();
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const send = () => run(async () => (await api('POST', 'auth/start', { email }), setStep('code'), setCode('')));
  const check = (c = code) =>
    run(async () => {
      const r = await api<{ signupTicket?: string }>('POST', 'auth/verify', { email, code: c });
      if (r.signupTicket) {
        setTicket(r.signupTicket);
        setStep('about');
      } else onDone(email.trim().toLowerCase());
    });
  const create = () => run(async () => (await api('POST', 'auth/signup', { ticket, ageBand: age, agree }), onDone(email.trim().toLowerCase())));
  return (
    <div className="st-card">
      <h2 className="st-title">{step === 'about' ? 'One last thing' : 'Sign in'}</h2>
      {step === 'email' && (
        <form onSubmit={(e) => (e.preventDefault(), void send())}>
          <p className="st-muted">We email you a 6-digit code. No password.</p>
          <input className="st-input st-full" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@email.com" aria-label="Email" />
          <button className="btn dark sm st-mt" disabled={busy || !email.trim()}>{busy ? 'Sending…' : 'Email me a code'}</button>
        </form>
      )}
      {step === 'code' && (
        <form onSubmit={(e) => (e.preventDefault(), void check())}>
          <p className="st-muted">We sent a code to <b>{email.trim()}</b>. It works for 10 minutes.</p>
          <input className="st-input st-code" inputMode="numeric" autoComplete="one-time-code" value={code} aria-label="Code"
            onChange={(e) => {
              const v = e.target.value.replace(/\D/g, '').slice(0, 6);
              setCode(v);
              if (v.length === 6 && !busy) void check(v);
            }} placeholder="000000" />
          <div className="st-row st-mt">
            <button className="btn dark sm" disabled={busy || code.length !== 6}>{busy ? 'Checking…' : 'Continue'}</button>
            <button type="button" className="btn link sm" disabled={busy} onClick={() => void send()}>New code</button>
            <button type="button" className="btn link sm" onClick={() => (setStep('email'), setMsg(''))}>Other email</button>
          </div>
        </form>
      )}
      {step === 'about' && (
        <div>
          <p className="st-muted">This email is new to Classmate, so this makes your account.</p>
          <div className="st-sub">How old are you?</div>
          <div className="st-row">
            {[['under13', 'Under 13'], ['13-17', '13 to 17'], ['18+', '18 or older']].map(([v, l]) => (
              <button key={v} type="button" className={`st-chip${age === v ? ' on' : ''}`} onClick={() => setAge(v)}>{l}</button>
            ))}
          </div>
          {age === 'under13' && <p className="st-muted">Classmate accounts are for students 13 and older. The tasks and timer here still work without one.</p>}
          <label className="st-check">
            <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
            <span>I agree to the <a href="/terms" target="_blank">Terms</a> and the <a href="/privacy" target="_blank">Privacy Policy</a>.{age === '13-17' && ' If you’re under 18, check them with a parent or guardian.'}</span>
          </label>
          <button className="btn dark sm" disabled={busy || !agree || (age !== '13-17' && age !== '18+')} onClick={() => void create()}>{busy ? 'Making your account…' : 'Make my account'}</button>
        </div>
      )}
      {msg && <p className="st-err" role="alert">{msg}</p>}
    </div>
  );
}

const GRADES: [string, string][] = [['6', '6th grade'], ['7', '7th grade'], ['8', '8th grade'], ['9', '9th grade'], ['10', '10th grade'], ['11', '11th grade'], ['12', '12th grade'], ['college', 'College'], ['other', 'Something else']];
const PLATFORM: Record<string, string> = { mac: 'Mac', windows: 'Windows PC', linux: 'Linux', ios: 'iPhone', web: 'Web browser' };

function AccountCard({ me, email, onChange, onSignedOut }: { me: Me; email: string; onChange: () => void; onSignedOut: () => void }) {
  const [devices, setDevices] = useState<Device[] | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [msg, setMsg] = useState('');
  const loadDevices = useCallback(() => void api<{ devices: Device[] }>('GET', 'me/devices').then((r) => setDevices(r.devices)).catch(() => setDevices(null)), []);
  useEffect(loadDevices, [loadDevices]);
  const act = async (fn: () => Promise<unknown>) => {
    setMsg('');
    try {
      await fn();
    } catch (e) {
      setMsg((e as Error).message);
    }
  };
  const [opened] = useState(() => Date.now());
  const since = localDay(opened - 6 * 86_400_000);
  const today = localDay(opened);
  const week = me.focus.filter((f) => f.day >= since).reduce((n, f) => n + f.minutes, 0);
  const todayMin = me.focus.find((f) => f.day === today)?.minutes ?? 0;
  const goal = me.profile.focusGoalMin;
  const out = () => act(async () => (await api('POST', 'auth/signout'), onSignedOut()));
  return (
    <div className="st-card">
      <h2 className="st-title">Your account</h2>
      <p className="st-muted">{email ? <>Signed in as <b>{email}</b>.</> : 'Signed in.'} Age {me.account.ageBand === '18+' ? '18 or older' : '13 to 17'}.</p>
      <div className="st-stat">
        <div><b>{todayMin}</b><span>min focused today{goal ? ` of ${goal}` : ''}</span></div>
        <div><b>{week}</b><span>min this week</span></div>
      </div>
      {goal ? <div className="st-bar"><i style={{ width: `${Math.min(100, (todayMin / goal) * 100)}%` }} /></div> : null}
      <label className="st-field">
        <span>Grade</span>
        <select className="st-input" value={me.profile.grade ?? ''} onChange={(e) => void act(async () => (await api('PATCH', 'me/profile', { grade: e.target.value || null }), onChange()))}>
          <option value="">Not set</option>
          {GRADES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
      </label>
      <label className="st-field">
        <span>Daily focus goal</span>
        <select className="st-input" value={goal ?? ''} onChange={(e) => void act(async () => (await api('PATCH', 'me/profile', { focusGoalMin: e.target.value ? Number(e.target.value) : null }), onChange()))}>
          <option value="">No goal</option>
          {[30, 50, 75, 100, 125, 150, 200, 250].map((m) => <option key={m} value={m}>{m} min a day</option>)}
        </select>
      </label>
      <div className="st-sub">Signed in on</div>
      <ul className="st-list">
        {(devices ?? []).map((d) => (
          <li key={d.id}>
            <span className="st-grow">{PLATFORM[d.platform] ?? d.platform}{d.current ? ' (this one)' : ''}<small className="st-muted"> · last used {new Date(d.lastUsedAt).toLocaleDateString()}</small></span>
            {!d.current && <button className="btn link sm" onClick={() => void act(async () => (await api('DELETE', `me/devices/${d.id}`), loadDevices()))}>Sign out</button>}
          </li>
        ))}
      </ul>
      <div className="st-row st-mt">
        <button className="btn light sm" onClick={() => void out()}>Sign out</button>
        {/* A file download from the API, not a page: Link would try to route to it. */}
        <a className="btn link sm" href="/api/account/me/export" download>Download my data</a>
        {confirm ? (
          <>
            <button className="btn link sm" onClick={() => setConfirm(false)}>Keep it</button>
            <button className="btn sm st-danger" onClick={() => void act(async () => (await api('DELETE', 'me', { confirm: 'DELETE' }), onSignedOut()))}>Delete for good</button>
          </>
        ) : <button className="btn link sm" onClick={() => setConfirm(true)}>Delete account</button>}
      </div>
      {msg && <p className="st-err" role="alert">{msg}</p>}
    </div>
  );
}
