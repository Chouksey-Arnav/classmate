import Link from 'next/link';
import type { CSSProperties } from 'react';
import { SCREENS } from '@/components/landing/live/timing.js';
import { Mark } from '@/components/landing/one-moment/Mark';
import { Motion } from '@/components/landing/one-moment/Motion';
import { SUPPORT_EMAIL } from '@/lib/site';
import '@/components/landing/one-moment/landing.css';

// Rule for every line on this page: only claim what the desktop app (apps/desktop) does today. See docs/PRODUCT.md,
// "Desktop app". Anything else says "Coming next" right beside it: take that label off only when the feature ships. No
// invented users, schools or stats, and no "first", "only" or "nobody else".
//
// The page is short on purpose: three screens of scrolling, made to be understood in a few seconds on a video. It makes one point
// (AI can explain any lesson, but it wasn't in your class) and shows one live 3D moment behind it: your empty desk, your friends'
// notes flying to it, the lesson they turn into, and the next morning. Each thing in the picture uses an example of its own.
// Setup, questions and what's planned live on /start.
//
// The picture is drawn live (components/landing/live). The words over it are ordinary page text, there from the start. With
// Reduce Motion, or where a browser can't draw it, still pictures of the same five moments stand in.
type Moment = { shot: string; alt: string; tone: 'dark' | 'light'; title: string; turn?: string; text: string; note?: string };
const MOMENTS: Moment[] = [
  {
    shot: 'first',
    alt: 'A classroom with one empty orange desk in a patch of sun. Pages of friends’ notes float toward it.',
    tone: 'dark',
    title: 'AI can explain any lesson.',
    turn: 'But it wasn’t in your class.',
    text: 'Miss a day? Show Classmate your friends’ notes. It teaches you what you missed.',
  },
  { shot: 'missed', alt: 'The same desk, empty. The board says Tuesday.', tone: 'dark', title: 'You missed Tuesday.', text: 'Class went on without you.' },
  {
    shot: 'friends',
    alt: 'Notes lift off every other desk and circle the empty one.',
    tone: 'dark',
    title: 'Your friends were there.',
    text: 'So Classmate starts with their notes.',
    note: 'You show it the notes. Coming next: it asks your friends for you.',
  },
  {
    shot: 'teaches',
    alt: 'Three cards about one lesson, why leaves turn yellow: what three friends wrote down, a chat that asks small questions, and a quiz answered right.',
    tone: 'dark',
    title: 'It teaches you what you missed.',
    text: 'It puts the notes together, asks you small questions, then checks you’ve got it.',
  },
  { shot: 'ready', alt: 'Morning light fills the classroom. The board says Wednesday.', tone: 'light', title: 'Walk in ready.', text: 'Tuesday’s lesson, learned before Wednesday’s class.', note: 'Classmate also keeps your homework list and reminds you what’s due.' },
];
const vars = { '--screens': SCREENS } as CSSProperties;

export default function Home() {
  return (
    <div className="lp" id="top" data-tone="dark">
      <Motion />
      <a className="lp-skip" href="/start">
        Skip to getting the app
      </a>
      <header className="lp-nav">
        <a className="lp-brand" href="#top" aria-label="Classmate, back to top">
          <Mark />
          Classmate
        </a>
        <Link href="/start#questions">Questions</Link>
        <Link className="lp-btn" href="/start">
          Get it free
        </Link>
      </header>

      <main className="lp-story" style={vars}>
        <div className="lp-scene">
          <canvas className="lp-live" aria-hidden />
          {MOMENTS.map(({ shot, alt, tone, title, turn, text, note }, i) => {
            const Title = i ? 'h2' : 'h1';
            return (
              <section className={i ? 'lp-cap' : 'lp-cap on'} key={shot} data-stop={i} data-tone={tone}>
                <picture>
                  <source media="(max-width: 760px), (max-aspect-ratio: 9/10)" srcSet={`/landing/${shot}-phone.jpg`} />
                  <img src={`/landing/${shot}.jpg`} alt={alt} loading={i ? 'lazy' : undefined} fetchPriority={i ? undefined : 'high'} width={1600} height={900} />
                </picture>
                <div>
                  <Title>
                    {title} {turn && <span>{turn}</span>}
                  </Title>
                  <p>{text}</p>
                  {note && <p className="lp-fine">{note}</p>}
                  {(i === 0 || i === MOMENTS.length - 1) && (
                    <div className="lp-go">
                      <Link className="lp-btn" href="/start">
                        Get it free
                      </Link>
                      <span>A study app for Mac and Windows</span>
                    </div>
                  )}
                </div>
              </section>
            );
          })}
          <div className="lp-dots" role="group" aria-label="Parts of the page">
            {MOMENTS.map(({ title }, i) => (
              <button type="button" key={title} data-go={i} aria-label={title} className={i ? undefined : 'on'} />
            ))}
          </div>
          <button type="button" className="lp-play" data-play hidden>
            Pause
          </button>
        </div>
      </main>

      <footer className="lp-foot">
        <span>© 2026 Classmate</span>
        <Link href="/start">Set it up</Link>
        <Link href="/web">Tasks &amp; timer</Link>
        <Link href="/support">Support</Link>
        <a href={`mailto:${SUPPORT_EMAIL}`}>Email us</a>
        <Link href="/privacy">Privacy</Link>
        <Link href="/terms">Terms</Link>
      </footer>
    </div>
  );
}
