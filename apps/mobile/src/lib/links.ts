// Public pages App Review and students need from inside the app (guideline 5.1.1(i): the privacy policy must be
// reachable in the app, not only on the App Store listing). They live on the same Next.js site as the backend.
// The address comes from EXPO_PUBLIC_SITE_URL at build time (app.config.js refuses a release build without an https one).
import Constants from 'expo-constants';
import * as Linking from 'expo-linking';

export function siteUrl(): string {
  const fromConfig = (Constants.expoConfig?.extra as { siteUrl?: string } | undefined)?.siteUrl;
  return (process.env.EXPO_PUBLIC_SITE_URL || fromConfig || 'http://localhost:3000').replace(/\/$/, '');
}

export const privacyUrl = () => `${siteUrl()}/privacy`;
export const termsUrl = () => `${siteUrl()}/terms`;
export const supportUrl = () => `${siteUrl()}/support`;

export const open = (url: string) => Linking.openURL(url).catch(() => {});
