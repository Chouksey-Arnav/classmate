'use client';
// Download buttons for the Mac app. The files are the DMGs the "Desktop (macOS DMG)" GitHub workflow publishes to the
// latest GitHub Release (.github/workflows/desktop-mac.yml), so these links always serve the newest build.
//
// Which Mac? Safari reports every Mac as "Intel", so the user agent can't tell. Chromium browsers expose the real
// architecture through userAgentData; everywhere else we lead with Apple Silicon (every Mac sold since 2020) and keep
// the Intel button one click away.
import { useEffect, useState, useSyncExternalStore } from 'react';
import { DMG_URL } from '@/lib/site';

type Chip = 'arm64' | 'x64';
type UAData = { platform?: string; getHighEntropyValues?: (h: string[]) => Promise<{ architecture?: string }> };

export function Download({ compact = false }: { compact?: boolean }) {
  const [chip, setChip] = useState<Chip>('arm64');
  // Server render assumes a Mac (no flash of the "open this on your Mac" note for the people who can download).
  const notMac = useSyncExternalStore(noop, isNotMac, () => false);

  useEffect(() => {
    const nav = navigator as Navigator & { userAgentData?: UAData };
    nav.userAgentData
      ?.getHighEntropyValues?.(['architecture'])
      .then((v) => v.architecture === 'x86' && setChip('x64'))
      .catch(() => {});
  }, []);

  const other: Chip = chip === 'arm64' ? 'x64' : 'arm64';
  const name = (c: Chip) => (c === 'arm64' ? 'Apple Silicon' : 'Intel');

  return (
    <div className={`download${compact ? ' compact' : ''}`}>
      <div className="hero-cta">
        <a className="btn dark" href={DMG_URL[chip]} download>
          <LaptopGlyph />
          Download for Mac
          <span className="chip-name">{name(chip)}</span>
        </a>
        <a className="btn link" href={DMG_URL[other]} download>
          {name(other)} Mac instead
        </a>
      </div>
      {!compact && (
        <p className="download-note">
          {notMac ? 'Classmate runs on a Mac (macOS 12 or newer). Open this page on your Mac to download it. Windows is next.' : 'Free test build for macOS 12 or newer. Not sure which Mac you have? Apple menu → About This Mac: “Chip: Apple M…” is Apple Silicon.'}
        </p>
      )}
    </div>
  );
}

const noop = () => () => {};
// iPadOS reports "Macintosh" too; real Macs have no multi-touch screen.
function isNotMac() {
  const ua = navigator.userAgent;
  return !(/Macintosh|Mac OS X/.test(ua) && !/iPhone|iPad/.test(ua) && navigator.maxTouchPoints < 2);
}

// A neutral laptop glyph, not Apple's logo (their trademark guidelines don't allow it on third-party download buttons).
function LaptopGlyph() {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <rect x="4" y="5" width="16" height="11" rx="1.5" />
      <path d="M2 19h20" />
    </svg>
  );
}
