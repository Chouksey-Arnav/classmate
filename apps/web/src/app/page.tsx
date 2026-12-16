import Link from 'next/link';
import type { ReactNode } from 'react';
import { PageEffects } from '@/components/landing/Chrome';
import { Download } from '@/components/landing/Download';
import { MacStage } from '@/components/landing/MacStage';
import { QuizSnip } from '@/components/landing/QuizSnip';
import { AwaySnip, HandsSnip, LearnSnip, PlanSnip, VaultSnip } from '@/components/landing/Snippets';
import { SUPPORT_EMAIL } from '@/lib/site';

// Rule for every line on this page: only claim what the Mac app (apps/desktop) does today. See docs/PRODUCT.md,
// "Desktop app". The website is the front door; everything happens in the app, so the page explains and downloads.
// No invented users, schools or stats. No "first AI agent for students".

const FEATURES: { tone: string; title: string; body: string; tryIt: string; snip: ReactNode }[] = [
  {
    tone: 'clay',
    title: 'Stuck? It looks at what you’re looking at',
    body: 'Ask about the question on your screen, or hold your paper up to the camera. Classmate finds where your work went off track and gives you the next step. Not the answer key.',
    tryIt: '“look at my screen, I’m stuck”',
    snip: <LearnSnip />,
  },
  {
    tone: 'plum',
    title: 'Opens things so you don’t have to hunt',
    body: 'Saved links first, then your installed apps, then the website. It can also click, type and scroll on command, and it stops the moment you say “stop”.',
    tryIt: '“open Perplexity”',
    snip: <HandsSnip />,
  },
  {
    tone: 'sand',
    title: 'Auto mode handles the setup while you’re away',
    body: 'Hand off the slow part: sorting files, gathering sources, building notes. It pauses as soon as you touch the mouse, asks before anything that submits or sends, and leaves a briefing in Notes.',
    tryIt: '“organise my bio notes while I shower”',
    snip: <AwaySnip />,
  },
  {
    tone: 'sage',
    title: 'Tasks, reminders and focus timers',
    body: 'A small task list sits in the corner of your screen. Reminders chime with a “Do it now” button, and Pomodoro remembers your work and break lengths.',
    tryIt: '“remind me to study bio at 9pm”',
    snip: <PlanSnip />,
  },
  {
    tone: 'slate',
    title: 'Quizzes and diagrams you can pin',
    body: 'Flows, timelines, worked math and tap-to-answer quizzes come with the answer when they help. Pin one beside your work, or sketch on top of your screen.',
    tryIt: '“quiz me on the cell cycle”',
    snip: <QuizSnip />,
  },
  {
    tone: 'clay',
    title: 'Logins, kept locked',
    body: 'Optional. Save a school login and Classmate can sign you in during Auto mode. It’s encrypted by your Mac, the AI never sees it, and it only fills on the exact site you saved.',
    tryIt: 'Logins tab → Add',
    snip: <VaultSnip />,
  },
];

const FAQ: [string, string][] = [
  [
    'What does Classmate actually do?',
    'It’s a study companion that lives on your Mac. Say “Hey Classmate” or press ⌥⇧Space and it shows up over whatever you’re working on. It helps with the problem on your screen or on your paper, opens your stuff, keeps your tasks and reminders, and does the slow setup in Auto mode while you’re away.',
  ],
  ['Is using Classmate cheating?', 'No. It explains, quizzes you, plans your time and gives you the next step when you’re stuck. It doesn’t write graded work, take tests or submit anything for you. Auto mode stops and asks before anything that submits, sends, buys or deletes.'],
  [
    'Why does my Mac say it can’t check Classmate?',
    'This is a free test build, and it isn’t notarized by Apple yet. The first time you open it, macOS blocks it. Go to System Settings → Privacy & Security, scroll down, and click Open Anyway. You only do this once per install.',
  ],
  [
    'Do I need an AI key?',
    'For now, yes. A Claude key (from console.anthropic.com) unlocks everything. A Gemini key works for questions, but not for Auto mode or on-screen help. Both companies only let adults (18+) hold a key, so if you’re under 18, a parent or guardian sets it up. You pay that company for what you use. The key is encrypted on your computer and goes only to them.',
  ],
  [
    'Who sees what I tell it?',
    'Your notes, tasks, links and memory stay on your computer. A question, plus a screenshot or photo if you asked it to look, goes to the AI company behind your key, only to answer you. “Hey Classmate” listening runs on your computer and sends nothing. Classmate doesn’t sell your data or show ads.',
  ],
  [
    'Does it store my passwords?',
    'Only if you add one in the Logins tab, and that’s off until you do. Passwords are encrypted by your Mac’s keychain (on Windows, by Windows’ own data protection), never shown to the AI, and filled only on the exact https site you saved. Check your school’s rules before saving a school login.',
  ],
  [
    'Which permissions does it ask for, and why?',
    'Microphone for “Hey Classmate”. Screen Recording to look at your screen when you ask. Accessibility to click and type for you. Camera only when you show it paper. Skip any of them and the rest still works.',
  ],
  ['Windows? iPhone?', 'Windows 10 and 11 have a free test build: the download button gives you the installer when you open this page on a PC. An iPhone version is in testing.'],
];

const INSTALL: { title: string; body: ReactNode }[] = [
  { title: 'Download and drag', body: 'Mac: open the .dmg and drag Classmate into Applications. Windows: run the installer and press Next.' },
  {
    title: 'Open it once, then allow it',
    body: (
      <>
        macOS blocks the first open because this test build isn’t notarized yet. Click <b>Done</b>, then go to <b>System Settings → Privacy &amp; Security</b>, scroll
        down and click <b>Open Anyway</b>. On Windows, if you see “Windows protected your PC”, click <b>More info → Run anyway</b>.
      </>
    ),
  },
  { title: 'Add your AI key', body: 'Paste a Claude key when Classmate asks (it powers Auto mode and on-screen help; a Gemini key covers questions only). Under 18? A parent or guardian sets this up.' },
  { title: 'Say “Hey Classmate”', body: 'Or press ⌥⇧Space (Alt+Shift+Space on Windows). Turn on the wake word in Settings → Voice, and allow only the permissions for features you want.' },
];

export default function Home() {
  return (
    <>
      <PageEffects />
      <a className="skip" href="#main">
        Skip to content
      </a>

      <header className="nav">
        <div className="wrap">
          <Link href="/" className="brand" aria-label="Classmate home">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/mark.png" alt="" />
            Classmate
          </Link>
          <nav className="nav-links" aria-label="Main">
            <a href="#features">Features</a>
            <a href="#guardrails">Guardrails</a>
            <a href="#install">Install</a>
            <a href="#faq">FAQ</a>
            <Link href="/web">Tasks &amp; timer</Link>
          </nav>
          <div className="nav-end">
            <Link className="text" href="/support">
              Support
            </Link>
            {/* Signs in to see your tasks and timer from the app; the page itself says the web is only part of it. */}
            <Link className="btn light sm" href="/web">
              Log in
            </Link>
            <a className="btn dark sm" href="#get">
              Download
            </a>
          </div>
        </div>
      </header>

      <main id="main">
        <div className="wrap">
          <section className="hero">
            <a className="announce" href="#install">
              <span className="dot" aria-hidden />
              Free test build for Mac and Windows
              <b>
                How to install <span aria-hidden>›</span>
              </b>
            </a>
            <h1>A study partner that sits right on your Mac.</h1>
            <p className="lede">
              Say “Hey Classmate” and it’s there, over whatever you’re working on. It looks at the problem you’re stuck on and coaches you to the next step, opens your
              stuff, keeps your tasks, and does the slow setup while you’re away. It never does the graded work for you.
            </p>
            <Download compact />
          </section>

          <MacStage />

          <section className="principle reveal">
            <p className="display">Guided steps, never shortcuts. Built to make you better at school, not to get you in trouble with it.</p>
            <small>For high school students, on macOS 12 or newer.</small>
          </section>

          <section className="section" id="features">
            <div className="head reveal">
              <h2>Everything happens in the app. Ask out loud, or just press a key.</h2>
              <p className="sub">
                The website is just the front door. Classmate runs on your computer, sees your screen when you ask, works with your apps, and keeps your notes and tasks on your
                computer.
              </p>
            </div>
            <div className="cards">
              {FEATURES.map((f, i) => (
                <article className="card reveal" key={f.title} style={{ ['--d' as string]: `${(i % 3) * 70}ms` }}>
                  <div className={`field ${f.tone}`}>{f.snip}</div>
                  <div className="card-body">
                    <h3>{f.title}</h3>
                    <p>{f.body}</p>
                    <span className="try">{f.tryIt}</span>
                  </div>
                </article>
              ))}
            </div>
          </section>

          <section className="section" id="guardrails" style={{ paddingTop: 24 }}>
            <div className="head reveal">
              <h2>Guided steps, never shortcuts.</h2>
              <p className="sub">Most AI apps hand you the answer. Classmate hands you the next step, because that’s the one you’ll remember on the test.</p>
            </div>

            <div className="versus reveal">
              <div className="vs-card them">
                <header>
                  <span>A typical answer bot</span>
                </header>
                <span className="q">Solve 3x + 7 = 22</span>
                <span className="a copy">x = 5</span>
                <span className="verdict">Copied in a second. Gone by the test.</span>
              </div>
              <div className="vs-mid" aria-hidden>
                vs
              </div>
              <div className="vs-card us">
                <header>
                  <span>Classmate</span>
                  <span>Learn mode</span>
                </header>
                <span className="q">Solve 3x + 7 = 22</span>
                <span className="a">Start by getting 3x on its own. What can you do to both sides to undo the +7?</span>
                <span className="m-chips">
                  <span className="m-chip choice">Subtract 7</span>
                  <span className="m-chip choice">Give me a hint</span>
                </span>
                <span className="verdict">You solve it, so you actually know it.</span>
              </div>
            </div>

            <div className="rails reveal" style={{ marginTop: 16 }}>
              <div className="rail">
                <span className="tag yes">Classmate does</span>
                <h3>The slow, boring setup</h3>
                <ul>
                  <li>Explains, step by step</li>
                  <li>Plans, notes, flashcards, practice</li>
                  <li>Opens, sorts and finds your stuff</li>
                </ul>
              </div>
              <div className="rail mine">
                <span className="tag mine">Always yours</span>
                <h3>The work that gets graded</h3>
                <ul>
                  <li>You write the essay</li>
                  <li>You take the test</li>
                  <li>You hit submit</li>
                </ul>
              </div>
              <div className="rail never">
                <span className="tag no">Never</span>
                <h3>The things that get you in trouble</h3>
                <ul>
                  <li>Submits, sends or buys without asking</li>
                  <li>Shows your passwords to the AI</li>
                  <li>Sells your data or shows you ads</li>
                </ul>
              </div>
            </div>
          </section>

          <section className="section" id="install" style={{ paddingTop: 24 }}>
            <div className="head reveal">
              <h2>Up and running in about two minutes.</h2>
              <p className="sub">This is a free test build, so macOS asks you to approve it once. Here’s exactly what you’ll see.</p>
            </div>
            <ol className="install reveal">
              {INSTALL.map((s) => (
                <li key={s.title}>
                  <h3>{s.title}</h3>
                  <p>{s.body}</p>
                </li>
              ))}
            </ol>
          </section>

          <section className="section faq" id="faq" style={{ paddingTop: 24 }}>
            <div className="head reveal" style={{ marginBottom: 0 }}>
              <h2>Common questions</h2>
              <p className="sub">Straight answers on cheating, privacy, keys and that first-open warning.</p>
            </div>
            <div className="faq-list reveal">
              {FAQ.map(([q, a]) => (
                <details key={q}>
                  <summary>{q}</summary>
                  <p>{a}</p>
                </details>
              ))}
            </div>
          </section>

          <section className="ready reveal" id="get">
            <h2>Your study companion, ready.</h2>
            <p className="sub">Download Classmate for Mac or Windows. It’s free while it’s in testing.</p>
            <Download />
          </section>
        </div>
      </main>

      <footer className="footer">
        <div className="wrap">
          <div className="cols">
            <div>
              <Link href="/" className="brand">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/mark.png" alt="" />
                Classmate
              </Link>
              <p className="tagline">Your study companion, ready. Guided steps, never shortcuts.</p>
            </div>
            <div>
              <h4>Product</h4>
              <ul>
                <li>
                  <a href="#features">Features</a>
                </li>
                <li>
                  <a href="#install">Install</a>
                </li>
                <li>
                  <a href="#faq">FAQ</a>
                </li>
              </ul>
            </div>
            <div>
              <h4>Help</h4>
              <ul>
                <li>
                  <Link href="/support">Support</Link>
                </li>
                <li>
                  <a href={`mailto:${SUPPORT_EMAIL}`}>Email us</a>
                </li>
              </ul>
            </div>
            <div>
              <h4>Legal</h4>
              <ul>
                <li>
                  <Link href="/privacy">Privacy</Link>
                </li>
                <li>
                  <Link href="/terms">Terms</Link>
                </li>
              </ul>
            </div>
          </div>
          <div className="legal-line">
            <span>© 2026 Classmate</span>
            <span>Mac and macOS are trademarks of Apple Inc. Classmate is not affiliated with Apple.</span>
          </div>
        </div>
      </footer>
    </>
  );
}
