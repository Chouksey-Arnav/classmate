// Asking before anything about the student goes to an AI company. PURE MODULE (tested).
//
// App Review Guideline 5.1.2(i): an app must say clearly where personal data goes, naming third-party AI, and get the
// person's permission first. The Mac App Store copy asks once per AI service (main/aiConsent.ts), the first time
// something would be sent to it. A no sends nothing. Every line here must stay literally true: if what goes to the
// model changes (main/context.ts buildContext, prompts.ts), change this copy in the same commit.
import type { Channel } from './distribution.ts';
import type { Provider } from './types.ts';

export type Consents = Partial<Record<Provider, number>>;

const WHO: Record<Provider, { name: string; how: string }> = {
  gemini: { name: 'Google Gemini', how: 'It goes straight from this computer to Google with the key you added, and Google’s terms apply.' },
  claude: { name: 'Anthropic Claude', how: 'It goes straight from this computer to Anthropic with the key you added, and Anthropic’s terms apply.' },
  classmate: { name: 'Classmate’s server', how: 'Classmate’s server passes it to Google Gemini for the answer and doesn’t keep it.' },
};

/** The App Store copy asks once per service; the direct download is unchanged. */
export const needsConsent = (channel: Channel, given: Consents | undefined, to: Provider) => channel === 'mas' && !given?.[to];

export function consentText(to: Provider): { message: string; detail: string } {
  const w = WHO[to];
  return {
    message: `Send your questions to ${w.name}?`,
    detail:
      `To answer you, Classmate sends ${w.name} what you ask, any photo or screenshot you share, and what helps it answer: ` +
      'your first name, the time, your next tasks, how you like your writing to sound, and the notes, memories, saved links, classes and calendar events that fit the question. ' +
      `${w.how}\n\nNothing is sent until you say yes. You can change the AI any time in Settings → AI.`,
  };
}

export const declinedText = (to: Provider) => `Nothing was sent. Classmate won’t send anything to ${WHO[to].name} until you allow it: ask again and choose Allow, or pick another AI in Settings → AI.`;
