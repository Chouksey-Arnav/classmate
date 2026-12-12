// The Support URL for App Store Connect.
import Link from 'next/link';
import { SUPPORT_EMAIL } from '@/lib/site';

export const metadata = { title: 'Support — Classmate' };

const FAQ = [
  ['A reply was wrong or inappropriate.', 'Tap Report under it. It’s hidden right away and sent to us for review. You can also email us.'],
  ['How do I delete my data?', 'Your memory, links and plan live only on your phone: delete items in the Memory tab, or use Settings → Erase everything. We don’t keep your chats.'],
  ['How do I stop sending questions to the AI?', 'Settings → AI answers → Turn off. Plans, timers, memory and links keep working.'],
  ['Reminders don’t show up.', 'Open iPhone Settings → Notifications → Classmate and allow notifications.'],
  ['The camera won’t open.', 'Open iPhone Settings → Classmate and turn on Camera.'],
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
