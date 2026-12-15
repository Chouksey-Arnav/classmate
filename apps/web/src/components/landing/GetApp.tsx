'use client';
// "Get the app", for whatever this page is open on: the iPhone app on a phone, the Mac app on a computer.
// The iPhone button links to the App Store only once NEXT_PUBLIC_IOS_APP_URL is set; until then it says the app is
// coming, and never links to a page that doesn't exist.
import { useSyncExternalStore } from 'react';
import { Download } from '@/components/landing/Download';
import { deviceKind, type DeviceKind } from '@/lib/device';
import { IOS_APP_URL } from '@/lib/site';

const noop = () => () => {};
export function useDevice(): DeviceKind {
  // Server render assumes a computer, so the Mac button never flashes away for the people who can use it.
  return useSyncExternalStore(noop, () => deviceKind(), () => 'mac' as DeviceKind);
}

export function GetApp({ compact = false }: { compact?: boolean }) {
  const kind = useDevice();
  if (kind === 'iphone' || kind === 'ipad') {
    return (
      <div className={`download${compact ? ' compact' : ''}`}>
        <div className="hero-cta">
          {IOS_APP_URL ? (
            <a className="btn dark" href={IOS_APP_URL}>Download the iPhone app</a>
          ) : (
            <span className="btn dark" aria-disabled="true">iPhone app coming soon</span>
          )}
        </div>
        {!compact && <p className="download-note">{IOS_APP_URL ? 'Free on the App Store. Sign in with the same email and your tasks and timer are already there.' : 'The iPhone app is on its way to the App Store. Classmate for Mac and Windows is ready now: open this page on your computer to get it.'}</p>}
      </div>
    );
  }
  if (kind === 'android') {
    return <p className="download-note">Classmate is for iPhone and Mac. There’s no Android app yet, but your tasks and timer work right here in the browser.</p>;
  }
  return <Download compact={compact} />;
}

/** The one-line pitch for this device. */
export function getAppTitle(kind: DeviceKind) {
  if (kind === 'iphone' || kind === 'ipad') return 'Download the phone app';
  if (kind === 'android') return 'Classmate is for iPhone and Mac';
  return 'Classmate works in the app';
}
