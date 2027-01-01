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
// The first screen has to explain the whole app by itself: most people never scroll. It's a live 3D scene (components/
// landing/live) that plays by itself and follows the pointer; scrolling flies through the same story, one AP World
// homework sheet from the lunch it ruined to the lunch it didn't. The words over it are ordinary page text, there from the
// start. With Reduce Motion, or where a browser can't draw it, still pictures of the same moments stand in.

const FAQ: [string, string][] = [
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

// The five things Classmate is for: what it's called, what works today, what's planned.
const FIVE: [string, string, string][] = [
  ['Catch it', 'Say “remind me at 9” and it does.', 'Asks after class if there’s homework.'],
  ['Plan it', 'Your tasks and a focus timer.', 'Fits homework around your game.'],
  ['Learn it', 'The next step, not the answer.', 'Shows you where you did it before.'],
  ['Do it together', '', 'Study calls with people in your class.'],
  ['Keep it', 'Quizzes from your own notes.', 'Asks again tomorrow what you had help with.'],
];
// The same five as you scroll through them. The numbers say when each one is on screen: the place, and how far into it.
const STORY: { from: string; shot: string; title: string; planned: string; today: string }[] = [
  { from: '1.13-1.72', shot: 'class', title: 'It asks before you forget.', planned: 'Class ends and your phone asks if there’s homework. One tap and it’s on your list.', today: 'Tell it out loud: “Remind me at 9 to finish AP World.”' },
  { from: '2.1-2.86', shot: 'plan', title: 'Half before the game. Half after.', planned: 'It looks at your day and splits the work around practice and dinner.', today: 'One task list and a focus timer, on your computer and on the web.' },
  { from: '3.12-3.84', shot: 'learn', title: 'You did this before.', planned: 'It finds a question you got right and puts your own steps next to the new one.', today: 'Show it the page. It gives you one step to work out yourself.' },
  { from: '4.12-4.58', shot: 'together', title: 'Stuck at 10 pm? So are they.', planned: 'Study calls with people in your class. Notes and next steps get written down for you.', today: '' },
  { from: '4.62-4.84 5.1-5.42', shot: 'keep', title: 'Tomorrow, you still know it.', planned: 'What you had help with goes on a borrowed list. Next day you get one question on it, no help.', today: 'Quizzes made from your own notes.' },
];
const at = (vars: Record<string, number>) => vars as CSSProperties;

const REPLY: [string, boolean][] = [
  ['Start with one idea:', false],
  ['water moves toward the side with more salt.', true],
  ['So if you drop a cell in salt water, which way does the water go?', false],
];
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
const Ink = ({ children }: { children: string }) => (
  <p data-ink>
    {children.split(' ').map((w, i) => (
      <span key={i}>{w} </span>
    ))}
  </p>
);
const words = (parts: [string, boolean][]) => parts.flatMap(([text, hot]) => text.split(' ').map((w) => ({ w, hot })));

export default function Home() {
  return (
    <div className="lp" id="top">
      <MissedDay />
      <noscript>
        <style>{'.lp .lp-rise, .lp .lp-item, .lp [data-ink] span, .lp .lp-bot i { opacity: 1; transform: none; grid-template-rows: 1fr } .lp .lp-up i { transform: none }'}</style>
      </noscript>
      <a className="lp-skip" href="#features">
        Skip to how it works
      </a>
      <header className="lp-nav">
        <div className="lp-wrap">
          <a className="lp-brand" href="#top" aria-label="Classmate, back to top">
            <Mark />
            Classmate
          </a>
          <a href="#features">How it works</a>
          <a href="#guardrails">Rules</a>
          <a href="#faq">FAQ</a>
          <Link href="/web">Tasks &amp; timer</Link>
          <a className="lp-btn" href="#install">
            Download
          </a>
        </div>
      </header>

      <main>
        <section className="lp-story" aria-label="One homework sheet, from forgotten to finished" style={at({ '--screens': SCREENS })}>
          <div className="lp-scene">
            <picture className="lp-first">
              <source media="(max-width: 760px), (max-aspect-ratio: 9/10)" srcSet="/landing/first-phone.jpg" />
              <img src="/landing/first.jpg" alt="Four friends at a lunch table. Three are eating. One is rushing through homework, lunch untouched." fetchPriority="high" />
            </picture>
            <canvas aria-hidden />
            <div className="lp-say">
              <h1>Homework shouldn’t eat your lunch.</h1>
              <p>Classmate keeps track of what’s due, gets you to the next step, and quizzes you until you know it.</p>
              <div className="lp-go">
                <a className="lp-btn" href="#install">
                  Get Classmate, free
                </a>
                <a className="lp-btn light" href="#features">
                  How it works
                </a>
              </div>
            </div>
            <div className="lp-five">
              <ol>
                {FIVE.map(([name, today, planned]) => (
                  <li key={name}>
                    <button type="button" data-step>
                      <i />
                      <strong>{name}</strong>
                      {today && <span>{today}</span>}
                      <em>
                        <b>Planned</b> {planned}
                      </em>
                    </button>
                  </li>
                ))}
              </ol>
              <button type="button" data-play hidden>
                Pause
              </button>
            </div>
            {STORY.map(({ from, shot, title, planned, today }, i) => (
              <article className="lp-cap" key={shot} data-from={from}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`/landing/${shot}.jpg`} alt="" loading="lazy" width={1280} height={800} />
                <div>
                  <small>{FIVE[i][0]}</small>
                  <h2>{title}</h2>
                  <p>
                    <b className="soon">Planned</b> {planned}
                  </p>
                  {today && (
                    <p>
                      <b className="now">Works today</b> {today}
                    </p>
                  )}
                </div>
              </article>
            ))}
            <article className="lp-cap lp-last" data-from="5.5-6">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/landing/lunch.jpg" alt="" loading="lazy" width={1280} height={800} />
              <div>
                <h2>Lunch is for lunch.</h2>
                <p>Same table, next day. The homework’s done, and this time it stuck.</p>
                <a className="lp-btn" href="#install">
                  Get Classmate, free
                </a>
              </div>
            </article>
          </div>
        </section>

        <section className="lp-works lp-pinned" id="features">
          <div className="lp-hold">
            <div className="lp-wrap lp-room">
              <div className="lp-path" aria-hidden>
                <i />
                <u />
                <span className="on">Notes go in</span>
                <span>AI finds the next step</span>
                <span>Three questions come out</span>
              </div>
              <div className="lp-cols">
                <div className="lp-says">
                  <div className="on">
                    <h2>Show it what you have.</h2>
                    <p className="lp-lede">Hold a friend’s notes up to the camera, or ask about what’s on your screen.</p>
                  </div>
                  <div>
                    <h2>It finds your next step.</h2>
                    <p className="lp-lede">It reads the page and gives you one thing to work out. Not the answer key.</p>
                  </div>
                  <div>
                    <h2>Then you prove it.</h2>
                    <p className="lp-lede">Tap an answer. Right or wrong, it tells you why.</p>
                  </div>
                </div>
                <div className="lp-field">
                  <div className="lp-app" role="group" aria-label="A sample conversation with Classmate">
                    <header>
                      <Mark />
                      Classmate
                      <em>Learn</em>
                    </header>
                    <div className="lp-chat">
                      <div className="lp-item">
                        <div>
                          <div className="lp-snap">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src="/landing/note.jpg" alt="A page of notes about osmosis" width={500} height={650} />
                          </div>
                        </div>
                      </div>
                      <div className="lp-item">
                        <div>
                          <p className="lp-me">I missed bio on Tuesday. These are a friend’s notes. Where do I start?</p>
                        </div>
                      </div>
                      <div className="lp-item wait">
                        <div>
                          <p className="lp-think">Reading the page</p>
                        </div>
                      </div>
                      <div className="lp-item">
                        <div>
                          <p className="lp-bot" data-words>
                            {words(REPLY).map(({ w, hot }, i, all) => (
                              <span key={i}>
                                {hot ? <b><i>{w}</i>{all[i + 1].hot && ' '}</b> : <i>{w}</i>}{!(hot && all[i + 1].hot) && ' '}
                              </span>
                            ))}
                          </p>
                        </div>
                      </div>
                      <div className="lp-item">
                        <div>
                          <p className="lp-chips">
                            <span data-pick>Out of the cell</span>
                            <span>Into the cell</span>
                            <span>Give me a hint</span>
                          </p>
                        </div>
                      </div>
                      <div className="lp-item">
                        <div>
                          <div className="lp-quiz" />
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
              <p className="lp-note">A sample conversation, written for this page.</p>
            </div>
          </div>
        </section>

        <section className="lp-wrap lp-pad">
          <div className="lp-top">
            <Up>Not the answer. The next step.</Up>
            <p className="lp-lede lp-rise">The step you work out yourself is the one you remember on the test.</p>
          </div>
          <div className="lp-versus">
            <article className="lp-them" data-tip>
              <h3>A typical answer bot</h3>
              <p>From Tuesday’s lab: why did the potato slice shrink in salt water?</p>
              <p className="lp-a">Because of osmosis.</p>
              <p className="lp-verdict">Copied in a second. Gone by the test.</p>
            </article>
            <article className="lp-us lp-rise">
              <h3>Classmate, in Learn mode</h3>
              <p>From Tuesday’s lab: why did the potato slice shrink in salt water?</p>
              <p className="lp-a">Look at where the salt is. Which side has more, the water or the potato? So which way will the water move?</p>
              <p className="lp-chips">
                <span>Out of the potato</span>
                <span>Give me a hint</span>
              </p>
              <p className="lp-verdict">You work it out, so you actually know it.</p>
            </article>
          </div>
        </section>

        <section className="lp-wrap lp-pad" id="guardrails">
          <div className="lp-top">
            <Up>You still do the learning.</Up>
          </div>
          <ul className="lp-rules">
            <li>
              <b className="ok">Classmate does</b>
              <Ink>Explains it step by step. Makes the notes, the plan and the practice quiz.</Ink>
            </li>
            <li>
              <b className="you">Always yours</b>
              <Ink>You take the test. You decide what gets handed in.</Ink>
            </li>
            <li>
              <b className="no">Never</b>
              <Ink>Submits, sends or buys without asking. Sells your data. Shows you ads.</Ink>
            </li>
          </ul>
        </section>

        <section className="lp-close lp-pinned" id="get">
          <div className="lp-hold">
            <div className="lp-mail">
              <small>To: my teacher</small>
              <p aria-label="Hi, I was absent yesterday. Did I miss anything important?" />
            </div>
            <div className="lp-answer">
              <Mark />
              <h2 className="lp-big">
                <span>Yeah, probably.</span>
                <span>But now you’ve got a Classmate.</span>
              </h2>
              <Download compact />
            </div>
          </div>
        </section>

        <section className="lp-start lp-pad" id="install">
          <div className="lp-wrap">
            <div className="lp-top">
              <Up>Free while it’s in testing.</Up>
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
                <h3>Add your own AI key</h3>
                <p>A free Gemini key runs it. Google only lets adults hold one, so if you’re under 18, a parent or guardian sets it up.</p>
              </li>
              <li className="lp-rise" style={at({ '--d': 2 })}>
                <h3>Say “Hey Classmate”</h3>
                <p>Or press ⌥⇧Space (Alt+Shift+Space on Windows). Turn on the wake word in Settings → Voice.</p>
              </li>
            </ol>
            <div className="lp-rise" id="faq">
              {FAQ.map(([q, a], i) => (
                <details key={q} open={i === 0}>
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
