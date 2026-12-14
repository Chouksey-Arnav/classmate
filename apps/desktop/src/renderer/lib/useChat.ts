// One conversation: streams a reply from the main process, speaks it sentence by sentence, keeps the history short.
import { useCallback, useEffect, useRef, useState } from 'react';
import { extractRich, replaceVisual, visibleWhileStreaming } from '../../../../mobile/src/lib/ai/rich.ts';
import { actionsOf, stripActions, type Actions } from '../../shared/actions.ts';
import { errorText, invoke, on, uid } from './api.ts';
import { hush, speaker } from './speech.ts';

export type Msg = { id: string; role: 'user' | 'assistant'; text: string; image?: string; streaming?: boolean; error?: boolean };
type SendOpts = { mode: 'ask' | 'learn'; image?: { base64: string; mediaType: 'image/jpeg' | 'image/png' }; wantsAnswer?: boolean; speak: boolean };

const KEEP_TURNS = 16;

export function useChat(onEvent?: (e: 'start' | 'first' | 'done' | 'error' | 'visual') => void, onActions?: (a: Actions) => void) {
  const [msgs, setMsgsState] = useState<Msg[]>([]);
  const msgsRef = useRef<Msg[]>([]);
  const setMsgs = useCallback((fn: (m: Msg[]) => Msg[]) => {
    msgsRef.current = fn(msgsRef.current);
    setMsgsState(msgsRef.current);
  }, []);
  const [busy, setBusy] = useState(false);
  const active = useRef<string | null>(null);
  const buf = useRef('');
  const voice = useRef<ReturnType<typeof speaker> | null>(null);
  const eventRef = useRef(onEvent);
  eventRef.current = onEvent;
  const actionsRef = useRef(onActions);
  actionsRef.current = onActions;

  useEffect(() => {
    const offD = on('chat:delta', ({ chatId, text }: { chatId: string; text: string }) => {
      if (chatId !== active.current) return;
      if (!buf.current) eventRef.current?.('first');
      buf.current += text;
      const full = stripActions(buf.current, true);
      voice.current?.push(visibleWhileStreaming(full));
      setMsgs((m) => m.map((x) => (x.id === chatId ? { ...x, text: full } : x)));
    });
    const offF = on('chat:done', ({ chatId }: { chatId: string }) => {
      if (chatId !== active.current) return;
      const raw = buf.current;
      const clean = stripActions(raw);
      voice.current?.finish(extractRich(clean).visible.replace(/⁣\d+⁣/g, ''));
      setMsgs((m) => m.map((x) => (x.id === chatId ? { ...x, text: clean, streaming: false } : x)));
      active.current = null;
      setBusy(false);
      eventRef.current?.('done');
      actionsRef.current?.(actionsOf(raw));
    });
    // The check pass (main/index.ts fixVisuals) found a diagram it couldn't draw and got it fixed: swap it in.
    const offV = on('chat:visualFix', ({ chatId, index, json }: { chatId: string; index: number; json: string }) => {
      setMsgs((m) => m.map((x) => (x.id === chatId && !x.streaming ? { ...x, text: replaceVisual(x.text, index, json) } : x)));
    });
    // They asked for a picture and the answer had none: the check pass drew one. It goes under the answer.
    const offA = on('chat:visualAdd', ({ chatId, json }: { chatId: string; json: string }) => {
      setMsgs((m) => m.map((x) => (x.id === chatId && !x.streaming && !x.error ? { ...x, text: `${x.text}\n\n<visual>${json}</visual>` } : x)));
      // 'done' already ran, so the hub's own check for a drawing missed this one: tell it to open the drawing.
      eventRef.current?.('visual');
    });
    const offE = on('chat:error', ({ chatId, error }: { chatId: string; error: string }) => {
      if (chatId !== active.current) return;
      setMsgs((m) => m.map((x) => (x.id === chatId ? { ...x, text: error, streaming: false, error: true } : x)));
      active.current = null;
      setBusy(false);
      eventRef.current?.('error');
    });
    return () => (offD(), offF(), offV(), offA(), offE());
  }, [setMsgs]);

  const cancel = useCallback(() => {
    if (active.current) void invoke('chat:cancel', active.current);
    hush();
    const id = active.current;
    active.current = null;
    setBusy(false);
    if (id) setMsgs((m) => m.map((x) => (x.id === id ? { ...x, streaming: false, text: x.text || 'Stopped.' } : x)));
  }, [setMsgs]);

  const send = useCallback(
    (text: string, opts: SendOpts) => {
      cancel();
      const user: Msg = { id: uid(), role: 'user', text, image: opts.image ? `data:${opts.image.mediaType};base64,${opts.image.base64}` : undefined };
      const reply: Msg = { id: uid(), role: 'assistant', text: '', streaming: true };
      buf.current = '';
      active.current = reply.id;
      voice.current = opts.speak ? speaker() : null;
      setBusy(true);
      eventRef.current?.('start');
      const next = [...msgsRef.current, user, reply].slice(-KEEP_TURNS * 2);
      setMsgs(() => next);
      {
        const history = next
          .filter((m) => m.id !== reply.id && !m.error && m.text.trim())
          .map((m) => {
            const turn: { role: 'user' | 'assistant'; text: string; imageBase64?: string; imageType?: string } = { role: m.role, text: m.role === 'assistant' ? extractRich(m.text).visible.replace(/⁣\d+⁣/g, '') || '…' : m.text };
            // Only the newest picture goes to the model; older ones become a note so the history stays small.
            if (m.id === user.id && opts.image) Object.assign(turn, { imageBase64: opts.image.base64, imageType: opts.image.mediaType });
            else if (m.image) turn.text = `[picture shared earlier] ${turn.text}`;
            return turn;
          });
        void invoke('chat:start', { chatId: reply.id, mode: opts.mode, history, wantsAnswer: opts.wantsAnswer }).catch((e) => {
          if (active.current !== reply.id) return;
          setMsgs((m) => m.map((x) => (x.id === reply.id ? { ...x, text: errorText(e), streaming: false, error: true } : x)));
          active.current = null;
          setBusy(false);
        });
      }
    },
    [cancel, setMsgs],
  );

  const reset = useCallback(() => {
    cancel();
    setMsgs(() => []);
  }, [cancel, setMsgs]);

  /** Show something Classmate did itself (opened an app, saved a link) as a reply, without asking the model. */
  const local = useCallback((userText: string | null, replyText: string) => {
    setMsgs((m) => [...m, ...(userText ? [{ id: uid(), role: 'user' as const, text: userText }] : []), { id: uid(), role: 'assistant' as const, text: replyText }].slice(-KEEP_TURNS * 2));
  }, [setMsgs]);

  return { msgs, busy, send, cancel, reset, local };
}
