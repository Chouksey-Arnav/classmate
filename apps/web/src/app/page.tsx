import Link from 'next/link';
import type { CSSProperties } from 'react';
import { Download } from '@/components/landing/Download';
import { SCREENS } from '@/components/landing/live/timing.js';
import { Mark } from '@/components/landing/missed-day/Mark';
import { MissedDay } from '@/components/landing/missed-day/MissedDay';
import { SUPPORT_EMAIL } from '@/lib/site';
import '@/components/landing/missed-day/landing.css';

// Rule for every line on this page: only claim what the desktop app (apps/desktop) does today. See docs/PRODUCT.md,
// "Desktop app". Anything else says "Planned" right beside it: take that label off only when the feature ships. No
// invented users, schools or stats. No "first AI agent".
//
// The order: what Classmate is and the four things it does, in plain view on the first screen; why not just a chatbot; then the
// live 3D story at the bottom; then the download and the FAQ. Someone who has never heard of the app should get it from the
// first screen alone, so every word there is plain, and no school system or country is assumed.
//
// The picture behind the first screen and the story is drawn live (components/landing/live). The words over it are ordinary page
// text, there from the start. With Reduce Motion, or where a browser can't draw it, still pictures of the same moments stand in.

const FAQ: [string, string][] = [
  [
    'How does it know what’s due?',
    'You tell it, out loud or by typing. If your class uses Google Classroom and your school allows it, you can connect that too, and new homework lands on your list with its due date. Other school sites, like Canvas, aren’t connected yet.',
  ],
  [
    'What else can it do?',
    'It looks at your screen or your paper and finds where your work went off track. Say “remind me at 9 to turn in the lab” and it chimes at 9. The focus timer remembers how long you like to work and how long you like to rest.',
  ],
  [
    'Is using Classmate cheating?',
    'Learn mode explains, quizzes you and gives you the next step when you’re stuck. Auto mode can also finish work for you, or only set it up so you write it: you choose in Settings. It never takes a test for you, and it asks before it submits, sends, buys or deletes. Follow your school’s rules on AI, and stick to Learn mode for anything graded.',
  ],
  [
    'Do I need an AI key?',
    'For now, yes, your own, and a free Gemini key runs all of it. Google only lets adults (18+) hold one, so if you’re under 18, a parent or guardian sets it up. The key is encrypted on your computer and goes only to Google.',
  ],
  [
    'Who sees what I tell it?',
    'Your notes, links and memory stay on your computer. A question, plus a screenshot or photo if you asked it to look, goes to the AI company behind your key, only to answer you. “Hey Classmate” listening runs on your computer and sends nothing. Classmate doesn’t sell your data or show ads.',
  ],
  [
    'Why does my Mac say it can’t check Classmate?',
    'This is a free test build, and it isn’t notarized by Apple yet. The first time you open it, macOS blocks it. Go to System Settings → Privacy & Security, scroll down, and click Open Anyway. You only do this once per install.',
  ],
  [
    'Does it store my passwords?',
    'Only if you add one in the Logins tab, and that’s off until you do. Passwords are encrypted by your Mac’s keychain (on Windows, by Windows’ own data protection), never shown to the AI, and filled only on the exact https site you saved. Check your school’s rules before saving a school login.',
  ],
  [
    'Which permissions does it ask for, and why?',
    'Microphone for “Hey Classmate”. Screen Recording to look at your screen when you ask. Accessibility to click and type for you. Camera only when you show it paper. Skip any of them and the rest still works.',
  ],
];

// The four things Classmate does. The picture behind the first screen acts them out in this order.
const JOBS: [string, string][] = [
  ['It remembers', 'Say what’s due, and it’s on your list.'],
  ['It reminds you', 'It speaks up before it’s too late.'],
  ['It teaches you', 'Stuck? It asks smaller questions until you get it.'],
  ['It quizzes you', 'It turns your notes into a practice test.'],
];
// The story, stop by stop. tone says whether the words sit on a light or a dark part of the picture.
const DAY: { stop: number | 'way'; shot?: string; tone: 'light' | 'dark'; time: string; title: string; text: string; note?: string }[] = [
  { stop: 0, shot: 'late', tone: 'light', time: 'Without Classmate', title: 'You forgot your homework.', text: 'So you rush it at lunch. You don’t eat, and you don’t learn it.' },
  { stop: 'way', tone: 'dark', time: 'One day earlier', title: 'Start again.\nNow with Classmate.', text: '' },
  { stop: 1, shot: 'class', tone: 'light', time: 'With Classmate', title: 'Tell it once.', text: 'Say what’s due, or type it. Now Classmate remembers, so you don’t have to.' },
  { stop: 2, shot: 'desk', tone: 'dark', time: '7:30 that evening', title: 'It reminds you.', text: 'You forgot. Classmate didn’t. Ask, and it opens what you need to start.' },
  { stop: 3, shot: 'page', tone: 'light', time: 'Stuck on question 7', title: 'It helps you think.', text: 'It doesn’t hand you the answer. It asks something smaller, then the next thing, until you get there yourself.', note: 'That’s Learn mode. It looks at your screen or paper only when you ask.' },
  { stop: 4, shot: 'quiz', tone: 'dark', time: 'Before bed', title: 'It checks you know it.', text: 'Your own notes become a quiz. Get one wrong, and it tells you why.' },
  { stop: 5, shot: 'lunch', tone: 'light', time: 'The next day', title: 'Same lunch. Two different days.', text: '' },
];
// A typical chatbot, next to Classmate in Learn mode.
const VERSUS: [string, string][] = [
  ['Usually waits for you to ask.', 'Reminds you first.'],
  ['Doesn’t keep your homework list.', 'Keeps your list, with what’s due when.'],
  ['You copy, paste and explain.', 'Looks at your screen or paper when you ask it to.'],
  ['Often gives you the whole answer.', 'Gives you a small step. Then it’s your turn.'],
];
// Not built yet. Move one out of here only when it ships.
const NEXT = ['Asks after class if there’s homework', 'Fits homework around your games', 'Finds a similar question you solved before', 'Study calls with your classmates'];
const at = (vars: Record<string, number>) => vars as CSSProperties;

// Headings whose words come up one after another, and sentences that ink themselves in as you scroll to them.
const Up = ({ children }: { children: string }) => (
  <h2 className="lp-rise lp-up">
    {children.split(' ').map((w, i) => (
      <span key={i}>
        <i style={at({ '--w': i })}>{w}</i>{' '}
      </span>
    ))}
  </h2>
);
// A still of one stop, in the shape of the screen it's on. It shows when the live scene can't run, or when Reduce Motion is on.
function Shot({ name }: { name: string }) {
  return (
    <picture>
      <source media="(max-width: 760px), (max-aspect-ratio: 9/10)" srcSet={`/landing/${name}-phone.jpg`} />
      <img src={`/landing/${name}.jpg`} alt="" loading="lazy" width={1600} height={900} />
    </picture>
  );
}

export default function Home() {
  return (
    <div className="lp" id="top" data-view="hero">
      <MissedDay />
      <canvas className="lp-live" aria-hidden />
      <div className="lp-veil" aria-hidden />
      <button type="button" className="lp-play" data-play hidden>
        Pause
      </button>
      <noscript>
        <style>{'.lp .lp-rise { opacity: 1; transform: none } .lp .lp-up i { transform: none }'}</style>
      </noscript>
      <a className="lp-skip" href="#why">
        Skip to the page
      </a>
      <header className="lp-nav">
        <div className="lp-wrap">
          <a className="lp-brand" href="#top" aria-label="Classmate, back to top">
            <Mark />
            Classmate
          </a>
          <a href="#why">Why Classmate</a>
          <a href="#day">See it work</a>
          <a href="#faq">FAQ</a>
          <Link href="/web">Tasks &amp; timer</Link>
          <a className="lp-btn" href="#install">
            Download
          </a>
        </div>
      </header>

      <main>
        <section className="lp-hero">
          <div className="lp-cap on" data-tone="light">
            <picture>
              <source media="(max-width: 760px), (max-aspect-ratio: 9/10)" srcSet="/landing/first-phone.jpg" />
              <img src="/landing/first.jpg" alt="A student at a desk with a laptop. Classmate, a small dark pill with a logo, floats beside them and says: History homework, due tomorrow. I’ll remind you at 7:30." fetchPriority="high" />
            </picture>
            <div>
              <h1>An AI study partner for your homework.</h1>
              <p>Classmate is a free computer app for students who forget homework or get stuck on it. You just talk to it.</p>
              <ol className="lp-jobs">
                {JOBS.map(([name, text], i) => (
                  <li key={name}>
                    <button type="button" data-job={i} className={i === 0 ? 'on' : undefined}>
                      <strong>{name}</strong>
                      <span>{text}</span>
                    </button>
                  </li>
                ))}
              </ol>
              <div className="lp-go">
                <a className="lp-btn" href="#install">
                  Get it free
                </a>
                <span className="lp-plain">Mac and Windows. Setup needs a free Google AI key.</span>
              </div>
            </div>
          </div>
        </section>

        <section className="lp-why" id="why">
          <div className="lp-wrap">
            <div className="lp-top">
              <Up>Why not just use a chatbot?</Up>
              <p className="lp-lede lp-rise">A chatbot answers questions. Classmate helps you get the homework done, and understand it.</p>
            </div>
            <div className="lp-table lp-rise" role="table" aria-label="A chatbot next to Classmate">
              <div role="row">
                <span role="columnheader">A chatbot</span>
                <span role="columnheader">
                  <Mark /> Classmate
                </span>
              </div>
              {VERSUS.map(([them, us]) => (
                <div role="row" key={us}>
                  <span role="cell">{them}</span>
                  <span role="cell">{us}</span>
                </div>
              ))}
            </div>
            <div className="lp-next lp-rise">
              <b>Planned next</b>
              <ul>
                {NEXT.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        <section className="lp-story" id="day" data-tone="light" aria-label="One homework, without Classmate and with it" style={at({ '--screens': SCREENS })}>
          <div className="lp-scene">
            {DAY.map(({ stop, shot, tone, time, title, text, note }) => (
              <article className={stop === 5 ? 'lp-cap lp-both' : 'lp-cap'} key={stop} data-stop={stop} data-tone={tone}>
                {shot && <Shot name={shot} />}
                <div>
                  <small>{time}</small>
                  <h2>{title}</h2>
                  {text && <p>{text}</p>}
                  {note && <p className="lp-fine">{note}</p>}
                </div>
              </article>
            ))}
            <article className="lp-cap" data-stop={6} data-tone="dark">
              <Shot name="day" />
              <div>
                <h2>{'You do the homework. It helps you understand it.'}</h2>
                <p>Classmate remembers it, reminds you, teaches you and quizzes you.</p>
                <div className="lp-go">
                  <a className="lp-btn" href="#install">
                    Get it free
                  </a>
                </div>
              </div>
            </article>
            <div className="lp-dots" role="group" aria-label="Parts of the story">
              {[...DAY.filter(({ stop }) => stop !== 'way').map(({ title }) => title), 'The whole day'].map((title, i) => (
                <button type="button" key={title} data-go={i} aria-label={title} />
              ))}
            </div>
          </div>
        </section>

        <section className="lp-start lp-pad" id="install">
          <div className="lp-wrap">
            <div className="lp-top">
              <Up>Free, and still in testing.</Up>
              <p className="lp-lede lp-rise">For Mac and Windows. It’s a test build, so your computer asks you to approve it the first time.</p>
              <div className="lp-rise">
                <Download />
              </div>
            </div>
            <ol className="lp-steps">
              <li className="lp-rise">
                <h3>Open it</h3>
                <p>
                  Mac: drag Classmate into Applications, open it, click Done, then go to <b>System Settings → Privacy &amp; Security</b> and click <b>Open Anyway</b>. Windows: run
                  the installer, then <b>More info → Run anyway</b>.
                </p>
              </li>
              <li className="lp-rise" style={at({ '--d': 1 })}>
                <h3>Add a free AI key</h3>
                <p>The key is a code from Google that lets Classmate use its AI, called Gemini. Google only gives keys to adults, so if you’re under 18, a parent or guardian sets it up.</p>
              </li>
              <li className="lp-rise" style={at({ '--d': 2 })}>
                <h3>Say “Hey Classmate”</h3>
                <p>Switch this on in Settings → Voice. Or press ⌥⇧Space (Alt+Shift+Space on Windows), and talk or type.</p>
              </li>
            </ol>
            <div className="lp-rise" id="faq">
              {FAQ.map(([q, a]) => (
                <details key={q}>
                  <summary>{q}</summary>
                  <p>{a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>
      </main>

      <footer className="lp-foot">
        <div className="lp-wrap">
          <a className="lp-brand" href="#top">
            <Mark />
            Classmate
          </a>
          <Link href="/web">Log in</Link>
          <Link href="/support">Support</Link>
          <a href={`mailto:${SUPPORT_EMAIL}`}>Email us</a>
          <Link href="/privacy">Privacy</Link>
          <Link href="/terms">Terms</Link>
          <p>© 2026 Classmate. Mac and macOS are trademarks of Apple Inc. Classmate is not affiliated with Apple.</p>
        </div>
      </footer>
    </div>
  );
}
