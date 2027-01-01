'use client';
// "Classmate lives in the app." The web is the front door (landing page, sign-in, your account); the real features
// (Hey Classmate, Classmate Voice, Auto mode, notes, quizzes) only run in the Mac app. So on every page of the site
// this comes up: a few seconds after you open one of its other pages, again every couple of minutes while you keep browsing on the web,
// and the moment you click any feature that only the app has (openDownload()).
//
// Never on a timer on the landing page: its last screen is already the download, and a popup would land on top of the story.
// Never on the legal and support pages: people (and app reviewers) must be able to read those without a popup.
// Never once the app was downloaded from this browser in the last day (then it says "open the app" instead, briefly).
import { usePathname } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { GetApp, getAppTitle, useDevice } from '@/components/landing/GetApp';

const FIRST_MS = 6_000;
const AGAIN_MS = 90_000;
const SKIP = /^\/(privacy|terms|support)(\/|$)/;
const DOWNLOADED_KEY = 'classmate.downloadedAt.v1';
type Reason = { title: string; body: string } | null;

const DEFAULT: NonNullable<Reason> = {
  title: 'Classmate works in the app.',
  body: 'The web is just your tasks, timer and account. Say “Hey Classmate” from any app, talk instead of type with Classmate Voice, let Auto mode do the setup while you’re away, and get real notes and quizzes: all of it is in the free Mac app.',
};
const PHONE: NonNullable<Reason> = {
  title: 'Download the phone app.',
  body: 'Classmate on your iPhone: ask it anything, snap your homework, and plan your week. The web only has your tasks and timer.',
};

/** Open the popup from anywhere on the page (a locked feature, a "Try it" button). */
export function openDownload(feature?: { title: string; body: string }) {
  window.dispatchEvent(new CustomEvent('classmate:download', { detail: feature ?? null }));
}

export function DownloadNudge() {
  const path = usePathname() ?? '/';
  const device = useDevice();
  const phone = device === 'iphone' || device === 'ipad';
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<Reason>(null);
  const timer = useRef<number | null>(null);
  const skip = SKIP.test(path);

  const skipRef = useRef(skip || path === '/');
  const schedule = useCallback((ms: number) => {
    if (timer.current) window.clearTimeout(timer.current);
    const tick = () => {
      if (skipRef.current) return;
      // Not while they're typing (signing in, adding a task): wait for a calmer moment.
      const el = document.activeElement;
      if (el && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) return void (timer.current = window.setTimeout(tick, 15_000));
      if (document.visibilityState !== 'visible') return void (timer.current = window.setTimeout(tick, AGAIN_MS));
      setReason(null);
      setOpen(true);
    };
    if (!skipRef.current) timer.current = window.setTimeout(tick, ms);
  }, []);

  useEffect(() => {
    skipRef.current = skip || path === '/';
    schedule(recentlyDownloaded() ? AGAIN_MS * 3 : FIRST_MS);
    return () => void (timer.current && window.clearTimeout(timer.current));
  }, [path, skip, schedule]);

  useEffect(() => {
    const onAsk = (e: Event) => {
      setReason((e as CustomEvent<Reason>).detail);
      setOpen(true);
    };
    window.addEventListener('classmate:download', onAsk);
    return () => window.removeEventListener('classmate:download', onAsk);
  }, []);

  const close = useCallback(() => {
    setOpen(false);
    schedule(AGAIN_MS);
  }, [schedule]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, close]);

  if (!open || skip) return null;
  const r = reason ?? (phone ? PHONE : DEFAULT);
  return (
    <div className="nudge-backdrop" onClick={close} role="presentation">
      <div className="nudge" role="dialog" aria-modal="true" aria-labelledby="nudge-title" onClick={(e) => e.stopPropagation()}>
        <button className="nudge-x" onClick={close} aria-label="Close">×</button>
        <div className="nudge-badge">{phone ? 'For iPhone' : device === 'android' ? getAppTitle(device) : device === 'windows' ? 'Free for Windows' : 'Free for Mac'}</div>
        <h2 id="nudge-title" className="nudge-title">{r.title}</h2>
        <p className="nudge-body">{r.body}</p>
        {!phone && (
          <ul className="nudge-list">
            <li><b>Hey Classmate</b> from any app, out loud</li>
            <li><b>Classmate Voice</b>: talk, and it types for you, on your computer only</li>
            <li><b>Auto mode</b> opens the links, reads the articles and sets up the work</li>
            <li><b>Notes and quizzes</b> built from what you’re studying</li>
          </ul>
        )}
        <div onClick={() => rememberDownload()}>
          <GetApp />
        </div>
        <button className="nudge-later" onClick={close}>Keep browsing</button>
      </div>
    </div>
  );
}

function recentlyDownloaded() {
  try {
    return Date.now() - Number(localStorage.getItem(DOWNLOADED_KEY) ?? 0) < 86_400_000;
  } catch {
    return false;
  }
}
function rememberDownload() {
  try {
    localStorage.setItem(DOWNLOADED_KEY, String(Date.now()));
  } catch {
    /* private mode */
  }
}
