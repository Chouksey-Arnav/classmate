// Mac App Store build. Extends the "build" block in package.json the same way unsigned.cjs does; the DMG and Windows
// builds never load this file. Commands (package.json):
//   npm run dist:mas:dev   mas-dev target: "Apple Development" signature + development provisioning profile, this
//                          Mac's chip. Runs only on Macs listed in that profile. No installer. For sandbox testing.
//   npm run dist:mas       mas target: "Apple Distribution" signature + distribution profile, universal (Apple Silicon
//                          + Intel in one app), then a .pkg signed with "3rd Party Mac Developer Installer" for
//                          App Store Connect.
//   npm run pack:mas       unsigned MAS layout for inspection (any OS, nothing to upload). See docs/MAC_APP_STORE.md.
//
// Signing details come from the environment or build/mas.local.json (git-ignored; copy mas.local.example.json).
// Nothing here is a credential: certificates live in the login Keychain, profiles are files on the developer's Mac.
//   CLASSMATE_MAS_IDENTITY              optional. Which "Apple Distribution: …" (and installer) cert, e.g. "Jane Doe (AB12CD34EF").
//                                       Unset = electron-builder finds the one in the Keychain.
//   CLASSMATE_MAS_DEV_IDENTITY          optional. Which "Apple Development: …" cert for dist:mas:dev.
//   CLASSMATE_MAS_PROVISIONING_PROFILE  path to the Mac App Store distribution profile (.provisionprofile). Required for dist:mas.
//   CLASSMATE_MAS_DEV_PROVISIONING_PROFILE  path to the macOS development profile. Required for dist:mas:dev.
//   CLASSMATE_TEAM_ID                   optional. Written to Info.plist as ElectronTeamID when the signing tool can't
//                                       read it from the profile or certificate.
//   CLASSMATE_MAS_UNSIGNED=1            skip signing (pack:mas). Such an app can't run sandboxed or be uploaded.
//
// Why these settings (each one was checked in electron-builder 26.18's source, app-builder-lib/out/macPackager.js):
//  - The mas config is deep-merged over build.mac, so entitlements, hardenedRuntime and artifactName are set here
//    explicitly; otherwise the App Store build would inherit the DMG's entitlements (no sandbox) and hardened runtime.
//  - Info.plist extras are read from build.mac.extendInfo (not build.mas), so ElectronTeamID goes there.
//  - classmateDistribution: "mas" is stamped into the packaged package.json; src/main/distribution.ts reads it (and
//    Electron's process.mas) to turn off the DMG updater and the features Apple doesn't allow in the sandbox.
//  - onnxruntime-node ships an arm64-only binary for macOS. A universal app gets the same file from both halves, and
//    @electron/universal refuses identical Mach-O files unless x64ArchFiles names them. Intel Macs use the
//    WebAssembly speech path instead (already the case for the DMG; see apps/desktop/CLAUDE.md, voice pipeline).
//  - The speech models are built in (Contents/Resources/models), never downloaded: Guideline 2.4.5(iv). They come
//    from scripts/fetch-store-models.mts (pinned SHA-256) into build/models. A signed build refuses to start unless
//    every file in build/models/manifest.json is there at its size; pack:mas includes them only if present.
const { existsSync, readFileSync, statSync } = require('node:fs');
const { join } = require('node:path');
const pkg = require('../package.json');
const { build } = pkg;

const localFile = join(__dirname, 'mas.local.json');
const local = existsSync(localFile) ? JSON.parse(readFileSync(localFile, 'utf8')) : {};
const setting = (name) => {
  const v = process.env[name] ?? local[name];
  return typeof v === 'string' && v.trim() ? v.trim() : undefined;
};

const unsigned = setting('CLASSMATE_MAS_UNSIGNED') === '1';
const identity = setting('CLASSMATE_MAS_IDENTITY');
const devIdentity = setting('CLASSMATE_MAS_DEV_IDENTITY');
const profile = setting('CLASSMATE_MAS_PROVISIONING_PROFILE');
const devProfile = setting('CLASSMATE_MAS_DEV_PROVISIONING_PROFILE');
const teamId = setting('CLASSMATE_TEAM_ID');

if (teamId && !/^[A-Z0-9]{10}$/.test(teamId)) throw new Error(`CLASSMATE_TEAM_ID should be your 10-character Apple Team ID, got "${teamId}".`);

// Fail before a long build, not after it: a signed MAS build without its profile can't launch (development) or be
// uploaded (distribution). Only checked where signing can happen (a Mac) and when signing wasn't switched off.
const args = process.argv.join(' ');
const wantsDev = /\bmas-dev\b/.test(args);
const wantsStore = !wantsDev; // this config only builds for the App Store (its default target is mas)
if (process.platform === 'darwin' && !unsigned) {
  const need = wantsDev ? ['CLASSMATE_MAS_DEV_PROVISIONING_PROFILE', devProfile] : wantsStore ? ['CLASSMATE_MAS_PROVISIONING_PROFILE', profile] : null;
  if (need && !need[1]) throw new Error(`${need[0]} is not set. Point it at your provisioning profile (see docs/MAC_APP_STORE.md), or set CLASSMATE_MAS_UNSIGNED=1 to only inspect the layout.`);
  if (need && !existsSync(need[1])) throw new Error(`${need[0]} points at ${need[1]}, which doesn't exist.`);
}

// The built-in speech models (src/shared/storeModels.ts). Hashes were checked when they were fetched; here, that
// nothing is missing or truncated since.
const modelsDir = join(__dirname, 'models');
function modelsProblem() {
  const m = join(modelsDir, 'manifest.json');
  if (!existsSync(m)) return 'build/models/manifest.json is missing';
  const { files } = JSON.parse(readFileSync(m, 'utf8'));
  const bad = files.find((f) => !existsSync(join(modelsDir, f.dest)) || statSync(join(modelsDir, f.dest)).size !== f.size);
  return bad ? `build/models/${bad.dest} is missing or the wrong size` : null;
}
const modelsHere = existsSync(join(modelsDir, 'manifest.json'));
if (!unsigned) {
  const problem = modelsProblem();
  if (problem) throw new Error(`${problem}. Run: node scripts/fetch-store-models.mts (dist:mas and dist:mas:dev do this first).`);
}

module.exports = {
  ...build,
  extraMetadata: { ...(build.extraMetadata ?? {}), classmateDistribution: 'mas' },
  mac: {
    ...build.mac,
    // Building with this config means building for the App Store, even if a target is left off the command line.
    target: [{ target: 'mas', arch: ['universal'] }],
    extendInfo: { ...build.mac.extendInfo, ...(teamId ? { ElectronTeamID: teamId } : {}) },
    x64ArchFiles: '**/onnxruntime-node/bin/napi-v6/darwin/arm64/*',
    ...(unsigned ? { identity: null } : {}),
  },
  mas: {
    type: 'distribution',
    hardenedRuntime: false,
    entitlements: 'build/entitlements.mas.plist',
    entitlementsInherit: 'build/entitlements.mas.inherit.plist',
    entitlementsLoginHelper: 'build/entitlements.mas.loginhelper.plist',
    artifactName: 'Classmate-mas-${arch}.${ext}',
    ...(modelsHere ? { extraResources: [{ from: 'build/models', to: 'models', filter: ['**/*', '!manifest.json', '!**/*.part'] }] } : {}),
    ...(unsigned ? { identity: null } : identity ? { identity } : {}),
    ...(profile ? { provisioningProfile: profile } : {}),
  },
  masDev: {
    ...(unsigned ? { identity: null } : devIdentity ? { identity: devIdentity } : {}),
    ...(devProfile ? { provisioningProfile: devProfile } : {}),
  },
};
