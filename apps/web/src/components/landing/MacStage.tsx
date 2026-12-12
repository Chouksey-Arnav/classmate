// The hero: a Mac desktop with a worksheet open, and Classmate arriving over it the way the real app does
// (apps/desktop/src/renderer/surfaces/Presence.tsx, summoned by "Hey Classmate" or ⌥⇧Space). One orchestrated
// sequence in CSS: bar drops in → question → "looking at your screen" → the next step. With Reduce Motion, the
// finished frame shows straight away. Sample content is illustrative.
import { Bot } from './Phone';

export function MacStage() {
  return (
    <div className="field sage mac-stage reveal" role="img" aria-label="Classmate floating over a chemistry worksheet on a Mac, giving the next step instead of the answer">
      <div className="mac-menubar" aria-hidden>
        <span className="mac-app">Docs</span>
        <span>File</span>
        <span>Edit</span>
        <span>View</span>
        <span className="mac-menu-end">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/mark.png" alt="" className="mac-tray" />
          <span>Tue 7:42 PM</span>
        </span>
      </div>

      <div className="mac-window" aria-hidden>
        <div className="mac-titlebar">
          <span className="lights">
            <i />
            <i />
            <i />
          </span>
          <span className="mac-title">Chem 2 · Unit 4 worksheet</span>
        </div>
        <div className="mac-doc">
          <h4>Balancing equations</h4>
          <p className="muted">Balance each equation. Show the atom count for both sides.</p>
          <ol>
            <li>
              <span>H₂ + O₂ → H₂O</span>
              <span className="hand">2H₂ + O₂ → 2H₂O ✓</span>
            </li>
            <li>
              <span>N₂ + H₂ → NH₃</span>
              <span className="hand">N₂ + 3H₂ → 2NH₃ ✓</span>
            </li>
            <li className="stuck">
              <span>Fe + O₂ → Fe₂O₃</span>
              <span className="hand">2Fe + O₂ → Fe₂O₃ ?</span>
            </li>
          </ol>
        </div>
      </div>

      <div className="mac-tasks" aria-hidden>
        <b>Tasks</b>
        <span className="row">
          <span className="m-check on">✓</span>
          <span className="done">Read ch. 6</span>
        </span>
        <span className="row">
          <span className="m-check" />
          <span>Chem worksheet</span>
        </span>
        <span className="row">
          <span className="m-check" />
          <span>Submit English · 9 PM</span>
        </span>
      </div>

      <div className="presence" aria-hidden>
        <div className="presence-head">
          <span className="ribbon">
            <i />
            <i />
            <i />
            <i />
          </span>
          Hey Classmate
          <span className="modes">
            <span className="on">Learn</span>
            <span>Quick</span>
          </span>
        </div>
        <div className="m-user p-q">Look at my screen, I’m stuck on number 3</div>
        <div className="thinking p-think">
          <span className="orbit" />
          <span className="shimmer">Looking at your screen…</span>
        </div>
        <div className="p-a">
          <Bot listening>
            <span>
              Count the oxygen first. The right side has <b>3</b> O, and O₂ only comes in pairs. What’s the smallest number both 2 and 3 go into?
            </span>
          </Bot>
          <span className="m-chips">
            <span className="m-chip choice">6</span>
            <span className="m-chip">Give me a hint</span>
          </span>
        </div>
      </div>
    </div>
  );
}
