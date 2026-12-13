// Free test builds: no Apple Developer account. Extends the "build" block in package.json.
//  identity "-"            ad-hoc signature. Apple Silicon refuses to run an app with no signature at all ("damaged").
//  hardenedRuntime false   ad-hoc code has no Team ID, so the hardened runtime's library validation would refuse to
//                          load Electron's own framework and the app would crash on launch.
//  notarize false          notarizing needs a paid Developer ID.
//  classmateSigning        stamped into the packaged package.json so src/main/secrets.ts knows the Keychain would ask
//                          "Classmate wants to access key Classmate Safe Storage" after every update, and keeps API keys
//                          out of it (passwords stay in it, opened only when a login is filled).
//  afterSign               an ad-hoc signature's "designated requirement" is its exact hash, and macOS keys the
//                          Microphone / Camera / Screen Recording / Accessibility grants to it. Every update would then
//                          silently revoke all of them. Re-sealing the outer bundle with an identifier-based requirement
//                          keeps the grants across updates. (Weaker than a Developer ID, which is the real fix.)
// Signed release builds keep using `npm run dist:mac` with the package.json config unchanged.
const { execFileSync } = require('node:child_process');
const { join } = require('node:path');
const pkg = require('../package.json');
const { build } = pkg;

module.exports = {
  ...build,
  extraMetadata: { ...(build.extraMetadata ?? {}), classmateSigning: 'adhoc' },
  mac: { ...build.mac, identity: '-', hardenedRuntime: false, notarize: false },
  afterSign: async (context) => {
    if (context.electronPlatformName !== 'darwin') return;
    const app = join(context.appOutDir, `${context.packager.appInfo.productFilename}.app`);
    execFileSync('codesign', [
      '--force',
      '--sign', '-',
      '--preserve-metadata=entitlements,flags',
      '--requirements', `=designated => identifier "${build.appId}"`,
      app,
    ], { stdio: 'inherit' });
    execFileSync('codesign', ['--verify', '--deep', '--strict', app], { stdio: 'inherit' });
  },
};
