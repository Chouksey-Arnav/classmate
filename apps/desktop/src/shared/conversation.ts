// Keep talking: after Classmate answers a spoken question, the pill stays open and the mic comes back on by itself for
// the next one, with no "Hey Classmate" needed, until the student presses X, presses Esc twice, or says goodbye.
// PURE MODULE (unit-tested in __tests__/conversation.test.ts); the pill (Presence.tsx) does the listening.
//
// Same shape as the Jarvis app's live conversation (wake word starts it, the mic reopens after every reply). One
// difference the student asked for: silence doesn't end it. After a long quiet stretch the mic stops reopening by
// itself (the wake word still works), but the pill stays open until they close it.

/** How many quiet listens in a row (each ends after ~6.5 s of silence, shared/vad.ts noSpeechMs) before the mic stops
 *  reopening by itself: about a minute and a half of nobody talking. */
export const QUIET_LISTENS = 12;
/** A beat after the answer finishes speaking before the mic opens, so it never hears the end of Classmate's own voice. */
export const RELISTEN_DELAY_MS = 600;

const clean = (t: string) => t.toLowerCase().replace(/[’']/g, "'").replace(/[^\p{L}\p{N}' ]+/gu, ' ').replace(/\s+/g, ' ').trim();

// The whole of what they said is a goodbye: "bye", "ok thanks bye", "that's all for now", "stop listening", "we're done".
// Not "bye" inside a question ("how do I say bye in French").
const END =
  /^(?:(?:hey classmate|ok|okay|alright|all right|right|thanks|thank you|cool|great|perfect|awesome|nice|yeah|yes|no|nope|got it)\s+)*(?:bye|goodbye|good bye|bye bye|see you|see ya|see you later|talk later|talk to you later|later|that's all|that's it|that's all for now|that's it for now|that's everything|i'm done|i am done|we're done|done for now|i'm good|i'm good thanks|no more questions|stop listening|you can stop listening|go away|close|exit|good night|goodnight)(?:\s+(?:for now|then|now|thanks|thank you|bye|classmate))*$/;
export const saysGoodbye = (text: string) => END.test(clean(text));

export type ConvoView = {
  /** A conversation is going (a spoken question started it, nothing has ended it). */
  on: boolean;
  /** Quiet listens in a row since the student last said something. */
  quiet: number;
  speaking: boolean;
  /** An answer is still streaming. */
  busy: boolean;
  capturing: boolean;
  transcribing: boolean;
  /** The ears' state (renderer/lib/wake.ts): only 'armed' or 'ready' can start a listen. */
  wake: string;
  /** Something else owns the next words: a card that listens for its own yes/no, the camera, the typing box. */
  blocked: boolean;
};

/** Should the mic open now for the next question? */
export function shouldRelisten(v: ConvoView): boolean {
  return v.on && v.quiet < QUIET_LISTENS && !v.speaking && !v.busy && !v.capturing && !v.transcribing && !v.blocked && (v.wake === 'armed' || v.wake === 'ready');
}

/** The conversation has gone quiet long enough that the mic rests (pill still open, wake word still on). */
export const convoResting = (on: boolean, quiet: number) => on && quiet >= QUIET_LISTENS;
