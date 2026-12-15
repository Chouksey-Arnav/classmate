// Keep in step with what the apps actually do. Accounts: supabase/functions/api (rules.ts is the allow-list of what
// the server keeps), supabase/migrations (every column), apps/desktop/src/main/account.ts, apps/web/src/app/api/account.
// Keep in step with what the apps actually do. iPhone: apps/mobile/src/components/Consent.tsx (the in-app disclosure),
// lib/ai/client.ts (what is sent), lib/report.ts (reports). Mac: apps/desktop/src/main/context.ts and ai.ts (what is
// sent), secrets.ts (keys and logins), wakeModel.ts (the speech model download). Have it reviewed by a lawyer before submission; the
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
        websites. Classmate has no analytics or advertising SDKs. A Classmate account is optional. With one, only your tasks and the timer you’re running reach our server, so
        they’re the same on every device; what you write in notes, say and show Classmate never does.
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

      <h2>Classmate for Mac and Windows</h2>
      <p>The computer app (Mac or Windows) works differently from the iPhone app: it talks to the AI company behind your own key, not to us.</p>
      <ul>
        <li>
          <strong>Stays on your computer:</strong> your notes, tasks, links, memory, settings and Auto mode history, in one file in the app’s data folder. Your AI
          keys are encrypted on your computer. Saved logins are encrypted with your Mac’s keychain, or on Windows with Windows’ own data protection.
        </li>
        <li>
          <strong>Sent, only when you ask or while Auto mode runs:</strong> your message and recent chat, a screenshot of your screen or a camera photo if you
          asked Classmate to look, your first name, memory, up to 8 upcoming tasks, the names of your saved links and logins (never a password), your local
          time, and while Auto mode runs, the setup sheet you wrote for it (your links, teachers and what you said about yourself).
        </li>
        <li>
          <strong>To:</strong> Anthropic (Claude) or Google (Gemini), whichever key you add, under your own agreement with them. Both require key holders to be
          18 or older. We don’t receive any of it. If you choose “Classmate account” in Settings, it goes to our server and Google’s Gemini API as described
          above.
        </li>
        <li>
          <strong>“Hey Classmate”</strong> is off until you turn it on. The listening runs on your computer with an on-device speech model and nothing is sent until
          you ask a question. Turning it on downloads that model (about 40 MB) once from a public GitHub Pages site; no audio or personal data goes with that
          download.
        </li>
        <li>
          <strong>Saved logins (optional):</strong> the AI never sees a password. Classmate fills a login itself, only on the exact https site you saved it for.
        </li>
        <li>
          <strong>Gmail (optional, read-only):</strong> if you connect it, Classmate reads the subject, sender, date and Google’s short preview of the last
          two weeks of email (not promotions or social), on your computer. It can’t send, delete or change email, and it never opens message bodies or
          attachments. Assignments it finds become tasks and teachers’ names go into your memory; the email itself is never sent to the AI or to us.
          Those tasks are like any other: with a Classmate account they sync as described below. Stop it in Settings → Integrations, and remove access
          fully at myaccount.google.com/permissions.
        </li>
        <li>Microphone, camera, screen recording and accessibility are each asked for by macOS, and you can turn any of them off in System Settings.</li>
      </ul>

      <h2>Classmate account (optional)</h2>
      <p>
        You can use Classmate without an account. With one, your tasks, the timer you’re running, your settings and focus time follow you between your Mac,
        PC, iPhone and the web app. You sign in
        with a 6-digit code we email you; there’s no password.
      </p>
      <ul>
        <li>
          <strong>What our server keeps:</strong> a random account ID; your age range (13–17 or 18 and over); which version of these Terms you agreed to and
          when; your grade and daily focus goal, if you set them; your Classmate switches (such as sounds, voice speed, Pomodoro lengths, how Auto mode
          handles homework, and whether Classmate Voice is on and which speech model it uses); minutes of finished Pomodoro focus per day; how many answers Classmate gave you per day and how many AI tokens that used
          (counts only, never the questions or answers); and, for each place you’re signed in, the kind of device (Mac, Windows, Linux, iPhone or web), the app
          version and when it was last used.
        </li>
        <li>
          <strong>Your tasks and timer:</strong> each task’s title, its due date or reminder time, whether it’s done and when, where it came from (you,
          Classmate (including assignments it found in your Gmail, if connected), Auto mode or Google Classroom, and for Classroom the course and assignment numbers), and the timer that’s running (its lengths,
          label and start time). These are kept so they show up on every device you sign in on. When you delete a task, its words are removed from our
          server at once; a blank marker stays for up to 60 days so your other devices delete it too.
        </li>
        <li>
          <strong>Sign-in log:</strong> when a code was sent, a code was wrong or expired, someone signed in, signed up or out, a device was removed, or
          an account was deleted, with the kind of device and the time. Never your email or IP address. Kept 180 days, so we can spot and stop abuse.
        </li>
        <li>
          <strong>Not your email address.</strong> We keep only a one-way fingerprint of it (a keyed hash) so we can recognise you next time. It can’t be
          turned back into your address. Sign-in codes and session keys are also stored only as hashes. Codes expire after 10 minutes.
        </li>
        <li>
          <strong>Never on our server:</strong> your name, notes, memories, school, classes, teachers, saved logins, API keys, Google account, email, photos,
          screenshots, and anything you ask or tell Classmate. Those stay on your device. Signed out, your tasks and timer stay on your device too.
        </li>
        <li>
          <strong>Email delivery:</strong> to send your code, your address goes to the mailbox provider that sends Classmate’s email
          (today <strong>Google Gmail</strong>, Google LLC). It is used only to deliver that email, and the sent message stays in that mailbox’s sent
          folder under Google’s privacy policy until we delete it.
        </li>
        <li>
          <strong>Where it’s stored:</strong> in a database run by <strong>Supabase</strong> (servers in the United States). Only our server code can read it.
        </li>
        <li>
          <strong>Abuse protection:</strong> to stop someone guessing codes or flooding inboxes, we count sign-in attempts per address fingerprint and per
          fingerprint of your IP address. Those counts are deleted after a day; we never store your IP address itself.
        </li>
        <li>
          <strong>Your controls:</strong> in Settings → Account (Mac or iPhone) or on the web app you can see where you’re signed in and sign any of them out, download
          everything your account holds, and delete your account. Deleting removes it from our server right away. Nothing on your computer is deleted.
        </li>
      </ul>

      <h2>Reports</h2>
      <p>
        If you report a reply, we receive the text of that reply and the reason you picked, nothing else from your chat. We use reports only to make
        Classmate safer, and delete them within 90 days.
      </p>

      <h2>Technical data</h2>
      <p>
        Like any website, our hosting provider processes your IP address and request times to deliver the service, and we use IP addresses
        briefly to stop abuse (rate limiting). We don’t use them to identify you.
      </p>

      <h2>Camera and notifications</h2>
      <p>The camera is used only when you open it to snap a page. Classmate never reads your photo library. Notifications are optional and only remind you of things you set.</p>

      <h2>Children and teens</h2>
      <p>
        Classmate is for students 13 and older. If you are under 13, please don’t use Classmate. Making an account asks your age range, and accounts
        can’t be made by anyone who says they’re under 13. If you’re 13 to 17, please go over this policy with a parent or guardian. If you believe a child
        under 13 has sent us information, contact us and we’ll delete it.
      </p>

      <h2>Your choices</h2>
      <ul>
        <li>Turn off AI answers in Settings: nothing more is sent to an AI service.</li>
        <li>Delete any memory item or link, or use Settings → Erase everything.</li>
        <li>We don’t keep your chats. If you made an account, delete it in Settings → Account or the web app, or ask us at the address below.</li>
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
