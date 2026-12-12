// Keep in step with what the app actually does: apps/mobile/src/components/Consent.tsx (the in-app disclosure),
// lib/ai/client.ts (what is sent), lib/report.ts (reports). Have it reviewed by a lawyer before submission; the
// founder is a minor, so a parent or guardian signs off too.
import Link from 'next/link';
import { POLICY_UPDATED, SUPPORT_EMAIL } from '@/lib/site';

export const metadata = { title: 'Privacy — Classmate' };

export default function Privacy() {
  return (
    <main className="wrap legal">
      <Link href="/">← Classmate</Link>
      <h1>Privacy Policy</h1>
      <p>Last updated {POLICY_UPDATED}.</p>
      {process.env.NODE_ENV !== 'production' && <p className="draft">Development preview. Have this policy reviewed before submitting the app.</p>}

      <p>
        Classmate is a study app for students. We collect as little as we can, we don’t sell data, we don’t show ads, and we don’t track you across apps or
        websites. Classmate has no accounts and no analytics or advertising SDKs.
      </p>

      <h2>What stays on your phone</h2>
      <ul>
        <li>Your first name (if you give one), the facts in Memory, your quick links, your Plan, timers and settings. You can view and delete them in the app, or erase everything in Settings.</li>
        <li>Chats are not saved. They clear when you close the app.</li>
        <li>Any API keys you add (Gemini, Fish Audio) are kept in the iPhone Keychain and are never sent to us.</li>
        <li>Reminders and timers are local notifications scheduled on your phone.</li>
      </ul>

      <h2>What is sent to answer you, and to whom</h2>
      <p>Only after you agree in the app (you can turn this off in Settings at any time):</p>
      <ul>
        <li>
          <strong>Sent:</strong> your message and up to the last 12 messages of that chat, a photo if you take one in Learn mode, your first name, the
          facts in Memory, up to 8 upcoming Plan items, and your local time.
        </li>
        <li>
          <strong>To:</strong> our server, which passes it to <strong>Google’s Gemini API</strong> to write the reply. Our server does not store or log the
          content of your messages. Google processes it under the Gemini API terms; on the paid service we use, Google does not use it to improve its
          products, and may keep it for a limited time to detect abuse.
        </li>
        <li>Before anything leaves your phone, text that looks like a password, login code, card number or API key is removed.</li>
        <li>
          <strong>Your own Gemini key (adults only):</strong> messages go from your phone directly to Google under your own agreement with Google. On
          Google’s free tier, Google may use them to improve its products.
        </li>
        <li>
          <strong>Natural voice (optional, off by default):</strong> if you add a Fish Audio key, the text of each reply is sent from your phone to Fish
          Audio to make the audio, under Fish Audio’s terms and privacy policy. The built-in iPhone voice never leaves your phone.
        </li>
      </ul>

      <h2>Reports</h2>
      <p>
        If you report a reply, we receive the text of that reply and the reason you picked, nothing else from your chat. We use reports only to make
        Classmate safer, and delete them within 90 days.
      </p>

      <h2>Technical data</h2>
      <p>
        Like any website, our hosting provider (Vercel) processes your IP address and request times to deliver the service, and we use IP addresses
        briefly to stop abuse (rate limiting). We don’t use them to identify you.
      </p>

      <h2>Camera and notifications</h2>
      <p>The camera is used only when you open it to snap a page. Classmate never reads your photo library. Notifications are optional and only remind you of things you set.</p>

      <h2>Children and teens</h2>
      <p>
        Classmate is for students 13 and older. If you are under 13, please don’t use Classmate. If you believe a child under 13 has sent us information,
        contact us and we’ll delete it.
      </p>

      <h2>Your choices</h2>
      <ul>
        <li>Turn off AI answers in Settings: nothing more is sent to an AI service.</li>
        <li>Delete any memory item or link, or use Settings → Erase everything.</li>
        <li>Because we don’t keep your chats or have accounts, there is nothing of yours stored on our servers to delete. Ask us anything at the address below.</li>
      </ul>

      <h2>Changes</h2>
      <p>If what we send or who we send it to changes, we’ll update this page and ask for your OK again in the app.</p>

      <h2>Contact</h2>
      <p>
        Questions or requests: <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>
      </p>
    </main>
  );
}
