// Which device is this page on, from the browser itself. Used to offer the right download: the iPhone app on a
// phone, the Mac app on a Mac. iPadOS says "Macintosh", so a Mac with a multi-touch screen is an iPad.
export type DeviceKind = 'iphone' | 'ipad' | 'android' | 'mac' | 'windows' | 'other';

export function deviceKind(ua = typeof navigator === 'undefined' ? '' : navigator.userAgent, touchPoints = typeof navigator === 'undefined' ? 0 : navigator.maxTouchPoints): DeviceKind {
  if (/iPhone|iPod/.test(ua)) return 'iphone';
  if (/iPad/.test(ua) || (/Macintosh/.test(ua) && touchPoints > 1)) return 'ipad';
  if (/Android/.test(ua)) return 'android';
  if (/Macintosh|Mac OS X/.test(ua)) return 'mac';
  if (/Windows/.test(ua)) return 'windows';
  return 'other';
}
export const isPhone = (k: DeviceKind) => k === 'iphone' || k === 'android';
