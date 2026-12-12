// Wraps app.json. Its one job: a release build can never ship pointing at localhost or plain http.
// Without EXPO_PUBLIC_API_URL the app falls back to http://localhost:3000, which on a reviewer's iPhone means every
// question fails (App Review 2.1, "app completeness") and iOS App Transport Security blocks http anyway.
// Set the URL as an EAS environment variable:  npx eas-cli@latest env:create --environment production --name EXPO_PUBLIC_API_URL --value https://…
module.exports = ({ config }) => {
  const apiUrl = process.env.EXPO_PUBLIC_API_URL;
  const profile = process.env.EAS_BUILD_PROFILE;
  const release = profile === 'production' || profile === 'preview';
  if (release && !/^https:\/\/[^/\s]+/.test(apiUrl ?? '')) {
    throw new Error(
      `EXPO_PUBLIC_API_URL must be an https:// URL for the "${profile}" build (got "${apiUrl ?? ''}"). ` +
        'Deploy apps/web, then: npx eas-cli@latest env:create --environment ' +
        (profile === 'preview' ? 'preview' : 'production') +
        ' --name EXPO_PUBLIC_API_URL --value https://your-domain',
    );
  }
  return { ...config, extra: { ...config.extra, apiUrl } };
};
