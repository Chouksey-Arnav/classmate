// Executes on-device intents instantly (no model call). Returns the assistant's reply,
// or null if the request should go to the model.
import * as Clipboard from 'expo-clipboard';
import * as Linking from 'expo-linking';
import { router } from 'expo-router';
import { findApp, findQuickLink } from './apps.ts';
import type { Intent } from './intents.ts';
import { addFromText, startPomodoro, startTimer } from './plan/actions.ts';
import { actions, getState } from './store.ts';

export type CommandResult =
  | { reply: string; confirm?: { label: string; run: () => Promise<string> } }
  | null;

const URL_RE = /\bhttps?:\/\/[^\s<>"']+/i;

export async function runIntent(intent: Intent): Promise<CommandResult> {
  switch (intent.kind) {
    case 'camera':
      router.navigate('/learn');
      return { reply: 'Camera’s up — point it at the page and tap the shutter.' };

    case 'remember': {
      const ok = actions.addFact(intent.fact, 'you');
      return {
        reply: ok
          ? `Saved to memory: “${intent.fact}”. You can see or delete it in the Memory tab.`
          : 'I can’t store that — it looks like a password or code. For school logins, use your school’s sign-in page.',
      };
    }

    case 'forget': {
      const n = actions.forgetMatching(intent.query);
      return { reply: n ? `Forgot ${n} thing${n > 1 ? 's' : ''} about “${intent.query}”.` : `I didn’t have anything saved about “${intent.query}”.` };
    }

    case 'saveLink': {
      let url = intent.url;
      if (!url) {
        // "save THIS link" → the student just copied it. iOS will show its paste-permission banner.
        const clip = (await Clipboard.getStringAsync().catch(() => '')) ?? '';
        url = clip.match(URL_RE)?.[0] ?? null;
      }
      if (!url) {
        return { reply: `Copy the link first (Share → Copy Link), then say “save this link as ${intent.name}” again.` };
      }
      actions.saveLink(intent.name, url);
      return { reply: `Saved “${intent.name}”. Next time just say “open ${intent.name}”.` };
    }

    case 'open': {
      const link = findQuickLink(intent.target, getState().links);
      if (link) {
        actions.bumpLink(link.id);
        await Linking.openURL(link.url);
        return { reply: `Opening ${link.name}…` };
      }
      const app = findApp(intent.target);
      if (app) {
        if (app.scheme && (await Linking.canOpenURL(app.scheme).catch(() => false))) {
          await Linking.openURL(app.scheme);
          return { reply: `Opening ${app.name}…` };
        }
        return {
          reply: `${app.name} isn’t installed. Open it in the browser?`,
          confirm: {
            label: `Open ${new URL(app.web).host}`,
            run: async () => {
              await Linking.openURL(app.web);
              return `Opened ${app.name} in your browser.`;
            },
          },
        };
      }
      return null; // unknown target — let the model help ("open the periodic table" etc.)
    }

    case 'schedule':
      router.navigate('/plan');
      return { reply: 'Here’s your plan.' };

    case 'reminder':
      return { reply: await addFromText(intent.text) };

    case 'pomodoro': {
      const reply = await startPomodoro(intent.config);
      router.navigate('/plan');
      return { reply };
    }

    case 'timer':
      return { reply: await startTimer(intent.minutes) };

    case 'ask':
      return null;
  }
}
