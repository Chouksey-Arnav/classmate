// Runs after electron-builder lays out the app, before the installer is made. Windows only: onnxruntime-node ships
// its native speech engine for both x64 and arm64 (~70 MB each). Each Windows installer is built for one chip
// (`npm run dist:win` builds them one at a time), so drop the other chip's copy. Mac builds are left alone.
const { rmSync, existsSync } = require('node:fs');
const { join } = require('node:path');
const { Arch } = require('builder-util');

module.exports = async (context) => {
  if (context.electronPlatformName !== 'win32') return;
  const keep = Arch[context.arch];
  if (keep !== 'x64' && keep !== 'arm64') return;
  const other = keep === 'x64' ? 'arm64' : 'x64';
  const dir = join(context.appOutDir, 'resources', 'app.asar.unpacked', 'node_modules', 'onnxruntime-node', 'bin', 'napi-v6', 'win32');
  if (!existsSync(join(dir, keep, 'onnxruntime_binding.node'))) throw new Error(`afterPack: no ${keep} onnxruntime binding in ${dir}`);
  rmSync(join(dir, other), { recursive: true, force: true });
  console.log(`  • afterPack: kept the ${keep} speech engine, removed ${other}`);
};
