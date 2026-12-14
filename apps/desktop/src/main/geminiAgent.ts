// Auto mode on Gemini (the student's own Google key, 18+ per Google's terms). Same job, same hooks and the same
// safety as the Claude loop in agent.ts, because it IS that class: only the model loop differs. Each Gemini call is
// turned into the same computer action Claude would send (shared/geminiActions.ts), then runs through
// Agent.computer(): the hands-off apps list, "never type a saved password", pause when the student moves the mouse,
// and the "that looks final, should I?" gate before submitting, sending, buying or deleting.
//
// The loop: system prompt + task + a screenshot → Gemini calls functions → we run them in order → reply with every
// function's result plus a fresh screenshot → repeat until `finish` (or no calls, or the step limit).

import { POLICY } from '../shared/agentPolicy.ts';
import { desktopSystemPrompt } from '../shared/prompts.ts';
import { COMMITTING, needsStudent } from '../shared/safety.ts';
import { SCREEN_TOOL_NAMES, SCREEN_TOOLS, toComputerActions, toGeminiSchema, trimScreenshots, turnIntent, type FunctionDecl } from '../shared/geminiActions.ts';
import { Agent, CUSTOM_TOOLS } from './agent.ts';
import { ClassmateError, GEMINI_SAFETY, geminiFetch } from './ai.ts';
import { captureScreen } from './screen.ts';
import { getSecret } from './secrets.ts';
import { getState } from './store.ts';

type Part = Record<string, any>;
type Content = { role: 'user' | 'model'; parts: Part[] };


const HOW_TO_SEE = `HOW YOU SEE AND ACT (Gemini): after every turn you get a fresh screenshot of the student's whole screen. Point with x and y on a 0-999 grid over that screenshot (0,0 top-left, 999,999 bottom-right); aim for the middle of what you click. Use the screen tools (click, type_text, press_keys, scroll, drag, wait) and Classmate's tools (fill_login, ask_student, open, search_web, save_note, add_task, finish…). Call several tools in one turn when the order is obvious (click a field, then type). Every screen action has an "intent": name the button or field plainly ("click Turn in", "type answer 3"). Never hide a final step (submit, turn in, send, post, buy, delete, start a quiz) behind a vague intent: the app checks with the student first, and that is how they stay in charge.`;

export class GeminiAgent extends Agent {
  /** The Classmate server's address when this run goes through the student's Classmate account (no key of their
   *  own): each turn is asked of the server's /api/agent, which answers exactly as Gemini does. Null = own key. */
  server: string | null = null;

  /** One turn: the student's own Gemini key, or the Classmate server. */
  private async turn(body: unknown, model?: string): Promise<{ res: Response; model?: string }> {
    if (!this.server) return geminiFetch('auto', 'generateContent', body, this.abort.signal, model);
    const res = await fetch(`${this.server}/api/agent`, { method: 'POST', signal: this.abort.signal, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).catch((e) => {
      if ((e as Error)?.name === 'AbortError') throw e;
      throw new ClassmateError('Can’t reach Classmate right now. Check your connection.');
    });
    if (!res.ok) {
      const msg = ((await res.json().catch(() => ({}))) as { error?: unknown }).error;
      throw new ClassmateError(res.status === 429 ? 'Classmate is busy right now. Try Auto again in a minute.' : typeof msg === 'string' && msg ? `Classmate couldn’t take that step: ${msg}` : `Classmate hit a snag (${res.status}).`);
    }
    return { res };
  }

  private declarations(): FunctionDecl[] {
    const custom = CUSTOM_TOOLS.filter((t): t is Extract<(typeof CUSTOM_TOOLS)[number], { name: string; input_schema: unknown }> => 'name' in t && 'input_schema' in t)
      .filter((t) => t.name !== 'add_calendar_event' || this.hooks.calendarConnected())
      .map((t) => ({ name: t.name, description: String(t.description ?? ''), parameters: toGeminiSchema(t.input_schema as Record<string, unknown>) }));
    return [...SCREEN_TOOLS, ...custom];
  }

  async start(): Promise<string> {
    if (!this.server && (!getSecret('gemini') || !getState().settings.gemini18)) throw new ClassmateError('Auto mode on Gemini needs your Gemini key (18+ only, per Google’s terms). Add it in Settings → AI.');
    const policy = POLICY[this.run.mode];
    const system = `${desktopSystemPrompt(this.run.mode, this.ctx)}\n\n${HOW_TO_SEE}`;
    const keepPhotos = new Set<unknown>();
    const contents: Content[] = [{ role: 'user', parts: [{ text: this.run.task }, await this.screenshotPart()] }];
    let summary = '';
    let calledAnything = false;
    let model: string | undefined; // the model this run is on (it moves only if that one hits its limit)

    for (let turn = 0; turn < policy.maxSteps && !this.stopped; turn++) {
      if (this.paused) await this.paused;
      if (this.stopped) break;
      trimScreenshots(contents, 3, keepPhotos);
      let res: Response;
      try {
        ({ res, model } = await this.turn(
          {
            systemInstruction: { parts: [{ text: system }] },
            contents,
            tools: [{ functionDeclarations: this.declarations() }],
            // Always act through a tool (finish ends the run), so a chatty turn can't stall the job.
            toolConfig: { functionCallingConfig: { mode: 'ANY' } },
            generationConfig: { maxOutputTokens: Math.min(policy.maxTokens, 16_000), thinkingConfig: { thinkingLevel: policy.effort === 'low' ? 'low' : 'high' } },
            safetySettings: GEMINI_SAFETY,
          },
          model,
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
        summary = narration;
        if (calledAnything) break;
        contents.push({ role: 'user', parts: [{ text: 'Use the tools to do the task, then call finish.' }] });
        continue;
      }
      calledAnything = true;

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
    return this.stopped ? 'Stopped.' : summary || 'Done.';
  }

  /** A fresh screenshot; also what the 0-999 grid maps onto for the next turn. */
  private async screenshotPart(): Promise<Part> {
    const shot = await captureScreen(POLICY[this.run.mode].screenshotLongEdge);
    this.shot = shot;
    return { inlineData: { mimeType: shot.mediaType, data: shot.base64 } };
  }
}
