// UI snippets for the feature cards. Each is a slice of a real Classmate screen (apps/mobile/src/app/(tabs) and
// components/Visual.tsx), cropped the way kolly.ai crops its product UI. Sample data is illustrative.
import { Bot } from './Phone';

export function AskSnip() {
  return (
    <div className="snip">
      <div className="m-user">define osmosis</div>
      <Bot listening>
        <span>
          <b>Osmosis</b> is water moving through a membrane, from the side with less dissolved stuff to the side with more, until both even out.
        </span>
      </Bot>
    </div>
  );
}

export function LearnSnip() {
  return (
    <div className="snip">
      <div className="m-user">Can you help me with this? I got 3x = 29</div>
      <span>Close! The +7 comes off both sides, so it’s minus, not plus.</span>
      <div className="m-card">
        <div className="m-math">
          <code>3x + 7 = 22</code>
          <span>Your starting point</span>
        </div>
        <div className="m-math last">
          <code>3x + 7 − 7 = 22 − 7</code>
          <span>Undo the +7 on both sides. What’s 3x now?</span>
        </div>
      </div>
    </div>
  );
}

export function PlanSnip() {
  return (
    <div className="snip">
      <span className="m-input">remind me at 9 to submit English</span>
      <div className="m-focus" style={{ justifyItems: 'start' }}>
        <small>Focus · round 2 of 4</small>
        <strong>18:42</strong>
      </div>
      <div className="m-row">
        <span className="m-check" />
        <span>
          <span className="t">Stop and submit English</span>
          <br />
          <span className="s">Today · 9:00 PM</span>
        </span>
      </div>
      <div className="m-row">
        <span className="m-check" />
        <span>
          <span className="t">Bio test</span>
          <br />
          <span className="s">Fri 8:00 AM</span>
        </span>
      </div>
    </div>
  );
}

export function AutoSnip() {
  return (
    <div className="snip">
      <div className="m-user">APUSH essay on the New Deal, due Friday</div>
      <div className="m-card">
        <span className="m-card-title">Tonight · 1 hour</span>
        <div className="m-step">
          <span className="n">1</span>
          <span className="t">Pick a thesis (3 options below)</span>
          <span className="p">10m</span>
        </div>
        <div className="m-step">
          <span className="n">2</span>
          <span className="t">Outline 3 body paragraphs</span>
          <span className="p">25m</span>
        </div>
        <div className="m-step">
          <span className="n">3</span>
          <span className="t">Find 2 sources per paragraph</span>
          <span className="p">20m</span>
        </div>
      </div>
      <div className="m-chips">
        <span className="m-chip choice">Add to my plan + remind me</span>
      </div>
    </div>
  );
}

export function MemorySnip() {
  return (
    <div className="snip">
      <span className="m-body">Stored only on this phone. Long-press anything to delete it.</span>
      <div className="m-tiles">
        <div className="m-tile">
          <b>TED Talk</b>
          <span>docs.google.com</span>
        </div>
        <div className="m-tile">
          <b>Canvas</b>
          <span>instructure.com</span>
        </div>
      </div>
      <div className="m-fact">
        <b>My social studies teacher is Mr. Garver</b>
        <span>You told me</span>
      </div>
      <div className="m-fact">
        <b>Bio quizzes are every other Friday</b>
        <span>Picked up in chat</span>
      </div>
    </div>
  );
}
