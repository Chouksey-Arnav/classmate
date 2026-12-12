// Public pages App Review and students need from inside the app (guideline 5.1.1(i): the privacy policy must be
// reachable in the app, not only on the App Store listing). They live on the same Next.js site as the backend.
import * as Linking from 'expo-linking';
import { backendUrl } from './ai/client.ts';

export function siteUrl(): string {
  return (process.env.EXPO_PUBLIC_SITE_URL || backendUrl()).replace(/\/$/, '');
}

export const privacyUrl = () => `${siteUrl()}/privacy`;
export const termsUrl = () => `${siteUrl()}/terms`;
export const supportUrl = () => `${siteUrl()}/support`;

export const open = (url: string) => Linking.openURL(url).catch(() => {});
