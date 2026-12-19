// Auto mode on Gemini (the student's own Google key, 18+ per Google's terms). Same job, same hooks and the same
// safety as the Claude loop in agent.ts, because it IS that class: only the model loop differs. Each Gemini call is
// turned into the same computer action Claude would send (shared/geminiActions.ts), then runs through
// Agent.computer(): the hands-off apps list, "never type a saved password", pause when the student moves the mouse (quick "act" chores only),
// and the "that looks final, should I?" gate before submitting, sending, buying or deleting.
//
// The loop: system prompt + task + a screenshot → Gemini calls functions → we run them in order → reply with every
// function's result plus a fresh screenshot → repeat until `finish` (or no calls, or the step limit).

import { POLICY } from '../shared/agentPolicy.ts';
import { desktopSystemPrompt } from '../shared/prompts.ts';
import { COMMITTING, needsStudent } from '../shared/safety.ts';
import { SCREEN_TOOL_NAMES, SCREEN_TOOLS, toComputerActions, toGeminiSchema, trimScreenshots, turnIntent, type FunctionDecl } from '../shared/geminiActions.ts';
import { KEEP_WORKING, textOnlyTurn } from '../shared/agentTurn.ts';
import { Agent, CUSTOM_TOOLS } from './agent.ts';
import { ClassmateError, GEMINI_SAFETY, geminiFetch } from './ai.ts';
import { captureScreen } from './screen.ts';
import { getSecret } from './secrets.ts';
import { getState } from './store.ts';

type Part = Record<string, any>;
type Content = { role: 'user' | 'model'; parts: Part[] };


const HOW_TO_SEE = `HOW YOU SEE AND ACT (Gemini): after every turn you get a fresh screenshot of the student's whole screen. Point with x and y on a 0-999 grid over that screenshot (0,0 top-left, 999,999 bottom-right); aim for the middle of what you click. Use the screen tools (click, type_text, press_keys, scroll, drag, wait) and Classmate's tools (fill_login, ask_student, open, search_web, read_page, click_on_page, copy_from_page, copy_selection, save_note, add_task, finish…). On a web page, read_page, click_on_page and copy_from_page work straight through the browser: try them before pointing at the screenshot. In any other app (Docs, Word, a PDF), copy_selection with select_all reads its text into your context. Call several tools in one turn when the order is obvious (click a field, then type). Every screen action has an "intent": name the button or field plainly ("click Turn in", "type answer 3"). Never hide a final step (submit, turn in, send, post, buy, delete, start a quiz) behind a vague intent: the app checks with the student first, and that is how they stay in charge.`;

export class GeminiAgent extends Agent {

  private declarations(): FunctionDecl[] {
    const custom = CUSTOM_TOOLS.filter((t): t is Extract<(typeof CUSTOM_TOOLS)[number], { name: string; input_schema: unknown }> => 'name' in t && 'input_schema' in t)
      .filter((t) => t.name !== 'add_calendar_event' || this.hooks.calendarConnected())
      .map((t) => ({ name: t.name, description: String(t.description ?? ''), parameters: toGeminiSchema(t.input_schema as Record<string, unknown>) }));
    return [...SCREEN_TOOLS, ...custom];
  }

  async start(): Promise<string> {
    if (!getSecret('gemini') || !getState().settings.gemini18) throw new ClassmateError('Auto mode on Gemini needs your Gemini key (18+ only, per Google’s terms). Add it in Settings → AI.');
    const policy = POLICY[this.run.mode];
    const system = `${desktopSystemPrompt(this.run.mode, this.ctx)}\n\n${HOW_TO_SEE}`;
    const keepPhotos = new Set<unknown>();
    const contents: Content[] = [{ role: 'user', parts: [{ text: this.run.task }, await this.screenshotPart()] }];
    let summary = '';
    let nudges = 0;
    let model: string | undefined; // the model this run is on (it moves only if that one hits its limit)

    for (let turn = 0; turn < policy.maxSteps && !this.stopped; turn++) {
      if (this.paused) await this.paused;
      if (this.stopped) break;
      // Only the newest two screenshots stay in the request: older ones are history the model already acted on, and
      // each one is the bulk of a turn's tokens (and of the per-minute limit that made Google say "busy").
      trimScreenshots(contents, 2, keepPhotos);
      let res: Response;
      try {
        ({ res, model } = await geminiFetch(
          'auto',
          'generateContent',
          {
            systemInstruction: { parts: [{ text: system }] },
            contents,
            tools: [{ functionDeclarations: this.declarations() }],
            // Always act through a tool (finish ends the run), so a chatty turn can't stall the job.
            toolConfig: { functionCallingConfig: { mode: 'ANY' } },
            // Medium picture resolution reads a screen's buttons and text fine at about half the tokens of high, and
            // medium thinking is enough to pick the next click; the deep work (writing) happens in what it types.
            generationConfig: {
              maxOutputTokens: Math.min(policy.maxTokens, 8192),
              mediaResolution: 'MEDIA_RESOLUTION_MEDIUM',
              thinkingConfig: { thinkingLevel: policy.effort === 'low' ? 'low' : 'medium' },
            },
            safetySettings: GEMINI_SAFETY,
          },
          this.abort.signal,
          model,
          // A busy Google is waited out (up to a few minutes), and the student sees why it paused.
          { onWait: (_ms, line) => this.hooks.step({ kind: 'say', text: line }) },
        ));
      } catch (e) {
        if (this.stopped) break;
        if ((e as Error)?.name === 'AbortError') throw new ClassmateError('Stopped.');
        throw e;
      }
      const json = (await res.json().catch(() => ({}))) as Record<string, any>;
      const cand = json.candidates?.[0];
      if (json.promptFeedback?.blockReason || /SAFETY|PROHIBITED|BLOCKLIST|SPII/.test(cand?.finishReason ?? '')) {
        this.hooks.step({ kind: 'error', text: 'Gemini declined this task.' });
        return 'Gemini declined this one. Try describing the task differently.';
      }
      const content: Content = { role: 'model', parts: (cand?.content?.parts ?? []) as Part[] };
      if (!content.parts.length) throw new ClassmateError('Gemini sent back nothing. Try again.');
      contents.push(content); // unchanged, thought signatures included, so Gemini keeps its train of thought
      const narration = content.parts.filter((p) => typeof p.text === 'string' && !p.thought).map((p) => p.text as string).join(' ').trim();
      if (narration) this.hooks.step({ kind: 'say', text: narration });
      const calls = content.parts.filter((p) => p.functionCall).map((p) => p.functionCall as { name: string; args?: Record<string, unknown> });
      if (!calls.length) {
        // Words and no action never end the job by themselves (shared/agentTurn.ts).
        const next = textOnlyTurn(narration, nudges);
        if (next.kind === 'end') {
          summary = narration;
          break;
        }
        if (next.kind === 'ask') {
          this.hooks.step({ kind: 'ask', text: next.question });
          const answer = await this.askStudent(next.question);
          if (this.stopped) break;
          contents.push({ role: 'user', parts: [{ text: `The student answered: ${answer}\n\n${KEEP_WORKING}` }, await this.screenshotPart()] });
        } else {
          nudges++;
          contents.push({ role: 'user', parts: [{ text: next.message }] });
        }
        continue;
      }
      nudges = 0;

      // Same hard stop as the Claude loop: a "final" step (submit, send, buy, delete, start a quiz) waits for a yes.
      const shot = this.shot;
      const planned = calls.map((c) => {
        if (!SCREEN_TOOL_NAMES.has(c.name)) return { call: c, actions: null as null | ReturnType<typeof toComputerActions>, error: '' };
        try {
          return { call: c, actions: toComputerActions(c.name, c.args ?? {}, shot?.width ?? 1000, shot?.height ?? 1000), error: '' };
        } catch (e) {
          return { call: c, actions: null, error: (e as Error).message };
        }
      });
      let blocked: string | null = null;
      const intent = turnIntent(narration, calls);
      if (needsStudent(intent) && planned.some((p) => p.actions?.some((a) => COMMITTING.has(a.name)))) {
        this.hooks.setStatus('waiting');
        const q = `Before I go on: “${intent.slice(0, 220)}”. That looks final (submitting, sending, buying, deleting or starting a quiz). Should I do it?`;
        this.hooks.step({ kind: 'ask', text: q });
        const ok = await this.hooks.confirm(q);
        this.hooks.setStatus('running');
        this.lastPointer = null;
        if (!ok) blocked = 'The student said no to that final step. Don’t do it. Leave it for them, note it with save_note, and continue with anything else or finish.';
      }

      const reply: Part[] = [];
      let finished = false;
      let screenFailed = false;
      for (const p of planned) {
        if (this.stopped) break;
        const { name } = p.call;
        let result: string;
        if (p.actions || p.error) {
          if (p.error) result = `Error: ${p.error}`;
          else if (screenFailed) result = 'Not done: an earlier screen action in this turn failed.';
          else if (blocked && p.actions!.some((a) => COMMITTING.has(a.name))) result = blocked;
          else {
            result = 'OK';
            for (const a of p.actions!) {
              try {
                await this.computer(a);
              } catch (e) {
                screenFailed = true;
                result = `Error: ${(e as Error).message}`;
                this.hooks.step({ kind: 'blocked', text: (e as Error).message });
                break;
              }
            }
          }
          reply.push({ functionResponse: { name, response: { result } } });
          continue;
        }
        const o = await this.customTool(name, p.call.args ?? {});
        reply.push({ functionResponse: { name, response: o.isError ? { error: o.text } : { result: o.text } } });
        if (o.image) {
          const photo = { inlineData: { mimeType: 'image/jpeg', data: o.image } };
          keepPhotos.add(photo);
          reply.push({ text: 'The photo of the student’s page:' }, photo);
        }
        if (o.finished) {
          summary = o.summary ?? '';
          finished = true;
        }
      }
      if (this.stopped || finished) break;
      reply.push({ text: 'The screen now:' }, await this.screenshotPart());
      const said = this.heard();
      contents.push({ role: 'user', parts: said ? [...reply, { text: said }] : reply });
    }
    if (this.fatal) throw this.fatal;
    return this.stopped ? 'Stopped.' : summary || 'Done.';
  }

  /** A fresh screenshot; also what the 0-999 grid maps onto for the next turn. */
  private async screenshotPart(): Promise<Part> {
    const shot = await captureScreen(POLICY[this.run.mode].screenshotLongEdge);
    this.shot = shot;
    return { inlineData: { mimeType: shot.mediaType, data: shot.base64 } };
  }
}
