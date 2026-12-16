'use client';
// Download buttons for the desktop app: the Mac DMGs and the Windows installers the "Desktop" GitHub workflow
// publishes to the latest GitHub Release (.github/workflows/desktop-mac.yml), so these links always serve the newest
// build. The page offers the one for the computer it's open on; the other system is one click away.
//
// Which chip? Safari reports every Mac as "Intel", so the user agent can't tell. Chromium browsers (Chrome, Edge)
// expose the real architecture through userAgentData; everywhere else we lead with Apple Silicon on a Mac (every Mac
// sold since 2020) and x64 on Windows (almost every PC), and keep the other button one click away.
import { useEffect, useState, useSyncExternalStore } from 'react';
import { DMG_URL, EXE_URL } from '@/lib/site';

type Chip = 'arm64' | 'x64';
type Os = 'mac' | 'windows' | 'other';
type UAData = { platform?: string; getHighEntropyValues?: (h: string[]) => Promise<{ architecture?: string }> };

export function Download({ compact = false }: { compact?: boolean }) {
  // Server render assumes a Mac (no flash of a note for most visitors); the client corrects it on hydration.
  const os = useSyncExternalStore(noop, detectOs, () => 'mac' as Os);
  const [macChip, setMacChip] = useState<Chip>('arm64');
  const [winChip, setWinChip] = useState<Chip>('x64');

  useEffect(() => {
    const nav = navigator as Navigator & { userAgentData?: UAData };
    nav.userAgentData
      ?.getHighEntropyValues?.(['architecture'])
      .then((v) => {
        if (v.architecture === 'x86') setMacChip('x64');
        if (v.architecture === 'arm') setWinChip('arm64');
      })
      .catch(() => {});
  }, []);

  if (os === 'windows') {
    const other: Chip = winChip === 'x64' ? 'arm64' : 'x64';
    const name = (c: Chip) => (c === 'x64' ? 'Intel / AMD' : 'ARM');
    return (
      <div className={`download${compact ? ' compact' : ''}`}>
        <div className="hero-cta">
          <a className="btn dark" href={EXE_URL[winChip]} download>
            <LaptopGlyph />
            Download for Windows
            <span className="chip-name">{name(winChip)}</span>
          </a>
          <a className="btn link" href={EXE_URL[other]} download>
            {name(other)} PC instead
          </a>
        </div>
        {!compact && (
          <p className="download-note">
            Free test build for Windows 10 and 11. It isn’t code-signed yet, so Windows may say “Windows protected your PC”: click <b>More info → Run anyway</b>. On a Mac?{' '}
            <a href={DMG_URL.arm64} download>Get the Mac app</a>.
          </p>
        )}
      </div>
    );
  }

  const other: Chip = macChip === 'arm64' ? 'x64' : 'arm64';
  const name = (c: Chip) => (c === 'arm64' ? 'Apple Silicon' : 'Intel');
  return (
    <div className={`download${compact ? ' compact' : ''}`}>
      <div className="hero-cta">
        <a className="btn dark" href={DMG_URL[macChip]} download>
          <LaptopGlyph />
          Download for Mac
          <span className="chip-name">{name(macChip)}</span>
        </a>
        <a className="btn link" href={DMG_URL[other]} download>
          {name(other)} Mac instead
        </a>
      </div>
      {!compact && (
        <p className="download-note">
          {os === 'other' ? (
            <>
              Classmate runs on a Mac (macOS 12 or newer) or a Windows 10/11 PC. Open this page on your computer to download it, or get the{' '}
              <a href={EXE_URL.x64} download>Windows installer</a>.
            </>
          ) : (
            <>
              Free test build for macOS 12 or newer. Not sure which Mac you have? Apple menu → About This Mac: “Chip: Apple M…” is Apple Silicon. On Windows?{' '}
              <a href={EXE_URL.x64} download>Get the Windows app</a>.
            </>
          )}
        </p>
      )}
    </div>
  );
}

const noop = () => () => {};
// iPadOS reports "Macintosh" too; real Macs have no multi-touch screen.
function detectOs(): Os {
  const ua = navigator.userAgent;
  if (/Macintosh|Mac OS X/.test(ua) && !/iPhone|iPad/.test(ua) && navigator.maxTouchPoints < 2) return 'mac';
  if (/Windows/.test(ua)) return 'windows';
  return 'other';
}

// A neutral laptop glyph, not Apple's or Microsoft's logo (their trademark guidelines don't allow it on third-party
// download buttons).
function LaptopGlyph() {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <rect x="4" y="5" width="16" height="11" rx="1.5" />
      <path d="M2 19h20" />
    </svg>
  );
}
