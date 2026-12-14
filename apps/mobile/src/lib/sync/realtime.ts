// Listens for the server's empty "changed" pings (migration classmate_sync: realtime.send on 'cm-sync-<channel>') and
// calls onPing, so a timer started on the Mac shows on the phone within a second. PURE MODULE: takes any WebSocket
// constructor (browser, React Native, Node 22+/Electron all have one), no Supabase SDK.
//
// Speaks just enough of Supabase Realtime's Phoenix protocol: join a public broadcast channel, heartbeat every 25 s,
// reconnect with backoff. The channel name is a 128-bit secret from GET /me/sync; the ping carries no data (only a
// number), so even someone who learned the name would learn only *when* something changed, never what.

type WS = {
  readyState: number;
  send(data: string): void;
  close(): void;
  onopen: ((ev: unknown) => void) | null;
  onmessage: ((ev: { data: unknown }) => void) | null;
  onclose: ((ev: unknown) => void) | null;
  onerror: ((ev: unknown) => void) | null;
};
export type WSCtor = new (url: string) => WS;

export type Pinger = { stop(): void; readonly connected: boolean };

export function listenForChanges(opts: { url: string; key: string; channel: string; onPing: () => void; WebSocket: WSCtor; onState?: (connected: boolean) => void }): Pinger {
  const topic = `realtime:cm-sync-${opts.channel}`;
  let ws: WS | null = null;
  let ref = 0;
  let beat: ReturnType<typeof setInterval> | null = null;
  let retry: ReturnType<typeof setTimeout> | null = null;
  let failures = 0;
  let stopped = false;
  let connected = false;
  const setConnected = (v: boolean) => {
    if (connected !== v) (connected = v), opts.onState?.(v);
  };
  const send = (m: object) => ws && ws.readyState === 1 && ws.send(JSON.stringify(m));

  const open = () => {
    if (stopped) return;
    const sep = opts.url.includes('?') ? '&' : '?';
    try {
      ws = new opts.WebSocket(`${opts.url}${sep}apikey=${encodeURIComponent(opts.key)}&vsn=1.0.0`);
    } catch {
      return later();
    }
    ws.onopen = () => {
      failures = 0;
      send({ topic, event: 'phx_join', ref: String(++ref), payload: { config: { broadcast: { self: false, ack: false }, presence: { key: '' }, private: false } } });
      beat = setInterval(() => send({ topic: 'phoenix', event: 'heartbeat', payload: {}, ref: String(++ref) }), 25_000);
    };
    ws.onmessage = (ev) => {
      let m: { topic?: string; event?: string; payload?: { status?: string; event?: string } };
      try {
        m = JSON.parse(String(ev.data));
      } catch {
        return;
      }
      if (m.topic !== topic) return;
      if (m.event === 'phx_reply' && m.payload?.status === 'ok') {
        setConnected(true);
        opts.onPing(); // joined: catch up on anything that changed while we weren't listening
      } else if (m.event === 'broadcast' && m.payload?.event === 'changed') opts.onPing();
      else if (m.event === 'phx_error' || m.event === 'phx_close') ws?.close();
    };
    ws.onerror = () => ws?.close();
    ws.onclose = () => {
      setConnected(false);
      if (beat) clearInterval(beat);
      beat = null;
      ws = null;
      later();
    };
  };
  const later = () => {
    if (stopped || retry) return;
    failures++;
    const wait = Math.min(60_000, 1000 * 2 ** Math.min(failures, 6)) * (0.8 + Math.random() * 0.4);
    retry = setTimeout(() => ((retry = null), open()), wait);
  };
  open();
  return {
    stop() {
      stopped = true;
      if (retry) clearTimeout(retry);
      if (beat) clearInterval(beat);
      const w = ws;
      ws = null;
      if (w) {
        w.onclose = null;
        w.close();
      }
      setConnected(false);
    },
    get connected() {
      return connected;
    },
  };
}
