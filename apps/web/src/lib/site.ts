// Contact details shown on the public legal and support pages. App Store Connect needs a working support URL and a
// privacy policy with a real contact; next.config.ts refuses a Vercel production deploy without SUPPORT_EMAIL.
export const SUPPORT_EMAIL = process.env.SUPPORT_EMAIL || 'support@your-domain.example';
export const POLICY_UPDATED = 'December 19, 2026';

// The desktop app. .github/workflows/desktop-mac.yml publishes these (Mac DMGs + Windows installers) to the latest
// GitHub Release on every merge to main that touches apps/desktop. Override with NEXT_PUBLIC_DOWNLOAD_BASE if the files move (e.g. to your own domain).
const DOWNLOAD_BASE = (process.env.NEXT_PUBLIC_DOWNLOAD_BASE || 'https://github.com/chouksey-arnav/classmate/releases/latest/download').replace(/\/$/, '');
export const DMG_URL = {
  arm64: `${DOWNLOAD_BASE}/Classmate-mac-arm64.dmg`,
  x64: `${DOWNLOAD_BASE}/Classmate-mac-x64.dmg`,
} as const;
export const EXE_URL = {
  x64: `${DOWNLOAD_BASE}/Classmate-win-x64.exe`,
  arm64: `${DOWNLOAD_BASE}/Classmate-win-arm64.exe`,
} as const;

// The iPhone app's App Store page. Empty until it's live: then the site says it's coming instead of linking nowhere.
export const IOS_APP_URL = (process.env.NEXT_PUBLIC_IOS_APP_URL || '').trim();
