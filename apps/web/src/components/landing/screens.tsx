// Tabs shown beside the hero demo, rebuilt in HTML from apps/mobile/src/app/(tabs)/*.tsx and components/Visual.tsx.
// Copy (titles, placeholders, presets, empty-state text) is taken from the app; the sample data is illustrative.
import { Phone } from './Phone';

export function LearnScreen() {
  return (
    <Phone
      tab="Learn"
      label="Classmate’s Learn tab: the camera framing a handwritten algebra problem"
      overlay={
        <div className="m-camera">
          <div className="view">
            <div className="paper">
              <p style={{ top: 26 }}>4.  3x + 7 = 22</p>
              <p style={{ top: 62 }}>3x = 22 + 7 ?</p>
              <p style={{ top: 116, color: '#9aa6b5', fontSize: 12 }}>5.  2(x − 4) = 10</p>
            </div>
            <div className="frame" />
            <div className="hint">Fit the problem inside the frame</div>
          </div>
          <div className="bar">
            <span>Cancel</span>
            <span className="m-shutter">
              <i />
            </span>
            <span style={{ width: 44 }} />
          </div>
        </div>
      }
    />
  );
}

export function PlanScreen() {
  return (
    <Phone tab="Plan" label="Classmate’s Plan tab with a focus timer and today’s reminders">
      <span className="m-eyebrow">Plan</span>
      <span className="m-title">What’s on your plate?</span>
      <span className="m-input">bio test fri 8am</span>
      <span className="m-toast">Added “Bio test” for Fri 8:00 AM. I’ll remind you.</span>
      <div className="m-focus">
        <small>Focus · round 2 of 4</small>
        <strong>18:42</strong>
        <span className="row">
          <span>Pause</span>
          <span>Stop</span>
        </span>
      </div>
      <span className="m-section">Today</span>
      <div className="m-row">
        <span className="m-check on">✓</span>
        <span>
          <span className="t done">Outline APUSH essay</span>
          <br />
          <span className="s">4:30 PM · 25 min · from Auto</span>
        </span>
      </div>
      <div className="m-row">
        <span className="m-check" />
        <span>
          <span className="t">Stop and submit English</span>
          <br />
          <span className="s">9:00 PM</span>
        </span>
      </div>
      <span className="m-section">Coming up</span>
      <div className="m-row">
        <span className="m-check" />
        <span>
          <span className="t">Bio test</span>
          <br />
          <span className="s">Fri 8:00 AM</span>
        </span>
      </div>
    </Phone>
  );
}
