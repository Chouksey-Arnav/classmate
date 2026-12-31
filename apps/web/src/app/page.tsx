import Link from 'next/link';
import type { CSSProperties, ReactNode } from 'react';
import { Download } from '@/components/landing/Download';
import { Mark } from '@/components/landing/missed-day/Mark';
import { MissedDay } from '@/components/landing/missed-day/MissedDay';
import { STORY } from '@/components/landing/missed-day/story';
import { SUPPORT_EMAIL } from '@/lib/site';
import '@/components/landing/missed-day/landing.css';

// Rule for every line on this page: only claim what the desktop app (apps/desktop) does today. See docs/PRODUCT.md,
// "Desktop app". The one exception is the "Next" section, which says "Planned, not in the app yet" above every word of
// it: take that label off only when the feature ships. No invented users, schools or stats. No "first AI agent".
//
// The motion lives in components/landing/missed-day (start with effects.js). Without WebGL or on a very slow computer the
// 3D story becomes seven pictures (public/story) that change as you scroll; with Reduce Motion they're a plain list.

const FAQ: [string, string][] = [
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

const CAPTIONS = ['You missed Tuesday.', ...STORY.lines.map((l: { big: string }) => l.big.replace('|', '')), 'Your study companion, ready.'];
const at = (vars: Record<string, number>) => vars as CSSProperties;

// Words are split here, not in the browser, so the page reads normally before (and without) any script.
const Masked = ({ text }: { text: string }): ReactNode =>
  text.split(' ').map((raw, i) => (
    <span key={i}>
      <span className="lp-w">
        <i>{raw.replace('|', '')}</i>
      </span>{' '}
      {raw.endsWith('|') && <br />}
    </span>
  ));

const NOT_THE_ANSWER: [string, boolean][] = [
  ['Most AI hands you the answer. Classmate hands you', false],
  ['the next step,', true],
  ['because that’s the one you’ll remember on the test.', false],
];
const REPLY: [string, boolean][] = [
  ['Start with one idea:', false],
  ['water moves toward the side with more salt.', true],
  ['So if you drop a cell in salt water, which way does the water go?', false],
];
const words = (parts: [string, boolean][]) => parts.flatMap(([text, hot]) => text.split(' ').map((w) => ({ w, hot })));

export default function Home() {
  return (
    <div className="lp" id="top">
      <MissedDay />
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
          <a href="#next">What’s next</a>
          <a href="#guardrails">Rules</a>
          <a href="#faq">FAQ</a>
          <Link href="/web">Tasks &amp; timer</Link>
          <a className="lp-btn" href="#install">
            Download
          </a>
        </div>
      </header>

      <main>
        <section className="lp-story" aria-label="The day you missed">
          <div className="lp-view">
            {/* The first picture shows at once; the live scene fades in over it. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img className="lp-poster" src="/story/0.jpg" alt="" fetchPriority="high" />
            <canvas aria-hidden />
            <h1 className="lp-line">
              <Masked text="You missed Tuesday." />
            </h1>
            <p className="lp-sub">Classmate helps you catch up before Wednesday.</p>
            {STORY.lines.map((l: { big: string }) => (
              <p className="lp-line" key={l.big} style={{ visibility: 'hidden' }}>
                <Masked text={l.big} />
              </p>
            ))}
            <div className="lp-lockup" style={{ opacity: 0 }}>
              <b>Classmate</b>
              <span>Your study companion, ready.</span>
            </div>
            <div className="lp-cue" aria-hidden>
              Scroll
            </div>
            <div className="lp-stillset">
              {CAPTIONS.map((c, i) => (
                <figure key={c}>
                  <figcaption>{c}</figcaption>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={`/story/${i}.jpg`} alt="" width={1600} height={900} loading="lazy" />
                </figure>
              ))}
            </div>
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
                            <canvas data-art="note2" role="img" aria-label="A page of notes about osmosis" />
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

        <section className="lp-fill lp-pinned">
          <div className="lp-hold">
            <p className="lp-wrap lp-big" data-fill>
              {words(NOT_THE_ANSWER).map(({ w, hot }, i) => (
                <span key={i} className={hot ? 'hot' : undefined}>
                  {w}{' '}
                </span>
              ))}
            </p>
          </div>
        </section>

        <section className="lp-wrap lp-pad lp-tight">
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

        <section className="lp-next lp-pad" id="next">
          <div className="lp-wrap">
            <div className="lp-top">
              <span className="lp-badge lp-rise">Planned, not in the app yet</span>
              <h2 className="lp-rise">Next, it gets the notes for you.</h2>
              <p className="lp-lede lp-rise">AI can explain any lesson, but it wasn’t in the room. The people in your class were.</p>
            </div>
            <ol className="lp-stack">
              <li style={at({ '--i': 0 })}>
                <div className="lp-txt">
                  <span className="lp-badge">Planned</span>
                  <h3>You say you’re out.</h3>
                  <p>One tap in the morning, and you can go back to sleep.</p>
                </div>
                <div className="lp-art">
                  <div className="lp-out">
                    <i />
                    I’m out today
                  </div>
                </div>
              </li>
              <li style={at({ '--i': 1 })}>
                <div className="lp-txt">
                  <span className="lp-badge">Planned</span>
                  <h3>It asks people who were there.</h3>
                  <p>Two or three classmates open a link and send a picture of their notes. Nothing to install.</p>
                </div>
                <div className="lp-art lp-fan" aria-hidden>
                  <canvas data-art="note0" style={at({ '--n': 0 })} />
                  <canvas data-art="note1" style={at({ '--n': 1 })} />
                  <canvas data-art="note2" style={at({ '--n': 2 })} />
                </div>
              </li>
              <li style={at({ '--i': 2 })}>
                <div className="lp-txt">
                  <span className="lp-badge">Planned</span>
                  <h3>It picks what tomorrow needs.</h3>
                  <p>One idea tonight. The rest goes in a pile for later.</p>
                </div>
                <div className="lp-art">
                  <div className="lp-sort">
                    <div>
                      Water moves toward more salt<small>Tonight</small>
                    </div>
                    <div>
                      Vocabulary list<small>Friday</small>
                    </div>
                    <div>
                      History of the microscope<small>Later</small>
                    </div>
                  </div>
                </div>
              </li>
              <li style={at({ '--i': 3 })}>
                <div className="lp-txt">
                  <span className="lp-badge">Planned</span>
                  <h3>It tells you when it isn’t sure.</h3>
                  <p>If only one person wrote something down, it says so and gives you the question to ask.</p>
                </div>
                <div className="lp-art">
                  <div className="lp-flag">
                    <blockquote>
                      <b>Only in one person’s notes</b>
                      “Bring goggles for the lab.”
                    </blockquote>
                    <blockquote>
                      <b>Ask your teacher</b>
                      Do we need goggles for tomorrow’s lab?
                    </blockquote>
                  </div>
                </div>
              </li>
            </ol>
          </div>
        </section>

        <section className="lp-wrap lp-pad">
          <div className="lp-top">
            <h2 className="lp-rise">Then it helps you catch up on the rest.</h2>
          </div>
          <div className="lp-rest">
            <article className="lp-rise">
              <div className="lp-field">
                <div className="lp-tile">
                  <span>From Tuesday’s math sheet</span>
                  <code>3x + 7 = 22</code>
                  <code>3x + 7 − 7 = 22 − 7</code>
                  <span>Undo the +7 on both sides. What’s 3x now?</span>
                </div>
              </div>
              <div>
                <h3>Stuck on the makeup work</h3>
                <p>It looks at your screen or your paper and finds where your work went off track.</p>
              </div>
            </article>
            <article className="lp-rise lp-f2" style={at({ '--d': 1 })}>
              <div className="lp-field">
                <div className="lp-tile">
                  <span className="lp-row done">Tuesday’s bio notes</span>
                  <span className="lp-row">Tuesday’s math sheet</span>
                  <span className="lp-row">Turn in the lab, 9 PM</span>
                </div>
              </div>
              <div>
                <h3>Keep track of what you owe</h3>
                <p>Say “remind me at 9 to turn in the lab” and it chimes at 9.</p>
              </div>
            </article>
            <article className="lp-rise lp-f3" style={at({ '--d': 2 })}>
              <div className="lp-field">
                <div className="lp-tile">
                  <span>Tuesday’s math, round 2 of 4</span>
                  <strong data-clock>18:42</strong>
                </div>
              </div>
              <div>
                <h3>Time to get it done</h3>
                <p>The focus timer remembers how long you like to work and how long you like to rest.</p>
              </div>
            </article>
          </div>
        </section>

        <section className="lp-wrap lp-pad lp-tight" id="guardrails">
          <div className="lp-top">
            <h2 className="lp-rise">You still do the learning.</h2>
          </div>
          <ul className="lp-rules">
            <li className="lp-rise">
              <b className="ok">Classmate does</b>
              <p>Explains it step by step. Makes the notes, the plan and the practice quiz.</p>
            </li>
            <li className="lp-rise">
              <b className="you">Always yours</b>
              <p>You take the test. You hit submit.</p>
            </li>
            <li className="lp-rise">
              <b className="no">Never</b>
              <p>Submits, sends or buys without asking. Sells your data. Shows you ads.</p>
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
              <h2 className="lp-rise">Free while it’s in testing.</h2>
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
