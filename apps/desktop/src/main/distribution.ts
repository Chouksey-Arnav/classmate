// Which copy of Classmate is running: the direct download or the Mac App Store build. Rules live in
// shared/distribution.ts (pure, tested); this file only reads the facts: Electron's `process.mas` (true in Electron's
// MAS build, which is the only build that can run in the App Sandbox) and the `classmateDistribution` stamp that
// build/mas.cjs writes into the packaged package.json. Either one says MAS → MAS. Read once, then cached.
// No electron import: hands/mac.ts, hands/page.ts and modTaps.ts read this, and scripts/hands-smoke.mts +
// taps-smoke.mts load those in plain Node on CI (desktop-hands.yml), where there's no electron package.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { capabilities, capability, channelFrom, mayTry, type Capability, type Channel } from '../shared/distribution.ts';

let cached: Channel | null = null;

/** The stamp in the packaged package.json. Packaged, app.getAppPath() is resources/app.asar (Electron's fs reads
 *  inside it). In dev the project's package.json has no stamp, and plain Node has no resourcesPath: both → direct. */
function stamped(): string | undefined {
  const res = (process as NodeJS.Process & { resourcesPath?: string }).resourcesPath;
  if (!res) return undefined;
  for (const dir of ['app.asar', 'app']) {
    try {
      const pkg = JSON.parse(readFileSync(join(res, dir, 'package.json'), 'utf8')) as { classmateDistribution?: string };
      return pkg.classmateDistribution;
    } catch {
      /* not this layout: try the next */
    }
  }
  return undefined;
}

export function channel(): Channel {
  cached ??= channelFrom({ mas: (process as NodeJS.Process & { mas?: boolean }).mas, stamped: stamped(), env: process.env.CLASSMATE_DISTRIBUTION });
  return cached;
}
export const isMas = () => channel() === 'mas';
/** May this copy try it at all? (false = Apple forbids it here: say why instead of trying) */
export const can = (cap: Capability) => mayTry(channel(), cap);
export const capabilityOf = (cap: Capability) => capability(channel(), cap);
/** For the renderer (IPC app:distribution). */
export const distributionInfo = () => ({ channel: channel(), capabilities: capabilities(channel()) });
