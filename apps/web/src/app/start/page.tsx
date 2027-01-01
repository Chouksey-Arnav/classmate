import Link from 'next/link';
import type { Metadata } from 'next';
import { Download } from '@/components/landing/Download';
import { Mark } from '@/components/landing/one-moment/Mark';
import { SUPPORT_EMAIL } from '@/lib/site';
import '@/components/landing/one-moment/landing.css';

// Getting the app: the download, the three steps to set it up, what's coming next, and the questions people ask. The landing page
// (app/page.tsx) stays short and sends people here. The same rule holds for every line: only what the desktop app does today,
// and anything else sits under "Coming next".
export const metadata: Metadata = { title: 'Get Classmate', description: 'Download Classmate for Mac or Windows, set it up in three steps, and find answers to common questions.' };

const FAQ: [string, string][] = [
  [
    'How does it know what my class did?',
    'You show it. Drop in a photo of a friend’s notes, hold a page up to the camera, or open what your teacher posted and ask it to look. If your class uses Google Classroom and your school allows it, you can connect that too, and new homework lands on your list with its due date. Other school sites, like Canvas, aren’t connected yet. It can’t ask your classmates for you yet either: that’s planned.',
  ],
  [
    'What if the notes are wrong?',
    'Then the answer can be wrong too, and AI makes mistakes of its own. More than one person’s notes helps. If two of them disagree, ask your teacher.',
  ],
  [
    'What else can it do?',
    'It keeps a list of what’s due and reminds you in time: say “remind me at 9 to turn in the lab” and it chimes at 9. It looks at your screen or your paper and finds where your work went off track. The focus timer remembers how long you like to work and how long you like to rest.',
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

// Not built yet. Move one out of here only when it ships.
const NEXT = ['Asks your classmates for their notes', 'Asks after class if there’s homework', 'Fits homework around your games', 'Study calls with your classmates'];

export default function Start() {
  return (
    <div className="lp lp-plain">
      <header className="lp-nav">
        <Link className="lp-brand" href="/" aria-label="Classmate, home">
          <Mark />
          Classmate
        </Link>
      </header>
      <main>
        <h1>Free, and still in testing.</h1>
        <p className="lp-lede">For Mac and Windows. It’s a test build, so your computer asks you to approve it the first time.</p>
        <Download />
        <ol className="lp-steps">
          <li>
            <h3>Open it</h3>
            <p>
              Mac: drag Classmate into Applications, open it, click Done, then go to <b>System Settings → Privacy &amp; Security</b> and click <b>Open Anyway</b>. Windows: run
              the installer, then <b>More info → Run anyway</b>.
            </p>
          </li>
          <li>
            <h3>Add a free AI key</h3>
            <p>The key is a code from Google that lets Classmate use its AI, called Gemini. Google only gives keys to adults, so if you’re under 18, a parent or guardian sets it up.</p>
          </li>
          <li>
            <h3>Say “Hey Classmate”</h3>
            <p>Switch this on in Settings → Voice. Or press ⌥⇧Space (Alt+Shift+Space on Windows), and talk or type.</p>
          </li>
        </ol>
        <section className="lp-next">
          <h2>Coming next</h2>
          <ul>
            {NEXT.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </section>
        <section id="questions">
          <h2>Questions</h2>
          {FAQ.map(([q, a]) => (
            <details key={q}>
              <summary>{q}</summary>
              <p>{a}</p>
            </details>
          ))}
        </section>
      </main>
      <footer className="lp-foot">
        <span>© 2026 Classmate</span>
        <Link href="/support">Support</Link>
        <a href={`mailto:${SUPPORT_EMAIL}`}>Email us</a>
        <Link href="/privacy">Privacy</Link>
        <Link href="/terms">Terms</Link>
        <p>Mac and macOS are trademarks of Apple Inc. Classmate is not affiliated with Apple.</p>
      </footer>
    </div>
  );
}
