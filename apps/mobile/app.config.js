// Wraps app.json. Its one job: a release build can never ship with links that go nowhere.
// The App Store build (Tasks + Focus) talks to no AI server; the only web addresses it needs are the Privacy Policy,
// Terms and Support pages (guideline 5.1.1(i): the privacy policy must open from inside the app). Without
// EXPO_PUBLIC_SITE_URL they'd point at http://localhost:3000, which on a reviewer's iPhone is a dead link (2.1).
// Set it as an EAS environment variable:  npx eas-cli@latest env:create --environment production --name EXPO_PUBLIC_SITE_URL --value https://…
// Accounts use their own built-in address (src/lib/account.ts), so nothing else is needed.
module.exports = ({ config }) => {
  const siteUrl = process.env.EXPO_PUBLIC_SITE_URL;
  const profile = process.env.EAS_BUILD_PROFILE;
  const release = profile === 'production' || profile === 'preview';
  if (release && !/^https:\/\/[^/\s]+/.test(siteUrl ?? '')) {
    throw new Error(
      `EXPO_PUBLIC_SITE_URL must be an https:// URL for the "${profile}" build (got "${siteUrl ?? ''}"). ` +
        'Deploy apps/web (it serves /privacy, /terms and /support), then: npx eas-cli@latest env:create --environment ' +
        (profile === 'preview' ? 'preview' : 'production') +
        ' --name EXPO_PUBLIC_SITE_URL --value https://your-domain',
    );
  }
  return { ...config, extra: { ...config.extra, siteUrl } };
};
