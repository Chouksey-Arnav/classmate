import Link from 'next/link';
import type { ReactNode } from 'react';
import { PageEffects } from '@/components/landing/Chrome';
import { HeroDemo } from '@/components/landing/HeroDemo';
import { QuizSnip } from '@/components/landing/QuizSnip';
import { LearnScreen, PlanScreen } from '@/components/landing/screens';
import { AskSnip, AutoSnip, LearnSnip, MemorySnip, PlanSnip } from '@/components/landing/Snippets';
import { SUPPORT_EMAIL } from '@/lib/site';

// Rule for every line on this page: only claim what the app does today (docs/PRODUCT.md, App Review 2.3.1).
// No "Hey, Classmate" (no wake word yet), no App Store badge (not live yet), no invented users, schools or stats.

const FEATURES: { tone: string; title: string; body: string; tryIt: string; snip: ReactNode }[] = [
  {
    tone: 'plum',
    title: 'Quick answers, read out loud',
    body: 'Vocab, a date, a formula. Simple questions come back in a second or two. Tap the speaker and Classmate reads the answer while your eyes stay on your paper.',
    tryIt: '“define osmosis”',
    snip: <AskSnip />,
  },
  {
    tone: 'clay',
    title: 'Snap the page, get the next step',
    body: 'Stuck on a worksheet? Take a picture. Classmate reads your work, finds where it went off track, and gives you the next step, not the answer sheet.',
    tryIt: '“take picture”',
    snip: <LearnSnip />,
  },
  {
    tone: 'slate',
    title: 'Quizzes and diagrams when they help',
    body: 'Flows, timelines, tables, worked math and tap-to-answer quizzes, drawn right in the reply. Go ahead, answer this one.',
    tryIt: '“quiz me on the cell cycle”',
    snip: <QuizSnip />,
  },
  {
    tone: 'sage',
    title: 'A plan that pings you',
    body: 'Type it however you want: due dates, reminders, focus timers. Every reminder fires even when the app is closed, including the 9 pm “stop and submit”.',
    tryIt: '“bio test fri 8am”',
    snip: <PlanSnip />,
  },
  {
    tone: 'sand',
    title: 'Hand it off, come back to a head start',
    body: 'Say what’s due and how long you have. Auto builds a timed plan and does the slow prep: thesis options, an outline, flashcards. One tap adds it to your plan.',
    tryIt: '“Bio test on cells Tuesday. Prep me”',
    snip: <AutoSnip />,
  },
  {
    tone: 'slate',
    title: 'It remembers your classes',
    body: 'Teachers, test days, the docs you open every day, so you never explain twice. It all stays on your phone, and you can see and delete every item.',
    tryIt: '“save this link as my TED Talk”',
    snip: <MemorySnip />,
  },
];

const FAQ: [string, string][] = [
  ['What does Classmate actually do?', 'It’s a study companion on your iPhone. It answers quick questions, helps with homework you snap a picture of, quizzes you, plans what’s due with reminders and focus timers, and remembers your classes so it never needs the backstory twice.'],
  [
    'Is using Classmate cheating?',
    'No. Classmate is built to coach. It explains, quizzes you, plans your time and gives you the next step when you’re stuck. It doesn’t write graded work, take tests or submit anything for you.',
  ],
  ['How is it different from ChatGPT?', 'It’s built for school. It gives the next step instead of the full answer on homework, it knows your teachers, links and due dates, it turns plans into real reminders, and it reads answers out loud.'],
  ['Does it need my school login?', 'No, and it never will. Classmate doesn’t ask for, read or store passwords. Anything that looks like one is blocked before it leaves your phone.'],
  [
    'Who sees what I tell it?',
    'Your memory, links and plan live only on your phone. When you ask a question, it goes to the AI service that writes the answer, only after you agree, and only to answer you. Classmate doesn’t keep your chats, never sells them and never uses them for ads.',
  ],
  ['Can I use it without the AI?', 'Yes. Pick “Not now, just the planner” when you start. Reminders, focus timers, memory and quick links all work. Turn AI answers on or off in Settings anytime.'],
  ['What if an answer is wrong?', 'Tap Report under the reply. It’s hidden right away and sent to us to review.'],
  ['When can I get it?', 'Classmate is an iPhone app in final testing. It’s coming to the App Store soon.'],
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
            <a href="#faq">FAQ</a>
          </nav>
          <div className="nav-end">
            <Link className="text" href="/support">
              Support
            </Link>
            <a className="btn dark sm" href="#get">
              Get Classmate
            </a>
          </div>
        </div>
      </header>

      <main id="main">
        <div className="wrap">
          <section className="hero">
            <a className="announce" href="#features">
              <span className="dot" aria-hidden />
              Snap a worksheet, get the next step
              <b>
                See how <span aria-hidden>›</span>
              </b>
            </a>
            <h1>
              Homework help that gets you <em>unstuck.</em>
            </h1>
            <p className="lede">
              Classmate answers quick questions, walks you through the problem you’re stuck on, plans what’s due and remembers your classes. It coaches you to the answer.
              It never does the work for you.
            </p>
            <div className="hero-cta">
              <a className="btn dark" href="#get">
                Coming soon on iPhone
              </a>
              <a className="btn link" href="#features">
                See what it does <span className="arrow">→</span>
              </a>
            </div>
          </section>

          <div className="field sage stage reveal" aria-label="Classmate on iPhone: Learn, Ask and Plan">
            <div className="side left">
              <LearnScreen />
            </div>
            <HeroDemo />
            <div className="side">
              <PlanScreen />
            </div>
            <div className="stage-caption" aria-hidden>
              <span>Live demo · tap the quiz</span>
            </div>
          </div>

          <section className="principle reveal">
            <p className="display">Guided steps, never shortcuts. Built to make you better at school, not to get you in trouble with it.</p>
            <small>For high school students, on iPhone.</small>
          </section>

          <section className="section" id="features">
            <div className="head reveal">
              <h2>Ask, snap, plan, prep. One place.</h2>
              <p className="sub">
                Classmate stays with you through the whole assignment. Quick answers when you need a fact, the next step when you’re stuck, a plan with reminders for
                what’s due, and a memory for your classes so you never start from zero.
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
              <h2>
                Guided steps, <em>never</em> shortcuts.
              </h2>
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
                  <li>Plans, outlines, flashcards, practice</li>
                  <li>Reminders and focus timers</li>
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
                  <li>Submits work or takes tests for you</li>
                  <li>Asks for or stores your passwords</li>
                  <li>Keeps your chats or sells your data</li>
                </ul>
              </div>
            </div>
          </section>

          <section className="section faq" id="faq" style={{ paddingTop: 24 }}>
            <div className="head reveal" style={{ marginBottom: 0 }}>
              <h2>Common questions</h2>
              <p className="sub">Straight answers on cheating, privacy and what it can do.</p>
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
            <h2>
              Your study companion, <em>ready.</em>
            </h2>
            <p className="sub">Classmate is in final testing for iPhone and coming to the App Store soon. Want a heads-up when it’s out? Send us a note.</p>
            <div className="hero-cta">
              <a className="btn dark" href={`mailto:${SUPPORT_EMAIL}?subject=Tell%20me%20when%20Classmate%20launches`}>
                Email me at launch
              </a>
              <Link className="btn link" href="/support">
                Get help <span className="arrow">→</span>
              </Link>
            </div>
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
                  <a href="#guardrails">Guardrails</a>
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
            <span>iPhone is a trademark of Apple Inc. Classmate is not affiliated with Apple.</span>
          </div>
        </div>
      </footer>
    </>
  );
}
