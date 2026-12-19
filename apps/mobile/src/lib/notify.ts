// Local notifications: reminders, Pomodoro phase changes, timers. They fire with the app closed,
// which is the whole point for a student who walked away. Nothing here touches the network.
// Each one carries the screen it belongs to (`data.route`): tapping it opens Tasks or Focus (see app/_layout.tsx).
import * as Notifications from 'expo-notifications';
import { routeFor } from './plan/route.ts';

Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
});

let granted: boolean | null = null;

/** Ask once, at the moment it's needed (first reminder or timer), never on launch. */
export async function ensurePermission(): Promise<boolean> {
  if (granted) return true;
  const cur = await Notifications.getPermissionsAsync().catch(() => null);
  if (cur?.granted) return (granted = true);
  if (cur && !cur.canAskAgain) return (granted = false);
  const req = await Notifications.requestPermissionsAsync().catch(() => null);
  return (granted = !!req?.granted);
}

/** Is the student letting Classmate send notifications? Never asks. */
export async function notificationsAllowed(): Promise<'on' | 'off' | 'ask'> {
  const cur = await Notifications.getPermissionsAsync().catch(() => null);
  if (cur?.granted) return 'on';
  return cur && !cur.canAskAgain ? 'off' : 'ask';
}

/** Returns the notification id, or null if it couldn't be scheduled (past time, no permission). */
export async function scheduleAt(at: number, title: string, body: string): Promise<string | null> {
  if (at <= Date.now() + 1000) return null;
  if (!(await ensurePermission())) return null;
  return Notifications.scheduleNotificationAsync({
    content: { title, body, sound: true, data: { route: routeFor(title) } },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: new Date(at) },
  }).catch(() => null);
}

/** For reminders that arrive from another device: never asks for permission (that's asked at the moment the student
 *  sets a reminder here), just schedules if it's already allowed. */
export async function scheduleIfAllowed(at: number, title: string, body: string): Promise<string | null> {
  if (at <= Date.now() + 1000) return null;
  const cur = granted ?? (await Notifications.getPermissionsAsync().catch(() => null))?.granted ?? false;
  if (!cur) return null;
  granted = true;
  return Notifications.scheduleNotificationAsync({
    content: { title, body, sound: true, data: { route: routeFor(title) } },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: new Date(at) },
  }).catch(() => null);
}

export async function cancel(ids: (string | null | undefined)[]) {
  await Promise.all(ids.filter((x): x is string => !!x).map((i) => Notifications.cancelScheduledNotificationAsync(i).catch(() => {})));
}
