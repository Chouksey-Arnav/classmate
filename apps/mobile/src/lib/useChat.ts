import * as Haptics from 'expo-haptics';
import { useCallback, useRef, useState } from 'react';
import { ClassmateError, streamReply, type ChatTurn, type Transport } from './ai/client.ts';
import { extractMemories, visibleWhileStreaming } from './ai/memoryTags.ts';
import type { Mode } from './ai/prompts.ts';
import { chooseTier, type Tier } from './ai/route.ts';
import { runIntent } from './commands.ts';
import { parseIntent } from './intents.ts';
import { secrets } from './secrets.ts';
import { actions, getState } from './store.ts';

export type Message = {
  id: string;
  role: 'user' | 'model';
  text: string;
  imageUri?: string;
  imageBase64?: string;
  status?: 'thinking' | 'streaming' | 'done' | 'error';
  thinkingKind?: 'fast' | 'smart' | 'image';
  saved?: string[]; // memories filed from this reply
  confirm?: { label: string; run: () => Promise<string> };
};

const mid = () => Math.random().toString(36).slice(2);

async function currentTransport(): Promise<Transport> {
  if (getState().transport === 'direct') {
    const apiKey = await secrets.getGeminiKey();
    if (apiKey) return { kind: 'direct', apiKey };
  }
  return { kind: 'proxy' };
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

      const user: Message = { id: mid(), role: 'user', text: trimmed, imageUri: image?.uri, imageBase64: image?.base64 };
      const replyId = mid();

      // 1) Instant on-device commands — no network.
      if (!image) {
        const result = await runIntent(parseIntent(trimmed)).catch(() => null);
        if (result) {
          setMessages((ms) => [...ms, user, { id: replyId, role: 'model', text: result.reply, status: 'done', confirm: result.confirm }]);
          return;
        }
      }

      // 2) Model call, streamed.
      const tier: Tier = chooseTier({ text: trimmed, hasImage: !!image });
      const thinkingKind = image ? 'image' : tier;
      setMessages((ms) => [...ms, user, { id: replyId, role: 'model', text: '', status: 'thinking', thinkingKind }]);
      setBusy(true);
      const ctrl = new AbortController();
      abortRef.current = ctrl;

      // Only the last image is sent (photos are big); older turns go as text.
      const history: ChatTurn[] = [...msgsRef.current, user]
        .filter((m) => m.status !== 'error' && (m.text || m.imageBase64))
        .slice(-12)
        .map((m, i, arr) => ({
          role: m.role,
          text: m.text || (m.imageBase64 ? 'Here is a photo of my work.' : ''),
          imageBase64: i === arr.length - 1 ? m.imageBase64 : undefined,
        }));

      let raw = '';
      try {
        const transport = await currentTransport();
        for await (const delta of streamReply({ transport, mode, tier, history, memories: getState().facts.map((f) => f.text), signal: ctrl.signal })) {
          raw += delta;
          patch(replyId, { text: visibleWhileStreaming(raw), status: 'streaming' });
        }
        const { visible, memories } = extractMemories(raw);
        const saved = memories.filter((m) => actions.addFact(m, 'classmate'));
        patch(replyId, { text: visible || 'Hmm, I came up empty. Try rephrasing?', status: 'done', saved });
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      } catch (e) {
        if (ctrl.signal.aborted) {
          patch(replyId, { text: visibleWhileStreaming(raw) || 'Stopped.', status: 'done' });
        } else {
          patch(replyId, { text: e instanceof ClassmateError ? e.message : 'Something went wrong. Try again.', status: 'error' });
        }
      } finally {
        setBusy(false);
        abortRef.current = null;
      }
    },
    [busy, mode],
  );

  const stop = useCallback(() => abortRef.current?.abort(), []);

  const confirm = useCallback(async (id: string) => {
    const m = msgsRef.current.find((x) => x.id === id);
    if (!m?.confirm) return;
    const run = m.confirm.run;
    patch(id, { confirm: undefined });
    const reply = await run().catch(() => 'Couldn’t open that.');
    setMessages((ms) => [...ms, { id: mid(), role: 'model', text: reply, status: 'done' }]);
  }, []);

  return { messages, busy, send, stop, confirm, clear: () => setMessages([]) };
}
