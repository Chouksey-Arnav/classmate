// The Support URL for App Store Connect.
import Link from 'next/link';
import { SUPPORT_EMAIL } from '@/lib/site';

export const metadata = { title: 'Support — Classmate' };

const FAQ = [
  ['iPhone: how do I delete my data?', 'Your tasks and timer live on your phone: long-press a task to delete it, or use Settings → Erase everything. If you signed in, delete your account in Settings → Account.'],
  ['iPhone: reminders don’t show up.', 'Open iPhone Settings → Notifications → Classmate and allow notifications. A task only reminds you if it has a time: long-press it to add one.'],
  ['iPhone: where did the timer go?', 'While a focus session runs it sits at the bottom of the Tasks tab. Tap it to open Focus, where you can pause or stop it.'],
  ['Mac: a reply was wrong or inappropriate.', 'Email us with what it said. We read every report.'],
  ['Mac: “Classmate can’t be opened” or “Apple could not verify” on first launch.', 'This test build isn’t notarized yet. Click Done, then open System Settings → Privacy & Security, scroll down and click Open Anyway. If you don’t see the button, open Terminal and run: xattr -dr com.apple.quarantine /Applications/Classmate.app'],
  ['Mac: it can’t click, type or see my screen.', 'Open System Settings → Privacy & Security, then turn Classmate on under Accessibility and Screen Recording. After installing a new test build, macOS may ask again: turn it off and on, or remove it with − and add it back.'],
  ['Mac: Auto mode or on-screen help says it needs a Claude key.', 'Those features run on Claude. Add a Claude key in Settings → AI. A Gemini key covers questions only.'],
];

export default function Support() {
  return (
    <main className="wrap legal">
      <Link href="/">← Classmate</Link>
      <h1>Support</h1>
      <p>
        Email <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>. We usually reply within two school days.
      </p>
      {FAQ.map(([q, a]) => (
        <section key={q}>
          <h2>{q}</h2>
          <p>{a}</p>
        </section>
      ))}
      <p>
        <Link href="/privacy">Privacy Policy</Link> · <Link href="/terms">Terms of Use</Link>
      </p>
    </main>
  );
}
