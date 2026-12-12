// Contact details shown on the public legal and support pages. App Store Connect needs a working support URL and a
// privacy policy with a real contact; next.config.ts refuses a Vercel production deploy without SUPPORT_EMAIL.
export const SUPPORT_EMAIL = process.env.SUPPORT_EMAIL || 'support@your-domain.example';
export const POLICY_UPDATED = 'December 12, 2026';
