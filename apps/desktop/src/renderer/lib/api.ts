// The page side of the bridge in src/preload. Everything the windows do goes through invoke/on.
import { useEffect, useState } from 'react';
import type { State } from '../../shared/types.ts';

type Bridge = { invoke: <T = unknown>(channel: string, payload?: unknown) => Promise<T>; on: (event: string, fn: (payload: any) => void) => () => void };
declare global {
  interface Window {
    classmate: Bridge;
  }
}

export const invoke = <T = unknown>(channel: string, payload?: unknown): Promise<T> => window.classmate.invoke<T>(channel, payload);
export const on = (event: string, fn: (payload: any) => void) => window.classmate.on(event, fn);

/** Electron wraps thrown errors as "Error invoking remote method 'x': Error: message". Show only the message. */
export const errorText = (e: unknown) => String((e as Error)?.message ?? e).replace(/^Error invoking remote method '[^']+': (\w*Error: )?/, '');

let cached: State | null = null;
const subs = new Set<(s: State) => void>();
let wired = false;
function wire() {
  if (wired) return;
  wired = true;
  on('state', (s: State) => {
    cached = s;
    subs.forEach((f) => f(s));
  });
  void invoke<State>('state:get').then((s) => {
    cached = s;
    subs.forEach((f) => f(s));
  });
}

export function useAppState(): State | null {
  const [s, set] = useState<State | null>(cached);
  useEffect(() => {
    wire();
    subs.add(set);
    if (cached) set(cached);
    return () => void subs.delete(set);
  }, []);
  return s;
}

export function useEvent(event: string, fn: (payload: any) => void) {
  useEffect(() => on(event, fn), [event, fn]);
}

export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);

/** Which copy this is (shared/distribution.ts, IPC app:distribution). Asked once per window. */
export type Distribution = { channel: 'direct' | 'mas'; capabilities: Record<string, { state: 'available' | 'unverified' | 'unavailable'; reason?: string; userFacing?: boolean }> };
let distAsk: Promise<Distribution | null> | null = null;
export function useDistribution(): Distribution | null {
  const [d, setD] = useState<Distribution | null>(null);
  useEffect(() => {
    distAsk ??= invoke<Distribution>('app:distribution').catch(() => null);
    let live = true;
    void distAsk.then((v) => live && setD(v));
    return () => void (live = false);
  }, []);
  return d;
}
/** The Mac App Store copy has no hands (no Auto, no typing into other apps). False until main has answered. */
export const useNoHands = () => useDistribution()?.capabilities.pointerKeyboard?.state === 'unavailable';
