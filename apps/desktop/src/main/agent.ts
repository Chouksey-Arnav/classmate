// Classmate's hands: an agent loop over Claude's computer toolset (computer_toolset_20260801) plus a few
// Classmate tools. Used by "act" (quick on-screen chores, low effort) and "auto" (long jobs while the student is away).
//
// Safety, enforced here and not just asked of the model:
//  - every pointer/keyboard action is checked against the frontmost app (shared/safety.ts HANDS_OFF);
//  - typed text can never contain a saved password or a key;
//  - logins are filled by the app, only on the exact site they were saved for (shared/vault.ts), and the model
//    never sees usernames or passwords;
//  - in a quick "act" chore, touching the mouse pauses it; Auto keeps going through mouse moves and ends only on the
//    student's word: Stop, Esc Esc, the stop shortcut, or "Hey Classmate, stop".

import type Anthropic from '@anthropic-ai/sdk';
import { clipboard, net } from 'electron';
import { readableText, readableUrl } from '../shared/readable.ts';
import { copiedLine, findControl, pageForModel, passageFor, riskyClick, type PageSnapshot } from '../shared/pageRead.ts';
import { POLICY } from '../shared/agentPolicy.ts';
import { KEEP_WORKING, textOnlyTurn } from '../shared/agentTurn.ts';
import { parseCombo } from '../shared/keys.ts';
import { desktopSystemPrompt, type DesktopContext } from '../shared/prompts.ts';
import { blockedHandsText, judge, landed, landingTarget, LandingWatch } from '../shared/landing.ts';
import { checkAction, COMMITTING, needsStudent } from '../shared/safety.ts';
import { credentialMatchesUrl, findCredential } from '../shared/vault.ts';
import type { Run, RunStep } from '../shared/types.ts';
import { claude, explainClaude } from './ai.ts';
import { getHands, type Point } from './hands/index.ts';
import { pageErrorText, readBrowserPage } from './hands/page.ts';
import { pressOrClick } from './pageClick.ts';
import { openTarget, openUrl } from './launcher.ts';
import { findQuickLink } from '../../../mobile/src/lib/apps.ts';
import { captureScreen, pointerToShot, shotToPointer, type Shot } from './screen.ts';
import { helpWithAccessibility } from './permissions.ts';
import { allVaultPasswords, getSecret, unlockVault } from './secrets.ts';
import { getState } from './store.ts';

type Block = Anthropic.Beta.BetaContentBlock;
type ToolUse = Extract<Block, { type: 'tool_use' }>;
type Result = Anthropic.Beta.BetaToolResultBlockParam;

export type AgentHooks = {
  step(s: Omit<RunStep, 'at'>): void;
  /** Ask the student something and wait for their answer (presence card, notification, or voice). */
  ask(question: string): Promise<string>;
  /** Ask the student to approve filling a login when the page can't be verified. */
  confirm(question: string): Promise<boolean>;
  saveNote(title: string, body: string): string;
  addTask(title: string, when?: string): string;
  setStatus(status: Run['status']): void;
  /** Open the camera, wait for a steady page, return a JPEG (base64), or null if the student closed it. */
  photo(reason: string): Promise<string | null>;
  saveLink(name: string, url: string): string;
  addEvent(title: string, start: string, minutes: number): Promise<string>;
  calendarConnected(): boolean;
  /** Show the student a sign-in card for this site (Classmate's own form; the model never sees what they type).
   *  Resolves with the saved login's label, or null if they'd rather sign in themselves. */
  requestLogin(site: string, reason: string): Promise<string | null>;
  /** Keep a lasting fact about the student (a teacher, a class, their school). Returns what to tell the model. */
  remember(fact: string): string;
  /** Save every link in something the student typed (their answer to ask_student). Returns a line for the model. */
  saveLinksFrom(text: string): string;
  /** If Classmate itself is the front app (the run was started from its window), give the screen back to the app
   *  underneath. Returns the front app after that. Without it, every action hit "Classmate doesn't touch Classmate". */
  yieldFocus(front: string | null): Promise<string | null>;
  /** Helper tools (shared/assist.ts). Each returns one line for the model. */
  listTasks(): string;
  completeTask(task: string): string;
  remindMe(what: string, when: string, repeat?: string): string;
  snooze(task: string, minutes: number): string;
  forget(fact: string): string;
  startFocus(minutes: number, rounds: number, label?: string): string;
  saveRoutine(name: string, steps: string[]): string;
};

export const CUSTOM_TOOLS: Anthropic.Beta.BetaToolUnion[] = [
  {
    name: 'fill_login',
    description:
      'Fill a saved login into the page that is open now. Click the username or email field first, then call this with the login’s label. The app types the username, Tab, and the password itself; you never see them. It only works on the site the login was saved for. After it returns, press Return or click the sign-in button.',
    input_schema: { type: 'object', properties: { label: { type: 'string', description: 'The saved login’s label, e.g. "School Google".' } }, required: ['label'], additionalProperties: false },
    strict: true,
  },
  {
    name: 'request_login',
    description:
      'The page needs a login and none of the saved logins fits. Classmate shows the student its own sign-in card for the site that is open now; they type their username and password there (you never see them) and it is saved for that exact site. Then call fill_login with the label this returns. Use it once per site; if they decline, ask them to sign in themselves.',
    input_schema: { type: 'object', properties: { reason: { type: 'string', description: 'One short line for the student, e.g. "To open your Canvas assignments."' } }, required: ['reason'], additionalProperties: false },
    strict: true,
  },
  {
    name: 'ask_student',
    description:
      'Stop and ask the student. Use before submitting, sending, posting, buying, deleting, or when you truly need a decision or information only they have (a 2-factor code, which option they want). Keep it to one short question.',
    input_schema: { type: 'object', properties: { question: { type: 'string' } }, required: ['question'], additionalProperties: false },
    strict: true,
  },
  {
    name: 'open',
    description: 'Open a saved quick link by name, an app ("Perplexity", "Google Docs"), or a URL. Faster than clicking through menus.',
    input_schema: { type: 'object', properties: { target: { type: 'string' } }, required: ['target'], additionalProperties: false },
    strict: true,
  },
  {
    name: 'search_web',
    description: 'Open a web search in the student’s browser (Google, or YouTube for videos). Faster than clicking into a search box. Take a screenshot afterwards to read the results.',
    input_schema: { type: 'object', properties: { query: { type: 'string' }, site: { type: 'string', enum: ['google', 'youtube'] } }, required: ['query'], additionalProperties: false },
  },
  {
    name: 'read_page',
    description:
      'Read a web page in one step instead of screenshots and scrolling. Leave url out to read the tab open in the browser right now, straight from the browser, including pages behind a login (Classroom, Canvas, a school portal): you get its text and a numbered list of its links, buttons and fields for click_on_page. Give a url to fetch a different public page without opening it.',
    input_schema: { type: 'object', properties: { url: { type: 'string', description: 'Optional. Leave out to read the browser tab that is open now (the usual case).' } }, required: [], additionalProperties: false },
  },
  {
    name: 'click_on_page',
    description:
      'Click a link or button on the web page open in the browser, by its number from read_page or by its words ("Unit 3 notes", "Next"). Faster and surer than clicking on the screen, and it never moves the student’s mouse. Returns the page after the click (its text and new numbers), so you rarely need a screenshot. A click that would submit, send, buy, delete or sign out asks the student first.',
    input_schema: { type: 'object', properties: { target: { type: 'string', description: 'The number from read_page (e.g. "7"), or the link or button’s words.' } }, required: ['target'], additionalProperties: false },
    strict: true,
  },
  {
    name: 'copy_from_page',
    description:
      'Copy text from the web page open in the browser onto the clipboard (and into this job’s notes): give a few words from the paragraph, a heading to copy its whole section, or "all". Then paste it where it goes with cmd+v (ctrl+v on Windows). Use it instead of dragging to select text.',
    input_schema: { type: 'object', properties: { what: { type: 'string', description: 'Words from the passage, a heading, or "all".' } }, required: ['what'], additionalProperties: false },
    strict: true,
  },
  {
    name: 'copy_selection',
    description:
      'Read text from any app into your own notes: whatever is selected on screen is copied and returned to you (works in Google Docs, Word, PDFs, any app, and on Windows). Select it first: click into the text and press cmd+a (ctrl+a on Windows) for everything, or drag / triple-click a paragraph. Set select_all to have the app press select-all for you first. The student’s clipboard is put back afterwards.',
    input_schema: { type: 'object', properties: { select_all: { type: 'boolean', description: 'Press select-all in the front app first.' } }, required: [], additionalProperties: false },
  },
  {
    name: 'take_photo',
    description: 'Look at something on the student’s desk (their paper, notebook, worksheet, handwriting) with the camera. Classmate shows the camera, asks them to hold the page up, and snaps when it is steady. Use only when the task needs what is on paper.',
    input_schema: { type: 'object', properties: { reason: { type: 'string', description: 'One short line shown to the student, e.g. "Hold up your lab sheet so I can copy the data table."' } }, required: ['reason'], additionalProperties: false },
    strict: true,
  },
  {
    name: 'save_link',
    description: 'Save a link to the student’s Classmate quick links so they can say "open <name>" later. Use for pages they will come back to (a course page, a source, a doc you made).',
    input_schema: { type: 'object', properties: { name: { type: 'string' }, url: { type: 'string' } }, required: ['name', 'url'], additionalProperties: false },
    strict: true,
  },
  {
    name: 'add_calendar_event',
    description: 'Put an event on the student’s Google Calendar (a study block, a due date, a test). start is local time, YYYY-MM-DDTHH:MM.',
    input_schema: { type: 'object', properties: { title: { type: 'string' }, start: { type: 'string' }, minutes: { type: 'integer' } }, required: ['title', 'start', 'minutes'], additionalProperties: false },
    strict: true,
  },
  {
    name: 'save_note',
    description: 'Save a note to the student’s Classmate Notes (study materials, an outline, sources, what you found). Markdown.',
    input_schema: { type: 'object', properties: { title: { type: 'string' }, body: { type: 'string' } }, required: ['title', 'body'], additionalProperties: false },
    strict: true,
  },
  {
    name: 'add_task',
    description: 'Add a task to the student’s task list, with an optional time in plain words ("fri 8am", "tonight").',
    input_schema: { type: 'object', properties: { title: { type: 'string' }, when: { type: 'string' } }, required: ['title'], additionalProperties: false },
  },
  {
    name: 'remember',
    description:
      'Keep one lasting fact about the student for next time: their school, grade, a class and its teacher ("AP Bio teacher: Ms. Rao"), the unit a class is on, a test date. One short line. Never a password, code or anything secret.',
    input_schema: { type: 'object', properties: { fact: { type: 'string' } }, required: ['fact'], additionalProperties: false },
    strict: true,
  },
  {
    name: 'list_tasks',
    description: 'Read the student’s open tasks and when each is due. Text, no screenshot needed.',
    input_schema: { type: 'object', properties: {}, required: [], additionalProperties: false },
  },
  {
    name: 'complete_task',
    description: 'Check off one of the student’s Classmate tasks, by its title. Only when the student asked, or the job you just did was that task. This never turns anything in anywhere.',
    input_schema: { type: 'object', properties: { task: { type: 'string' } }, required: ['task'], additionalProperties: false },
    strict: true,
  },
  {
    name: 'remind_me',
    description: 'Set a reminder at a time in plain words ("8pm", "fri 7am"), optionally repeating ("every day", "weekdays", "every Monday").',
    input_schema: { type: 'object', properties: { what: { type: 'string' }, when: { type: 'string' }, repeat: { type: 'string' } }, required: ['what', 'when'], additionalProperties: false },
  },
  {
    name: 'snooze_reminder',
    description: 'Push one of the student’s reminders later by some minutes, by its title.',
    input_schema: { type: 'object', properties: { task: { type: 'string' }, minutes: { type: 'integer' } }, required: ['task', 'minutes'], additionalProperties: false },
    strict: true,
  },
  {
    name: 'forget',
    description: 'Remove a fact from what Classmate remembers about the student, when they say it’s wrong or old ("forget my bio teacher").',
    input_schema: { type: 'object', properties: { fact: { type: 'string' } }, required: ['fact'], additionalProperties: false },
    strict: true,
  },
  {
    name: 'start_focus',
    description: 'Start a focus timer (Pomodoro) for the student: minutes of work, and rounds with 5-minute breaks between.',
    input_schema: { type: 'object', properties: { minutes: { type: 'integer' }, rounds: { type: 'integer' }, label: { type: 'string' } }, required: ['minutes'], additionalProperties: false },
  },
  {
    name: 'save_routine',
    description: 'Save a routine the student can start by saying its name, replayed instantly with no AI: steps are "open <saved link, site or app>" or "focus <minutes>". E.g. name "homework time", steps ["open Canvas", "open Google Docs", "focus 25"].',
    input_schema: { type: 'object', properties: { name: { type: 'string' }, steps: { type: 'array', items: { type: 'string' } } }, required: ['name', 'steps'], additionalProperties: false },
  },
  {
    name: 'finish',
    description: 'End the run. Give 1-2 sentences: what is done and what is left for the student.',
    input_schema: { type: 'object', properties: { summary: { type: 'string' } }, required: ['summary'], additionalProperties: false },
    strict: true,
  },
];

/** read_page: the URL given, or the browser's open tab, fetched without cookies and turned into plain text. */
async function readPage(url: string | null): Promise<string> {
  const target = url ?? (await getHands().browserTab().catch(() => null))?.url ?? '';
  const u = readableUrl(target);
  if (!u) return url ? 'Couldn’t read that address: only public http(s) pages. Read it from the screen instead.' : 'Couldn’t tell which page is open. Give read_page the URL, or read it from the screen.';
  try {
    const res = await net.fetch(u.toString(), { headers: { accept: 'text/html,application/xhtml+xml,text/plain;q=0.9', 'accept-language': 'en' }, signal: AbortSignal.timeout(12_000), credentials: 'omit' } as RequestInit);
    if (!res.ok) return `Couldn’t read the page (HTTP ${res.status}). Read it from the screen instead.`;
    const type = res.headers.get('content-type') ?? '';
    if (!/text\/html|xhtml|text\/plain/.test(type)) return `Couldn’t read the page: it’s ${type.split(';')[0] || 'not a web page'}. Open it and read it from the screen.`;
    const raw = (await res.text()).slice(0, 3_000_000);
    const r = /text\/plain/.test(type) ? { title: '', text: raw.slice(0, 12_000), truncated: raw.length > 12_000 } : readableText(raw);
    if (r.text.length < 200) return 'Couldn’t read much on that page (it may need a login or build itself with scripts). Read it from the screen instead.';
    return `Title: ${r.title || u.hostname}\nURL: ${u}\n\n${r.text}${r.truncated ? '\n\n(The page goes on; this is the first part. Scroll on screen or call read_page again later if you need the rest.)' : ''}`;
  } catch (e) {
    return `Couldn’t read the page (${(e as Error).name === 'TimeoutError' ? 'it took too long' : 'network error'}). Read it from the screen instead.`;
  }
}

const SKIPPED = 'Not executed: an earlier computer action in this turn failed.';
const text = (t: string): Result['content'] => [{ type: 'text', text: t }];
export type ToolOutcome = { text: string; isError?: boolean; image?: string; finished?: boolean; summary?: string };

export class Agent {
  protected abort = new AbortController();
  protected paused: Promise<void> | null = null;
  private resumeFn: (() => void) | null = null;
  protected lastPointer: Point | null = null;
  protected shot: Shot | null = null;
  /** Did the last pointer actions land? (shared/landing.ts) */
  private landing = new LandingWatch();
  /** Set when the run has to end for a reason the student must fix; start() throws it so the error card shows. */
  protected fatal: Error | null = null;
  /** The last page read straight from the browser (hands/page.ts), so click_on_page can press "7" without reading again. */
  protected page: { snap: PageSnapshot; at: number } | null = null;
  /** What this run read and wrote down (see Run.material). */
  readonly material: { title: string; text: string }[] = [];
  protected keep(title: string, text: string) {
    if (!text.trim()) return;
    const t = title.slice(0, 120);
    // The same page read twice (before and after a click) is one entry, the newest. "The same page" is its address
    // (the first line of a live read), not its title: two pages called "Assignment" are two pages.
    const key = (m: { title: string; text: string }) => {
      const first = m.text.split('\n', 1)[0].trim();
      return /^https?:\/\//i.test(first) ? first.replace(/#.*$/, '') : `title:${m.title}`;
    };
    const k = key({ title: t, text });
    const at = this.material.findIndex((m) => key(m) === k);
    if (at >= 0) this.material.splice(at, 1);
    this.material.push({ title: t, text: text.slice(0, 6000) });
    while (this.material.length > 8) this.material.shift();
  }

  constructor(
    protected run: Run,
    protected ctx: DesktopContext,
    protected hooks: AgentHooks,
    protected credentials: () => { id: string; label: string; origin: string; allowInAuto: boolean }[],
  ) {}

  /** What the student said while the run works, not yet seen by the model. */
  private told: string[] = [];
  /** The student said something while Auto works ("use the other tab", "skip #4"): the model reads it next turn. */
  tell(text: string) {
    const t = text.trim().slice(0, 500);
    if (!t) return;
    this.told.push(t);
    this.hooks.step({ kind: 'ask', text: `You said: ${t}` });
  }
  /** The student's words since the last turn, as a line for the model, or null. */
  protected heard(): string | null {
    if (!this.told.length) return null;
    const lines = this.told.splice(0).map((t) => `“${t}”`).join(' then ');
    return `While you worked, the student said: ${lines}. Take it into account from now on (it may change the plan). If it's a question, answer it in one short sentence of narration, then carry on.`;
  }

  stop() {
    this.abort.abort();
    this.resumeFn?.();
  }
  get stopped() {
    return this.abort.signal.aborted;
  }
  pause(reason: string) {
    if (this.paused) return;
    this.paused = new Promise((r) => (this.resumeFn = r));
    this.hooks.setStatus('paused');
    this.hooks.step({ kind: 'blocked', text: reason });
  }
  resume() {
    this.resumeFn?.();
    this.paused = null;
    this.resumeFn = null;
    this.lastPointer = null;
    this.hooks.setStatus('running');
  }

  async start(): Promise<string> {
    const mode = this.run.mode;
    const policy = POLICY[mode];
    const s = this.ctx;
    const messages: Anthropic.Beta.BetaMessageParam[] = [{ role: 'user', content: [{ type: 'text', text: this.run.task }] }];
    let summary = '';
    let nudges = 0;

    for (let turn = 0; turn < policy.maxSteps && !this.stopped; turn++) {
      if (this.paused) await this.paused;
      if (this.stopped) break;
      let msg: Anthropic.Beta.BetaMessage;
      try {
        const stream = claude().beta.messages.stream(
          {
            model: getState().settings.model,
            max_tokens: policy.maxTokens,
            system: [{ type: 'text', text: desktopSystemPrompt(mode, s), cache_control: { type: 'ephemeral' } }],
            tools: [{ type: 'computer_toolset_20260801' }, ...CUSTOM_TOOLS.filter((t) => !('name' in t) || t.name !== 'add_calendar_event' || this.hooks.calendarConnected())],
            messages,
            output_config: { effort: policy.effort },
            betas: ['server-side-fallback-2026-07-01', 'context-management-2025-06-27'],
            fallbacks: 'default',
            // Old screenshots are cleared server-side so long Auto runs stay under the image and context limits
            // without us editing history (which would invalidate the model's preserved thinking).
            context_management: {
              edits: [{ type: 'clear_tool_uses_20250919', trigger: { type: 'tool_uses', value: 24 }, keep: { type: 'tool_uses', value: 10 }, exclude_tools: ['ask_student', 'save_note', 'finish'] }],
            },
          },
          { signal: this.abort.signal },
        );
        msg = await stream.finalMessage();
      } catch (e) {
        if (this.stopped) break;
        throw explainClaude(e);
      }

      // Pass every block back unchanged (thinking, fallback, tool_use) so the conversation stays append-only.
      messages.push({ role: 'assistant', content: msg.content as Anthropic.Beta.BetaContentBlockParam[] });
      for (const b of msg.content) if (b.type === 'text' && b.text.trim()) this.hooks.step({ kind: 'say', text: b.text.trim() });

      if (msg.stop_reason === 'refusal') {
        this.hooks.step({ kind: 'error', text: 'Claude declined this task.' });
        return 'Claude declined this one. Try describing the task differently.';
      }
      const uses = msg.content.filter((b): b is ToolUse => b.type === 'tool_use');
      if (!uses.length) {
        // Words and no action: never the end of the job by itself (see shared/agentTurn.ts).
        const said = msg.content.filter((b) => b.type === 'text').map((b) => (b as { text: string }).text).join(' ').trim();
        const next = textOnlyTurn(said, nudges);
        if (next.kind === 'end') {
          summary = said;
          break;
        }
        if (next.kind === 'ask') {
          this.hooks.step({ kind: 'ask', text: next.question });
          const answer = await this.askStudent(next.question);
          if (this.stopped) break;
          messages.push({ role: 'user', content: [{ type: 'text', text: `The student answered: ${answer}\n\n${KEEP_WORKING}` }] });
        } else {
          nudges++;
          messages.push({ role: 'user', content: [{ type: 'text', text: next.message }] });
        }
        continue;
      }
      nudges = 0;

      const results: Result[] = [];
      let computerFailed = false;
      let finished = false;
      // Hard stop, in code, not just in the prompt: if the agent says it's about to submit, send, buy, delete or start
      // a quiz/test, and this turn would click or press a key, the student decides first. Anything but a clear yes
      // blocks this turn's on-screen actions and the agent is told why.
      const narration = msg.content.filter((b) => b.type === 'text').map((b) => (b as { text: string }).text).join(' ');
      let blockedByStudent: string | null = null;
      if (needsStudent(narration) && uses.some((u) => u.toolset_name === 'computer' && COMMITTING.has(u.name))) {
        this.hooks.setStatus('waiting');
        const q = `Before I go on: “${narration.trim().slice(0, 220)}”. That looks final (submitting, sending, buying, deleting or starting a quiz). Should I do it?`;
        this.hooks.step({ kind: 'ask', text: q });
        const ok = await this.hooks.confirm(q);
        this.hooks.setStatus('running');
        this.lastPointer = null;
        if (!ok) blockedByStudent = 'The student said no to that final step. Don\'t do it. Leave it for them, note it with save_note, and continue with anything else or finish.';
      }
      for (const u of uses) {
        if (this.stopped) break;
        if (u.toolset_name === 'computer') {
          if (computerFailed) {
            results.push({ type: 'tool_result', tool_use_id: u.id, toolset_name: 'computer', is_error: true, content: SKIPPED });
            continue;
          }
          if (blockedByStudent && COMMITTING.has(u.name)) {
            results.push({ type: 'tool_result', tool_use_id: u.id, toolset_name: 'computer', is_error: true, content: blockedByStudent });
            continue;
          }
          const r = await this.computer(u).catch((e: Error) => ({ error: e.message }));
          if ('error' in r) {
            computerFailed = true;
            this.hooks.step({ kind: 'blocked', text: r.error });
            results.push({ type: 'tool_result', tool_use_id: u.id, toolset_name: 'computer', is_error: true, content: `Error: ${r.error}` });
          } else results.push({ type: 'tool_result', tool_use_id: u.id, toolset_name: 'computer', content: r.content });
          continue;
        }
        const o = await this.customTool(u.name, (u.input ?? {}) as Record<string, unknown>);
        if (o.image) {
          results.push({ type: 'tool_result', tool_use_id: u.id, content: [{ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: o.image } }, { type: 'text', text: o.text }] });
          continue;
        }
        if (o.finished) {
          summary = o.summary ?? '';
          finished = true;
        }
        results.push({ type: 'tool_result', tool_use_id: u.id, content: text(o.text), ...(o.isError ? { is_error: true } : {}) });
      }
      if (this.stopped) break;
      const said = finished ? null : this.heard();
      messages.push({ role: 'user', content: said ? [...results, { type: 'text', text: said }] : results });
      if (finished) break;
    }
    if (this.fatal) throw this.fatal;
    return this.stopped ? 'Stopped.' : summary || 'Done.';
  }

  /** Ask the student and wait. Links in their answer are saved (school ones marked) so they're never asked twice. */
  protected async askStudent(question: string): Promise<string> {
    this.hooks.setStatus('waiting');
    const answer = await this.hooks.ask(question);
    this.hooks.setStatus('running');
    this.lastPointer = null;
    const saved = this.hooks.saveLinksFrom(answer);
    return saved ? `${answer}\n\n(${saved})` : answer;
  }

  /** Classmate's own tools (logins, questions, notes, tasks…), shared by the Claude and Gemini loops. */
  protected async customTool(name: string, raw: Record<string, unknown>): Promise<ToolOutcome> {
    const input = raw as Record<string, string>;
    let out: string;
    let isError = false;
    try {
      switch (name) {
        case 'fill_login':
          out = await this.fillLogin(String(input.label ?? ''));
          break;
        case 'request_login': {
          const tab = await getHands().browserTab().catch(() => null);
          let host = '';
          try {
            host = tab?.url ? new URL(tab.url).hostname : '';
          } catch {}
          if (!host) {
            out = 'Classmate can’t read which site is open, so it can’t save a login for it. Ask the student to sign in themselves.';
            break;
          }
          this.hooks.setStatus('waiting');
          this.hooks.step({ kind: 'ask', text: `Asked you to sign in to ${host}` });
          const label = await this.hooks.requestLogin(host, String(input.reason ?? ''));
          this.hooks.setStatus('running');
          this.lastPointer = null;
          out = label ? `Saved as “${label}”. Click the username or email field, then call fill_login with that label.` : 'The student would rather sign in themselves. Call ask_student to let them know you’re waiting, or carry on with what you can do.';
          break;
        }
        case 'ask_student': {
          this.hooks.setStatus('waiting');
          this.hooks.step({ kind: 'ask', text: input.question });
          out = await this.askStudent(String(input.question ?? ''));
          break;
        }
        case 'remember':
          out = this.hooks.remember(String(input.fact ?? ''));
          if (!out.startsWith('Not')) this.hooks.step({ kind: 'action', text: `Remembered: ${String(input.fact ?? '').slice(0, 120)}` });
          break;
        case 'open': {
          const target = String(input.target ?? '');
          out = await openTarget(target);
          this.hooks.step({ kind: 'action', text: out });
          this.shot = null;
          this.page = null;
          // A web page: read it as soon as it has loaded, straight from the browser, so the next step needs no
          // screenshot. An app (or a browser Classmate can't read): look at the screen as before.
          const web = /^https?:\/\//i.test(target.trim()) ? target.trim() : findQuickLink(target, getState().links)?.url;
          const host = web ? hostOf(web) : '';
          const landed = host ? await this.settleRead({ host }) : null;
          if (landed) out += `\n\n${pageForModel(landed, { textCap: 6000 })}`;
          else {
            await sleep(host ? 0 : 900);
            out += ' Take a screenshot to see it before you act (or read_page if it’s a web page).';
          }
          break;
        }
        case 'search_web': {
          const q = encodeURIComponent(String(input.query ?? '').slice(0, 300));
          const yt = input.site === 'youtube';
          await openUrl(yt ? `https://www.youtube.com/results?search_query=${q}` : `https://www.google.com/search?q=${q}`);
          this.hooks.step({ kind: 'action', text: `Searched ${yt ? 'YouTube' : 'Google'} for “${input.query}”` });
          this.shot = null;
          this.page = null;
          const results = await this.settleRead({ host: yt ? 'youtube.com' : 'google.' });
          out = results ? `Opened the search. The results page:\n\n${pageForModel(results, { textCap: 5000 })}` : 'Opened the search in the browser. Take a screenshot (or read_page) to read the results.';
          break;
        }
        case 'read_page': {
          const url = typeof input.url === 'string' && input.url.trim() ? input.url.trim() : null;
          // No address, or the address of the tab that's open: read the tab itself (works behind a login, and gives
          // numbers for click_on_page). Otherwise fetch the public page as before.
          if (!url || (this.page && sameUrl(this.page.snap.url, url))) {
            const r = await this.livePage();
            if ('page' in r) {
              out = pageForModel(r.page);
              this.hooks.step({ kind: 'action', text: `Read ${r.page.title || hostOf(r.page.url) || 'the page'}` });
              break;
            }
            if (r.error === 'no-accessibility' || r.error === 'no-browser') {
              out = pageErrorText[r.error];
              break;
            }
          }
          out = await readPage(url);
          if (out.startsWith('Title: ')) this.keep(out.split('\n')[0].slice(7), out);
          this.hooks.step({ kind: 'action', text: out.startsWith('Couldn’t') ? out : `Read ${out.split('\n')[0].replace(/^Title: /, '')}` });
          break;
        }
        case 'click_on_page':
          out = await this.clickOnPage(String(input.target ?? ''));
          break;
        case 'copy_from_page':
          out = await this.copyFromPage(String(input.what ?? ''));
          break;
        case 'copy_selection':
          out = await this.copySelection(raw.select_all === true);
          break;
        case 'take_photo': {
          this.hooks.step({ kind: 'ask', text: `Camera: ${input.reason}` });
          this.hooks.setStatus('waiting');
          const img = await this.hooks.photo(String(input.reason ?? 'Hold your paper up to the camera.'));
          this.hooks.setStatus('running');
          this.lastPointer = null;
          if (!img) {
            out = 'The student closed the camera without a photo. Carry on without it or ask_student.';
            break;
          }
          this.hooks.step({ kind: 'action', text: 'Took a photo of the page' });
          return { text: 'Photo of the student’s page.', image: img };
        }
        case 'save_link':
          out = this.hooks.saveLink(String(input.name ?? '').slice(0, 60), String(input.url ?? ''));
          this.hooks.step({ kind: 'action', text: `Saved link “${input.name}”` });
          break;
        case 'add_calendar_event':
          out = await this.hooks.addEvent(String(input.title ?? ''), String(input.start ?? ''), Number(input.minutes ?? 60));
          this.hooks.step({ kind: 'action', text: out });
          break;
        case 'save_note':
          this.hooks.saveNote(String(input.title ?? 'Note'), String(input.body ?? ''));
          this.keep(`Classmate's own note: ${input.title ?? 'Note'}`, String(input.body ?? ''));
          out = 'Saved to Notes.';
          this.hooks.step({ kind: 'action', text: `Saved a note: ${input.title}` });
          break;
        case 'add_task':
          out = this.hooks.addTask(String(input.title ?? ''), input.when);
          this.hooks.step({ kind: 'action', text: out });
          break;
        case 'list_tasks':
          out = this.hooks.listTasks();
          break;
        case 'complete_task':
          out = this.hooks.completeTask(String(input.task ?? ''));
          if (out.startsWith('Checked off')) this.hooks.step({ kind: 'action', text: out });
          break;
        case 'remind_me':
          out = this.hooks.remindMe(String(input.what ?? ''), String(input.when ?? ''), input.repeat);
          this.hooks.step({ kind: 'action', text: out });
          break;
        case 'snooze_reminder':
          out = this.hooks.snooze(String(input.task ?? ''), Number(raw.minutes ?? 10));
          this.hooks.step({ kind: 'action', text: out });
          break;
        case 'forget':
          out = this.hooks.forget(String(input.fact ?? ''));
          this.hooks.step({ kind: 'action', text: out });
          break;
        case 'start_focus':
          out = this.hooks.startFocus(Number(raw.minutes ?? 25), Number(raw.rounds ?? 1), typeof input.label === 'string' ? input.label : undefined);
          this.hooks.step({ kind: 'action', text: out });
          break;
        case 'save_routine':
          out = this.hooks.saveRoutine(String(input.name ?? ''), Array.isArray(raw.steps) ? (raw.steps as unknown[]).map(String) : []);
          this.hooks.step({ kind: 'action', text: out });
          break;
        case 'finish':
          return { text: 'OK', finished: true, summary: String(input.summary ?? '') };
        default:
          out = `Unknown tool ${name}`;
          isError = true;
      }
    } catch (e) {
      out = (e as Error).message;
      isError = true;
    }
    return { text: out, ...(isError ? { isError: true } : {}) };
  }

  /** Read the open tab from the browser (hands/page.ts) and remember it for click_on_page and the run's notes. */
  protected async livePage(): Promise<{ page: PageSnapshot } | { error: keyof typeof pageErrorText }> {
    const r = await readBrowserPage();
    if ('page' in r) {
      this.page = { snap: r.page, at: Date.now() };
      console.log(`[page] read ${r.page.controls.length} controls, ${r.page.text.length} paragraphs in ${r.page.ms} ms`);
      if (r.page.text.length) this.keep(r.page.title || hostOf(r.page.url) || 'A page', `${r.page.url}\n\n${r.page.text.join('\n')}`);
    }
    return r;
  }

  /** After opening or clicking: read again once the page has had a moment, until it's the page we expect (a new
   *  address, or the site asked for) or about 3 seconds have passed. Null if it can't be read from the browser. */
  protected async settleRead(want: { from?: string; host?: string } = {}): Promise<PageSnapshot | null> {
    let last: PageSnapshot | null = null;
    for (let i = 0; i < 4 && !this.stopped; i++) {
      await sleep(i === 0 ? 450 : 650);
      const r = await this.livePage();
      if ('error' in r) return last;
      last = r.page;
      const moved = want.from === undefined || !sameUrl(r.page.url, want.from);
      const there = !want.host || hostOf(r.page.url).includes(want.host);
      if (moved && there && r.page.text.length) return last;
      if (want.from === undefined && !want.host) return last;
    }
    return last;
  }

  /** click_on_page: find it on the page (by number or words), ask first if it's final, press it without the pointer,
   *  then read the page that opens. */
  private async clickOnPage(target: string): Promise<string> {
    await this.pauseIfStudentMoved();
    const fail = (why: string) => {
      // Said on the run's own list, not only to the model, so a click that didn't happen is never silent.
      this.hooks.step({ kind: 'blocked', text: `Couldn’t click “${target.slice(0, 60)}” on the page: ${why.split('. ')[0].replace(/\.$/, '')}` });
      return why;
    };
    let snap = this.page && Date.now() - this.page.at < 30_000 ? this.page.snap : null;
    if (!snap) {
      const r = await this.livePage();
      if ('error' in r) return fail(pageErrorText[r.error]);
      snap = r.page;
    }
    let found = findControl(snap, target);
    if ('error' in found && Date.now() - (this.page?.at ?? 0) > 1500) {
      // An older read: the page may have moved on. Read it fresh and look once more.
      const r = await this.livePage();
      if ('page' in r) ((snap = r.page), (found = findControl(snap, target)));
    }
    if ('error' in found) return fail(found.error);
    let c = found.control;
    const name = () => c.label || c.url || `[${c.n}]`;
    // A final-looking click, or one with no words at all (an icon-only button could be Submit or Delete): the student's.
    const unnamed = !c.label.trim();
    if (unnamed || riskyClick(c.label)) {
      this.hooks.setStatus('waiting');
      const q = unnamed
        ? `Click a ${c.role} with no name on ${hostOf(snap.url) || 'this page'}${c.url ? ` (it goes to ${c.url.slice(0, 120)})` : ''}? It’s only an icon, so I can’t tell what it does.`
        : `Click “${name().slice(0, 120)}” on ${hostOf(snap.url) || 'this page'}? That looks final (submitting, sending, buying, deleting or signing out).`;
      this.hooks.step({ kind: 'ask', text: q });
      const ok = await this.hooks.confirm(q);
      this.hooks.setStatus('running');
      if (!ok) return 'The student said no to that click. Don’t do it. Leave it for them, note it with save_note, and carry on with anything else or finish.';
    }
    const t0 = Date.now();
    let r = await pressOrClick(c.n, c.label, snap.app);
    if (!r.ok && r.error === 'moved') {
      // The page changed since the read: read it again and press the same thing by its words.
      const fresh = await this.livePage();
      if ('error' in fresh) return fail(pageErrorText[fresh.error]);
      snap = fresh.page;
      const again = findControl(snap, c.label || target);
      if ('error' in again) return fail(again.error);
      c = again.control;
      if (!c.label.trim() || riskyClick(c.label)) return `The page changed and “${name()}” now looks final. Call click_on_page again so the student can say yes first.`;
      r = await pressOrClick(c.n, c.label, snap.app);
    }
    let note = '';
    if (!r.ok && r.error === 'pointer-dropped') {
      // The press fell back to a real click and the pointer never moved: macOS is dropping Classmate's input.
      return this.handsBlocked();
    } else if (!r.ok && (r.error === 'press-failed' || r.error === 'not-on-screen') && c.url) {
      // The page wouldn't take the press: open the link's address instead (lands in a new tab).
      await openUrl(c.url);
      note = ' (the page didn’t take the click, so I opened its address in a new tab)';
    } else if (!r.ok) {
      return fail(r.error === 'press-failed' || r.error === 'not-on-screen' ? `“${name()}” didn’t take the click. Click it on the screen instead.` : pageErrorText[r.error === 'moved' || r.error === 'pointer-dropped' ? 'failed' : r.error]);
    }
    this.hooks.step({ kind: 'action', text: `Clicked “${name().slice(0, 80)}”` });
    this.shot = null;
    // A link to another address: wait for that page. A button: one fresh read is enough.
    const goes = c.url && !sameUrl(c.url, snap.url);
    const after = await this.settleRead(goes ? { from: snap.url } : {});
    console.log(`[page] click "${name().slice(0, 40)}" → read in ${Date.now() - t0} ms`);
    if (!after) return `Clicked “${name()}”${note}. Take a screenshot to see what opened.`;
    return `Clicked “${name()}”${note}.\n\n${pageForModel(after, { textCap: 6000 })}`;
  }

  /**
   * copy_selection: press copy in the front app and read what it put on the clipboard, so the model can work from the
   * real text (Docs, PDFs, Word, Windows) instead of reading it off screenshots. The same hands-off and safety check
   * as any key press; the student's clipboard is restored afterwards, every format (text, rich text, image, file).
   */
  private async copySelection(selectAll: boolean): Promise<string> {
    const hands = getHands();
    const front = await this.hooks.yieldFocus(await hands.frontApp().catch(() => null));
    const mod = process.platform === 'darwin' ? 'cmd' : 'ctrl';
    const check = checkAction({ kind: 'key', text: `${mod}+c`, frontApp: front, knownSecrets: [] });
    if (!check.ok) return check.reason;
    // The "never hand a saved password to the model" check needs the passwords readable. Ad-hoc Mac builds keep them
    // locked in the Keychain until asked, and a denied Keychain prompt leaves some locked: then refuse, never guess.
    const ids = this.credentials().map((c) => c.id);
    if (ids.length) await unlockVault();
    const secrets = allVaultPasswords(ids);
    if (secrets.length < ids.length) return 'I can’t read your saved passwords right now (the Keychain said no), so I can’t check the selection for them and won’t copy it. Allow Classmate in the Keychain prompt, or select the text and use read_page on a web page.';
    // Every format the student had (text, rich text, an image, a copied file), put back exactly afterwards.
    const saved = await clipboard.read().catch(() => null);
    const savedText = saved ? '' : await clipboard.readText().catch(() => '');
    const marker = `\u2063classmate-${Date.now()}`; // invisible; tells "nothing was copied" apart from "same text again"
    await clipboard.writeText(marker);
    try {
      if (selectAll) {
        await hands.key(parseCombo(`${mod}+a`));
        await sleep(120);
      }
      await hands.key(parseCombo(`${mod}+c`));
      let got = '';
      for (let i = 0; i < 10; i++) {
        await sleep(100);
        got = await clipboard.readText();
        if (got !== marker) break;
      }
      if (got === marker || !got.trim()) return 'Nothing was copied: nothing is selected there (or that app won’t copy). Select the text first, or use read_page on a web page.';
      if (secrets.some((p) => p && got.includes(p))) return 'That selection holds a saved password, so I won’t read it.';
      const where = front || 'the screen';
      this.keep(`Copied from ${where}`, got);
      this.hooks.step({ kind: 'action', text: `Copied ${got.length.toLocaleString()} characters from ${where}` });
      const cap = 12000;
      return `Copied from ${where} (${got.length} characters${got.length > cap ? `, first ${cap} shown` : ''}):\n\n${got.slice(0, cap)}`;
    } finally {
      if (saved) await clipboard.write(saved).catch(() => clipboard.writeText(''));
      else await clipboard.writeText(savedText);
    }
  }

  /** copy_from_page: the passage onto the clipboard, into this run's notes, and back to the model. */
  private async copyFromPage(what: string): Promise<string> {
    const r = await this.livePage();
    if ('error' in r) return pageErrorText[r.error];
    const passage = passageFor(r.page.text, what);
    if (!passage) return `Couldn’t find “${what.slice(0, 80)}” in the page’s text. Call read_page to see what’s there.`;
    await clipboard.writeText(passage);
    this.keep(`Copied from ${r.page.title || hostOf(r.page.url) || 'a page'}`, passage);
    const line = copiedLine(passage);
    this.hooks.step({ kind: 'action', text: line });
    return `${line} It’s on the clipboard now: paste it with cmd+v (ctrl+v on Windows) where it goes.\n\nThe text:\n${passage.slice(0, 5000)}`;
  }

  /**
   * A quick "act" chore pauses when the student grabs the mouse (they're right there). Auto keeps going: the student
   * asked for it to carry on through mouse moves, so only Stop, Esc Esc, the stop shortcut or "Hey Classmate, stop"
   * end it. Page clicks (click_on_page) never move the pointer, so before the first one the pointer's place is noted
   * and any move after that counts too.
   */
  protected async pauseIfStudentMoved(): Promise<void> {
    if (this.paused) await this.paused;
    if (this.run.mode !== 'act') return;
    const now = await getHands().cursor().catch(() => null);
    if (!now) return;
    if (!this.lastPointer) {
      this.lastPointer = now;
      return;
    }
    if (Math.hypot(now.x - this.lastPointer.x, now.y - this.lastPointer.y) > 24) {
      this.pause('You moved the mouse, so I paused. Say “keep going” or press Resume.');
      await this.paused;
      if (this.stopped) throw new Error('Stopped by the student.');
      this.lastPointer = await getHands().cursor().catch(() => null);
    }
  }

  /** One computer-toolset action. Returns the tool_result content. */
  protected async computer(u: { name: string; input?: unknown }): Promise<{ content: Result['content'] }> {
    if (this.paused) await this.paused;
    const hands = getHands();
    const input = (u.input ?? {}) as Record<string, unknown>;
    const name = u.name;

    if (name === 'screenshot' || name === 'zoom') {
      const shot = await captureScreen(POLICY[this.run.mode].screenshotLongEdge);
      if (name === 'screenshot') {
        this.shot = shot;
        return { content: [{ type: 'image', source: { type: 'base64', media_type: shot.mediaType, data: shot.base64 } }] };
      }
      return { content: [{ type: 'image', source: { type: 'base64', media_type: shot.mediaType, data: await this.crop(input.region as number[]) } }] };
    }
    if (!this.shot) this.shot = await captureScreen(POLICY[this.run.mode].screenshotLongEdge);
    const at = (c: unknown) => (Array.isArray(c) ? shotToPointer([Number(c[0]), Number(c[1])], this.shot!) : undefined);

    await this.pauseIfStudentMoved();

    const front = await this.hooks.yieldFocus(await hands.frontApp().catch(() => null));
    if (this.credentials().length) await unlockVault(); // saved passwords are checked against what's typed
    const typed = name === 'type' || name === 'key' || name === 'hold_key' ? String(input.text ?? '') : undefined;
    const check = checkAction({ kind: name, text: typed, frontApp: front, knownSecrets: allVaultPasswords(this.credentials().map((c) => c.id)) });
    if (!check.ok) throw new Error(check.reason);

    const mods = typeof input.text === 'string' && name.endsWith('click') ? parseCombo(`${input.text}+x`).mods : [];
    const label = describe(name, input);
    const act = async (): Promise<{ content: Result['content'] } | null> => {
      switch (name) {
        case 'left_click':
        case 'right_click':
        case 'middle_click':
        case 'double_click':
        case 'triple_click': {
          const button = name === 'right_click' ? 'right' : name === 'middle_click' ? 'middle' : 'left';
          const count = name === 'double_click' ? 2 : name === 'triple_click' ? 3 : 1;
          await hands.click(button, count, at(input.coordinate), mods);
          break;
        }
        case 'left_click_drag':
          await hands.drag(at(input.start_coordinate)!, at(input.coordinate)!);
          break;
        case 'mouse_move':
          await hands.move(at(input.coordinate)!);
          break;
        case 'left_mouse_down':
          await hands.mouseDown();
          break;
        case 'left_mouse_up':
          await hands.mouseUp();
          break;
        case 'cursor_position': {
          const p = pointerToShot(await hands.cursor(), this.shot!);
          return { content: text(`X=${p[0]}, Y=${p[1]}`) };
        }
        case 'scroll':
          await hands.scroll(input.scroll_direction as 'up', Number(input.scroll_amount ?? 3), at(input.coordinate));
          break;
        case 'type':
          await hands.type(String(input.text ?? ''));
          break;
        case 'key':
          await hands.key(parseCombo(String(input.text ?? '')), Number(input.repeat ?? 1));
          break;
        case 'hold_key':
          await hands.holdKey(parseCombo(String(input.text ?? '')), Number(input.duration ?? 1));
          break;
        case 'wait':
          await new Promise((r) => setTimeout(r, Math.min(300, Number(input.duration ?? 1)) * 1000));
          break;
        default:
          throw new Error(`Classmate can’t do “${name}” yet.`);
      }
      return null;
    };
    // Did the pointer get there? If the OS is dropping Classmate's input, every click "works" and nothing happens. A
    // pointer that never left its spot, twice in a row, stops the run with what to fix (shared/landing.ts).
    const target = landingTarget(name, { coordinate: at(input.coordinate), end: at(input.coordinate) });
    const before = target ? await hands.cursor().catch(() => null) : null;
    const early = await act();
    if (early) return early;
    if (target) {
      let after = await hands.cursor().catch(() => null);
      if (!landed(target, after)) {
        await sleep(150); // the event may still be on its way
        after = await hands.cursor().catch(() => null);
      }
      if (this.landing.record(judge(target, before, after)) === 'blocked') this.handsBlocked();
    }
    this.hooks.step({ kind: 'action', text: label });
    this.lastPointer = await hands.cursor().catch(() => null);
    return { content: text('OK') };
  }

  /** The OS is dropping Classmate's clicks: say why, open the fix (macOS), end the run. Never returns. */
  private handsBlocked(): never {
    const why = blockedHandsText(process.platform);
    this.hooks.step({ kind: 'error', text: why });
    if (process.platform === 'darwin') void helpWithAccessibility();
    this.fatal = new Error(why);
    this.stop();
    throw this.fatal;
  }

  private async crop(region: number[]): Promise<string> {
    const { nativeImage } = await import('electron');
    const shot = await captureScreen(2576);
    const img = nativeImage.createFromBuffer(Buffer.from(shot.base64, 'base64'));
    // Region is in the coordinate space of the last full screenshot the model saw.
    const k = shot.scale / (this.shot?.scale ?? shot.scale);
    const [x0, y0, x1, y1] = region.map((v) => Math.max(0, Math.round(v * k)));
    const crop = img.crop({ x: x0, y: y0, width: Math.max(8, x1 - x0), height: Math.max(8, y1 - y0) });
    return crop.toJPEG(88).toString('base64');
  }

  private async fillLogin(label: string): Promise<string> {
    const cred = findCredential(label, this.credentials());
    if (!cred) return `No saved login called “${label}”. Ask the student to add it in Classmate → Logins, or ask them to sign in.`;
    const tab = await getHands().browserTab().catch(() => null);
    // Like a password manager: no override on a mismatch. A "fill anyway?" button is what phishing pages
    // (or a prompt injection steering the agent) need, and a rushed student will press it.
    if (!tab?.url) {
      return `Classmate can’t read this browser’s address, so it won’t type the “${cred.label}” password. Ask the student to sign in themselves, or to turn on “Read the page address” in Classmate → Settings → Permissions so you can next time.`;
    }
    if (!credentialMatchesUrl(cred.origin, tab.url)) {
      let host = tab.url;
      try {
        host = new URL(tab.url).hostname;
      } catch {}
      this.hooks.step({ kind: 'blocked', text: `Refused to fill “${cred.label}”: this page is ${host}, not ${cred.origin}` });
      return `Refused: the open page is ${host}, but “${cred.label}” is saved for ${cred.origin} (https only). Do not retry or sign in another way. If the school signs in through a different site, the student can save a login for that site in Classmate → Logins. Ask the student to sign in themselves.`;
    }
    if (this.run.mode === 'auto' && !cred.allowInAuto) {
      const ok = await this.hooks.confirm(`Sign in to ${cred.origin} with “${cred.label}”?`);
      if (!ok) return 'The student said no.';
    }
    await unlockVault();
    const user = getSecret(`vault:${cred.id}:username`) ?? '';
    const pass = getSecret(`vault:${cred.id}:password`) ?? '';
    const hands = getHands();
    if (user) {
      await hands.key(parseCombo(process.platform === 'darwin' ? 'cmd+a' : 'ctrl+a')); // Ctrl+A on a Mac only moves to line start
      await hands.type(user);
      await hands.key(parseCombo('Tab'));
    }
    await hands.type(pass);
    this.hooks.step({ kind: 'action', text: `Filled your “${cred.label}” login on ${cred.origin}` });
    this.lastPointer = await hands.cursor().catch(() => null);
    return 'Filled. Now press Return or click the sign-in button.';
  }
}

function describe(name: string, input: Record<string, unknown>): string {
  switch (name) {
    case 'type': {
      const t = String(input.text ?? '');
      return `Typed “${t.length > 60 ? `${t.slice(0, 57)}…` : t}”`;
    }
    case 'key':
      return `Pressed ${input.text}`;
    case 'scroll':
      return `Scrolled ${input.scroll_direction}`;
    case 'left_click':
      return 'Clicked';
    case 'double_click':
      return 'Double-clicked';
    case 'right_click':
      return 'Right-clicked';
    case 'left_click_drag':
      return 'Dragged';
    case 'mouse_move':
      return 'Moved the pointer';
    default:
      return name.replace(/_/g, ' ');
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}
const sameUrl = (a: string, b: string) => a.replace(/#.*$/, '').replace(/\/$/, '') === b.replace(/#.*$/, '').replace(/\/$/, '');
