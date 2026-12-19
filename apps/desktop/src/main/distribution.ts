// Which copy of Classmate is running: the direct download or the Mac App Store build. Rules live in
// shared/distribution.ts (pure, tested); this file only reads the facts: Electron's `process.mas` (true in Electron's
// MAS build, which is the only build that can run in the App Sandbox) and the `classmateDistribution` stamp that
// build/mas.cjs writes into the packaged package.json. Either one says MAS → MAS. Read once, then cached.
import { app } from 'electron';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { capabilities, capability, channelFrom, mayTry, type Capability, type Channel } from '../shared/distribution.ts';

let cached: Channel | null = null;

function stamped(): string | undefined {
  try {
    const pkg = JSON.parse(readFileSync(join(app.getAppPath(), 'package.json'), 'utf8')) as { classmateDistribution?: string };
    return pkg.classmateDistribution;
  } catch {
    return undefined;
  }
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
