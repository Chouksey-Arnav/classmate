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
// The top of the page is a live 3D story (components/landing/live): one school day lived twice, first without Classmate and
// then with it. Scrolling takes you from one place to the next and it always stops in front of something finished. The words
// over it are ordinary page text, there from the start. With Reduce Motion, or where a browser can't draw it, still
// pictures of the same moments stand in. Everything that isn't built yet is in one place, "What we're building next".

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

// The four things Classmate does, and the stop where you see each one happen.
const JOBS: [string, string, number][] = [
  ['Knows what’s due', 'Pulls in your Google Classroom.', 3],
  ['Gets you started', 'Say what you need and it opens.', 4],
  ['Teaches the next step', 'Looks at your page when you ask.', 5],
  ['Checks you know it', 'Makes quizzes from your notes.', 6],
];
// The day, stop by stop. tone says whether the words sit on a light or a dark part of the picture.
const DAY: { stop: number; shot: string; tone: 'light' | 'dark'; time: string; title: string; text: string; note?: string; list?: string[] }[] = [
  { stop: 1, shot: 'late', tone: 'light', time: 'Without Classmate, 12:20 pm', title: 'Everyone knew but you.', text: 'Your calendar waited for you to type it in. A chatbot waited for you to ask. So lunch turned into homework.' },
  { stop: 2, shot: 'rewind', tone: 'dark', time: 'The day before', title: 'So run that day again.', text: 'This time, with Classmate.' },
  { stop: 3, shot: 'class', tone: 'light', time: '2:10 pm', title: 'You forget.\nIt doesn’t.', text: 'New homework in Google Classroom lands on your list with its due date, and Classmate reminds you.', note: 'Your school has to allow the connection. If it doesn’t, just tell Classmate what’s due.' },
  { stop: 4, shot: 'desk', tone: 'dark', time: '7:30 pm', title: 'Say it, and it opens.', text: 'Ask out loud for your doc, a timer or something new on your list. All that’s left is question 1.' },
  { stop: 5, shot: 'page', tone: 'light', time: '7:45 pm', title: 'Not the answer.\nThe next step.', text: 'In Learn mode, you show it the question you’re stuck on. It asks you something smaller, and you work your way there.', note: 'It looks at your screen only when you ask.' },
  { stop: 6, shot: 'quiz', tone: 'dark', time: '9:40 pm', title: 'Now prove you know it.', text: 'It turns your notes into a quiz. Miss one and it shows you why tonight, before the real test.' },
  { stop: 7, shot: 'lunch', tone: 'light', time: '12:20 pm, the next day', title: 'Lunch is for lunch.', text: 'You did the homework last night, and you know it.' },
  { stop: 8, shot: 'house', tone: 'dark', time: 'Planned', title: 'What we’re building next.', text: '', list: ['Asks after class, in case nobody posted it', 'Fits homework around your games', 'Finds one like it you already solved', 'Study calls with people in your class'] },
];
// A typical chatbot, next to Classmate in Learn mode.
const VERSUS: [string, string][] = [
  ['You have to remember to ask.', 'It has your due dates and reminds you.'],
  ['You copy, paste and explain.', 'It looks at your screen or your paper.'],
  ['Ask, and you usually get the whole answer.', 'You get one step, then it’s your turn.'],
  ['The chat ends and so does the help.', 'It quizzes you from your own notes.'],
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
        <section className="lp-story whole" data-tone="light" aria-label="One school day, lived twice" style={at({ '--screens': SCREENS })}>
          <div className="lp-scene">
            <canvas aria-hidden />
            <article className="lp-cap lp-say on" data-stop={0} data-tone="light">
              <picture>
                <source media="(max-width: 760px), (max-aspect-ratio: 9/10)" srcSet="/landing/first-phone.jpg" />
                <img src="/landing/first.jpg" alt="Four friends eating lunch. A card from Classmate hangs above them: due tomorrow, AP World, questions 1 to 7, from Google Classroom." fetchPriority="high" />
              </picture>
              <div>
                <h1>The AI that already knows your homework.</h1>
                <p>Classmate connects to your Google Classroom, so it knows what’s due. Then it helps you start, get unstuck and learn it. Free, for high school students on Mac and Windows.</p>
                <div className="lp-go">
                  <a className="lp-btn" href="#install">
                    Get Classmate, free
                  </a>
                  <span className="lp-down">
                    Scroll to see a day with it
                  </span>
                </div>
              </div>
            </article>
            {DAY.map(({ stop, shot, tone, time, title, text, note, list }) => (
              <article className="lp-cap" key={shot} data-stop={stop} data-tone={tone}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`/landing/${shot}.jpg`} alt="" loading="lazy" width={1600} height={900} />
                <div>
                  <small className={list && 'soon'}>{time}</small>
                  <h2>{title}</h2>
                  {text && <p>{text}</p>}
                  {note && <p className="lp-fine">{note}</p>}
                  {list && (
                    <ul>
                      {list.map((item) => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>
                  )}
                </div>
              </article>
            ))}
            <article className="lp-cap" data-stop={9} data-tone="dark">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/landing/day.jpg" alt="" loading="lazy" width={1600} height={900} />
              <div>
                <h2>{'From due\nto done.'}</h2>
                <p>Google Classroom lists it. A chatbot answers it. Classmate helps you do it, then checks that you learned it.</p>
                <div className="lp-go">
                  <a className="lp-btn" href="#install">
                    Get Classmate, free
                  </a>
                </div>
              </div>
            </article>
            <div className="lp-veil" aria-hidden />
            <div className="lp-jobs">
              <ol>
                {JOBS.map(([name, text, stop]) => (
                  <li key={name}>
                    <button type="button" data-job={stop}>
                      <i aria-hidden />
                      <strong>{name}</strong>
                      <span>{text}</span>
                    </button>
                  </li>
                ))}
              </ol>
              <button type="button" data-play hidden>
                Pause
              </button>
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
            <Up>Why not just use a chatbot?</Up>
            <p className="lp-lede lp-rise">Google Classroom lists the work. A chatbot answers what you ask. Classmate does the part in between: getting you started, unstuck and ready for the test.</p>
          </div>
          <div className="lp-table lp-rise" role="table" aria-label="A chatbot next to Classmate">
            <div role="row">
              <span role="columnheader">A chatbot</span>
              <span role="columnheader">Classmate</span>
            </div>
            {VERSUS.map(([them, us]) => (
              <div role="row" key={us}>
                <span role="cell">{them}</span>
                <span role="cell">{us}</span>
              </div>
            ))}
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
