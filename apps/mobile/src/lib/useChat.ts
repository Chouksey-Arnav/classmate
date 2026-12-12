import * as Haptics from 'expo-haptics';
import { useCallback, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { ClassmateError, streamReply, type ChatTurn, type Transport } from './ai/client.ts';
import { extractRich, plainText, visibleWhileStreaming, type Visual } from './ai/rich.ts';
import type { Mode } from './ai/prompts.ts';
import { chooseTier, type Tier } from './ai/route.ts';
import { runIntent } from './commands.ts';
import { hasAiConsent, requestAiConsent } from './consentGate.ts';
import { parseIntent } from './intents.ts';
import { sendReport, type ReportReason } from './report.ts';
import { startTimer } from './plan/actions.ts';
import { formatWhen } from './plan/when.ts';
import { secrets } from './secrets.ts';
import { actions, getState } from './store.ts';
import { SentenceFeed } from './voice/speakable.ts';
import type { Speaker } from './voice/speaker.ts';
import { startSpeaking, stopSpeaking } from './voice/session.ts';

export type Message = {
  id: string;
  role: 'user' | 'model';
  text: string;
  imageUri?: string;
  imageBase64?: string;
  status?: 'thinking' | 'streaming' | 'done' | 'error';
  thinkingKind?: 'fast' | 'smart' | 'deep' | 'image';
  saved?: string[]; // memories filed from this reply
  visuals?: Visual[];
  choices?: string[];
  note?: string; // a small status line under the reply ("Timer set: 10 min")
  confirm?: { label: string; run: () => Promise<string> };
  /** Written by the AI model (not an on-device reply), so it can be reported. */
  ai?: boolean;
  /** Flagged by the student: hidden, and sent for review. */
  reported?: 'sent' | 'offline';
};

const mid = () => Math.random().toString(36).slice(2);

/** Resolves once the app is in the foreground again (or right away if it is). Rejects if the reply is stopped. */
function untilActive(signal: AbortSignal): Promise<void> {
  if (AppState.currentState === 'active') return Promise.resolve();
  return new Promise((resolve, reject) => {
    const sub = AppState.addEventListener('change', (st) => {
      if (st === 'active') {
        sub.remove();
        resolve();
      }
    });
    signal.addEventListener('abort', () => {
      sub.remove();
      reject(new Error('aborted'));
    });
  });
}

async function currentTransport(): Promise<Transport> {
  if (getState().transport === 'direct') {
    const apiKey = await secrets.getGeminiKey();
    if (apiKey) return { kind: 'direct', apiKey };
  }
  return { kind: 'proxy' };
}

/** What the model should know right now: name, local time, memory, and what's coming up in their plan. */
function promptContext() {
  const s = getState();
  const now = new Date();
  const agenda = s.tasks
    .filter((t) => !t.done && t.at && t.at > now.getTime() - 3_600_000)
    .sort((a, b) => a.at! - b.at!)
    .slice(0, 8)
    .map((t) => `${formatWhen(t.at!, now)} · ${t.title}`);
  return {
    name: s.name || undefined,
    now: now.toLocaleString('en-US', { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }),
    memories: s.facts.map((f) => f.text),
    agenda,
  };
}

export function useChat(mode: Mode) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [busy, setBusy] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const msgsRef = useRef<Message[]>([]);
  msgsRef.current = messages;

  const patch = (id: string, p: Partial<Message>) => setMessages((ms) => ms.map((m) => (m.id === id ? { ...m, ...p } : m)));

  const send = useCallback(
    async (text: string, image?: { uri: string; base64: string }) => {
      const trimmed = text.trim();
      if ((!trimmed && !image) || busy) return;
      Haptics.selectionAsync().catch(() => {});
      stopSpeaking(); // a new question silences the last answer
      const speak = getState().voice.auto;

      const user: Message = { id: mid(), role: 'user', text: trimmed, imageUri: image?.uri, imageBase64: image?.base64 };
      const replyId = mid();

      // 1) Instant on-device commands — no network, so no consent needed.
      if (!image) {
        const result = await runIntent(parseIntent(trimmed)).catch(() => null);
        if (result) {
          setMessages((ms) => [...ms, user, { id: replyId, role: 'model', text: result.reply, status: 'done', confirm: result.confirm }]);
          if (speak) startSpeaking(replyId).then((v) => (v.say(new SentenceFeed().finish(result.reply)), v.end()));
          return;
        }
      }

      // 2) Nothing goes to an AI provider without the student's OK (App Store guideline 5.1.2(i)).
      let userShown = false;
      if (!hasAiConsent()) {
        setMessages((ms) => [...ms, user]);
        userShown = true;
        setBusy(true);
        const ok = await requestAiConsent();
        setBusy(false);
        if (!ok) {
          setMessages((ms) => [
            ...ms,
            { id: replyId, role: 'model', text: 'No problem, nothing was sent. Your plan, timers, memory and links still work. Ask again whenever you’re ready.', status: 'done' },
          ]);
          return;
        }
      }

      // 3) Model call, streamed.
      const tier: Tier = chooseTier({ text: trimmed, hasImage: !!image, mode });
      const thinkingKind = image ? 'image' : tier;
      setMessages((ms) => [...ms, ...(userShown ? [] : [user]), { id: replyId, role: 'model', text: '', status: 'thinking', thinkingKind }]);
      setBusy(true);
      const ctrl = new AbortController();
      abortRef.current = ctrl;

      // Only the last image is sent (photos are big); older turns go as text.
      const history: ChatTurn[] = [...msgsRef.current.filter((m) => m.id !== user.id), user]
        .filter((m) => m.status !== 'error' && (m.text || m.imageBase64 || m.visuals?.length))
        .slice(-12)
        .map((m, i, arr) => ({
          role: m.role,
          // The model's own diagrams were stripped from its text; tell it they were shown so it doesn't redo them.
          text:
            (plainText(m.text) || (m.imageBase64 ? 'Here is a photo of my work.' : '')) +
            (m.visuals?.length ? `\n[Shown as a diagram: ${m.visuals.map((v) => v.title || v.type).join(', ')}]` : ''),
          imageBase64: i === arr.length - 1 ? m.imageBase64 : undefined,
        }));

      let raw = '';
      // Voice: sentences are spoken as soon as each one is complete, while the rest is still streaming.
      let voice: Promise<Speaker> | null = null;
      let feed = new SentenceFeed();
      const sayNew = (final: boolean) => {
        if (!voice) return;
        const shown = visibleWhileStreaming(raw);
        const sentences = final ? feed.finish(shown) : feed.push(shown);
        if (sentences.length || final) voice.then((v) => (v.say(sentences), final && v.end()));
      };
      // iOS suspends the app soon after the screen locks, which kills a long Auto reply mid-stream. If that happens,
      // the reply starts again by itself as soon as the student is back, instead of leaving an error behind.
      let leftApp = AppState.currentState !== 'active';
      const appSub = AppState.addEventListener('change', (st) => {
        if (st !== 'active') leftApp = true;
      });
      try {
        for (let attempt = 0; ; attempt++) {
          raw = '';
          feed = new SentenceFeed();
          voice = speak ? startSpeaking(replyId) : null;
          try {
            const transport = await currentTransport();
            for await (const delta of streamReply({ transport, mode, tier, history, context: promptContext(), signal: ctrl.signal })) {
              raw += delta;
              patch(replyId, { text: visibleWhileStreaming(raw), status: 'streaming' });
              sayNew(false);
            }
            break;
          } catch (e) {
            stopSpeaking();
            if (ctrl.signal.aborted || !leftApp || attempt >= 1) throw e;
            patch(replyId, { text: '', status: 'thinking', thinkingKind });
            await untilActive(ctrl.signal);
            leftApp = false;
          }
        }
        sayNew(true);
        const { visible, memories, visuals, choices, timerMinutes } = extractRich(raw);
        const saved = memories.filter((m) => actions.addFact(m, 'classmate'));
        const note = timerMinutes ? await startTimer(timerMinutes).catch(() => undefined) : undefined;
        const empty = !plainText(visible) && !visuals.length;
        patch(replyId, { text: empty ? 'Hmm, I came up empty. Try rephrasing?' : visible, status: 'done', saved, visuals, choices, note, ai: !empty });
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      } catch (e) {
        stopSpeaking();
        if (ctrl.signal.aborted) {
          patch(replyId, { text: visibleWhileStreaming(raw) || 'Stopped.', status: 'done', ai: !!visibleWhileStreaming(raw) });
        } else {
          patch(replyId, { text: e instanceof ClassmateError ? e.message : 'Something went wrong. Try again.', status: 'error' });
        }
      } finally {
        appSub.remove();
        setBusy(false);
        abortRef.current = null;
      }
    },
    [busy, mode],
  );

  const stop = useCallback(() => {
    abortRef.current?.abort();
    stopSpeaking();
  }, []);

  const confirm = useCallback(async (id: string) => {
    const m = msgsRef.current.find((x) => x.id === id);
    if (!m?.confirm) return;
    const run = m.confirm.run;
    patch(id, { confirm: undefined });
    const reply = await run().catch(() => 'Couldn’t open that.');
    setMessages((ms) => [...ms, { id: mid(), role: 'model', text: reply, status: 'done' }]);
  }, []);

  const report = useCallback(
    async (id: string, reason: ReportReason) => {
      const m = msgsRef.current.find((x) => x.id === id);
      if (!m || m.reported) return;
      stopSpeaking();
      patch(id, { reported: 'sent', choices: undefined, confirm: undefined }); // hide it right away
      const ok = await sendReport(plainText(m.text), reason, mode);
      if (!ok) patch(id, { reported: 'offline' });
    },
    [mode],
  );

  return { messages, busy, send, stop, confirm, report, clear: () => setMessages([]) };
}
