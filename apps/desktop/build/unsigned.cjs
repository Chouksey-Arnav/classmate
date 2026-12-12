// Free test builds: no Apple Developer account. Extends the "build" block in package.json.
//  identity "-"            ad-hoc signature. Apple Silicon refuses to run an app with no signature at all ("damaged").
//  hardenedRuntime false   ad-hoc code has no Team ID, so the hardened runtime's library validation would refuse to
//                          load Electron's own framework and the app would crash on launch.
//  notarize false          notarizing needs a paid Developer ID.
// Signed release builds keep using `npm run dist:mac` with the package.json config unchanged.
const { build } = require('../package.json');

module.exports = {
  ...build,
  mac: { ...build.mac, identity: '-', hardenedRuntime: false, notarize: false },
};
