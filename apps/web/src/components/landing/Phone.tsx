// An iPhone frame around a faithful HTML rebuild of a Classmate screen. Header, tab bar and composer copy
// come straight from apps/mobile/src/app/(tabs) so the site never promises a screen the app doesn't have.
import type { ReactNode } from 'react';
import { ArrowUp, Brain, Calendar, Camera, Gear, Sparkles, Speaker, Viewfinder, Wand } from './icons';

export type Tab = 'Ask' | 'Learn' | 'Plan' | 'Auto' | 'Memory';
const TABS: { name: Tab; Icon: typeof Sparkles }[] = [
  { name: 'Ask', Icon: Sparkles },
  { name: 'Learn', Icon: Viewfinder },
  { name: 'Plan', Icon: Calendar },
  { name: 'Auto', Icon: Wand },
  { name: 'Memory', Icon: Brain },
];

export function Phone({
  tab,
  children,
  composer,
  voiceOn = false,
  bodyEnd = false,
  overlay,
  label,
}: {
  tab: Tab;
  children?: ReactNode;
  composer?: { text: string; typing?: boolean; camera?: boolean };
  voiceOn?: boolean;
  bodyEnd?: boolean;
  overlay?: ReactNode;
  label: string;
}) {
  return (
    <div className="phone" role="img" aria-label={label}>
      <div className="phone-screen" aria-hidden>
        <div className="phone-island" />
        <div className="status">
          <span>9:41</span>
          <span className="bat">
            <svg width="16" height="11" viewBox="0 0 16 11" fill="currentColor">
              <rect x="0" y="7" width="3" height="4" rx="1" />
              <rect x="4.3" y="5" width="3" height="6" rx="1" />
              <rect x="8.6" y="2.5" width="3" height="8.5" rx="1" />
              <rect x="12.9" y="0" width="3" height="11" rx="1" />
            </svg>
            <i />
          </span>
        </div>
        <div className="app-head">
          <b>{tab}</b>
          <span className="icons">
            <span className={`ic${voiceOn ? ' on' : ''}`}>
              <Speaker size={15} />
            </span>
            <span className="ic">
              <Gear size={15} />
            </span>
          </span>
        </div>
        <div className={`app-body${bodyEnd ? ' end' : ''}`}>{children}</div>
        {composer && (
          <div className="composer">
            {composer.camera && (
              <span className="cam">
                <Camera size={15} />
              </span>
            )}
            <span className={`field${composer.typing ? ' typing' : ''}`}>{composer.text}</span>
            <span className="send">
              <ArrowUp size={14} />
            </span>
          </div>
        )}
        <nav className="tabbar">
          {TABS.map(({ name, Icon }) => (
            <span key={name} className={name === tab ? 'on' : ''}>
              <Icon size={18} />
              {name}
            </span>
          ))}
        </nav>
        {overlay}
      </div>
    </div>
  );
}

/** The assistant's turn: no bubble, the orbit avatar, then content. Same as ChatView's model message. */
export function Bot({ children, actions = true, listening = false }: { children: ReactNode; actions?: boolean; listening?: boolean }) {
  return (
    <div className="m-bot">
      <span className="m-who">
        <span className="m-av" />
        Classmate
      </span>
      {children}
      {actions && (
        <span className="m-actions">
          <span className={`m-action${listening ? ' on' : ''}`}>
            {listening ? (
              <span className="bars">
                <i />
                <i />
                <i />
              </span>
            ) : (
              <Speaker size={11} />
            )}
            {listening ? 'Reading aloud' : 'Listen'}
          </span>
          <span className="m-action">Report</span>
        </span>
      )}
    </div>
  );
}

export const Thinking = ({ text }: { text: string }) => (
  <span className="thinking">
    <span className="orbit" />
    <span className="shimmer">{text}…</span>
  </span>
);
