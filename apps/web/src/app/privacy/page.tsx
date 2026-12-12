import Link from 'next/link';

export const metadata = { title: 'Privacy — Classmate' };

export default function Privacy() {
  return (
    <main className="wrap legal">
      <Link href="/">← Classmate</Link>
      <h1>Privacy Policy</h1>
      <p className="draft">DRAFT. Not legal advice. Must be reviewed by a lawyer (and a parent/guardian of the founder) before launch.</p>

      <h2>What stays on your phone</h2>
      <ul>
        <li>Your memory (facts you tell Classmate) and quick links are stored only on your device.</li>
        <li>You can view and delete every item in the Memory tab, or erase everything in Settings.</li>
      </ul>

      <h2>What we send to process a request</h2>
      <ul>
        <li>Your message, recent conversation, saved memory items, and any photo you choose to take are sent to our server and to our AI model provider to generate a reply.</li>
        <li>We remove anything that looks like a password, login code or card number before it leaves your device.</li>
        <li>We do not sell your data or use it for advertising.</li>
        <li>
          Voice (optional): with the built-in iPhone voice, replies are spoken on your phone and nothing is sent anywhere. If you add your own Fish Audio
          key, the text of each reply is sent from your phone directly to Fish Audio to turn it into speech, under Fish Audio’s own terms and privacy
          policy. Your key stays in your iPhone’s Keychain and is never sent to us.
        </li>
      </ul>

      <h2>What we never collect</h2>
      <ul>
        <li>Passwords or login codes for your school or any other account.</li>
        <li>Photos you didn’t take inside Classmate.</li>
      </ul>

      <h2>Children and teens</h2>
      <p>Classmate is intended for students aged 13 and older. If you are under 13, please don’t use Classmate.</p>

      <h2>Contact</h2>
      <p>Questions or deletion requests: privacy@classmate.app (placeholder, replace before launch).</p>
    </main>
  );
}
