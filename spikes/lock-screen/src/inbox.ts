// Saves every lock screen answer the moment iOS hands it over, and posts "Saved" back to the lock screen as proof the
// app's code really ran. Started from index.ts before any screen exists.
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import { AppState } from 'react-native';
import { addAnswer, addOpen, EMPTY, type Answer, type Saved } from './answers.ts';

const KEY = 'locktest.v1';
const CATEGORY = 'homework'; // Expo: no ":" or "-" in category ids
/** One id per start of the app, to tell "was in the background" from "was fully closed". */
const RUN = `${Date.now()}.${Math.random().toString(36).slice(2, 8)}`;

Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
});

const listeners = new Set<(s: Saved) => void>();
export const onSaved = (l: (s: Saved) => void) => (listeners.add(l), () => void listeners.delete(l));

export async function load(): Promise<Saved> {
  const raw = await AsyncStorage.getItem(KEY);
  return raw ? (JSON.parse(raw) as Saved) : EMPTY;
}

// One write at a time, so two quick answers can't overwrite each other.
let queue: Promise<unknown> = Promise.resolve();
function change(fn: (s: Saved) => Saved): Promise<{ before: Saved; after: Saved }> {
  const next = queue.then(async () => {
    const before = await load();
    const after = fn(before);
    if (after !== before) await AsyncStorage.setItem(KEY, JSON.stringify(after));
    for (const l of listeners) l(after);
    return { before, after };
  });
  queue = next.catch(() => undefined);
  return next;
}

async function keep(r: Notifications.NotificationResponse) {
  const { identifier, content } = r.notification.request;
  if (content.data?.kind !== 'question') return;
  const action = r.actionIdentifier === 'add' || r.actionIdentifier === 'none' ? r.actionIdentifier : 'tap';
  const answer: Answer = {
    key: `${identifier}|${action}`,
    label: String(content.data.label),
    action,
    text: r.userText ?? '',
    savedAt: 0,
    askedBy: String(content.data.run),
    savedBy: RUN,
  };
  // The time is taken as it's written, not when the answer arrived.
  const { before, after } = await change((s) => addAnswer(s, { ...answer, savedAt: Date.now() }));
  if (after === before || action === 'tap') return;
  await Notifications.scheduleNotificationAsync({
    content: { title: `Saved for ${answer.label}`, body: action === 'none' ? 'No homework' : answer.text },
    trigger: null,
  });
}

Notifications.addNotificationResponseReceivedListener((r) => void keep(r));
// An answer that arrived before the line above ran: Expo keeps only the newest one.
const last = Notifications.getLastNotificationResponse();
if (last) void keep(last);

const opened = () => void change((s) => addOpen(s, Date.now()));
if (AppState.currentState === 'active') opened();
AppState.addEventListener('change', (st) => st === 'active' && opened());

/** Asks about each class, the first in `seconds`, then 5 seconds apart. Returns what to tell the tester. */
export async function ask(labels: string[], seconds: number): Promise<string> {
  const p = await Notifications.requestPermissionsAsync();
  if (!p.granted) return 'Notifications are off. Turn them on in Settings → Notifications → Lock Test.';
  await Notifications.setNotificationCategoryAsync(CATEGORY, [
    { identifier: 'add', buttonTitle: 'Add', textInput: { placeholder: 'read ch 12 due fri', submitButtonTitle: 'Save' }, options: { opensAppToForeground: false } },
    { identifier: 'none', buttonTitle: 'No homework', options: { opensAppToForeground: false } },
  ]);
  for (const [i, label] of labels.entries()) {
    await Notifications.scheduleNotificationAsync({
      content: { title: `Any homework for ${label}?`, body: 'Press and hold to answer.', sound: true, categoryIdentifier: CATEGORY, data: { kind: 'question', label, run: RUN } },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: new Date(Date.now() + (seconds + i * 5) * 1000) },
    });
  }
  return `Coming in ${seconds} seconds. Close the app and lock your phone now.`;
}

export const clear = () => change(() => EMPTY);
