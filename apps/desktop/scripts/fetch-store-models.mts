// Puts the Mac App Store copy's built-in speech models into build/models (git-ignored), from the pinned list in
// src/shared/storeModels.ts. Every file is checked against its SHA-256; a mismatch deletes it and fails the build.
// Files already there with the right hash are kept, so a second run is quick. Writes build/models/manifest.json,
// which build/mas.cjs checks before a signed App Store build.
//   node scripts/fetch-store-models.mts
import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream, existsSync, mkdirSync, renameSync, unlinkSync, writeFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { safeStoreFile, storeModelFiles } from '../src/shared/storeModels.ts';

const root = resolve(import.meta.dirname, '../build/models');

const sha = (file: string) =>
  new Promise<string>((ok, no) => {
    const h = createHash('sha256');
    createReadStream(file).on('data', (c) => h.update(c)).on('end', () => ok(h.digest('hex'))).on('error', no);
  });

const manifest: { dest: string; size: number; sha256: string }[] = [];
for (const f of storeModelFiles()) {
  if (!safeStoreFile(f)) throw new Error(`Refusing an unpinned model entry: ${f.dest}`);
  const dest = join(root, f.dest);
  if (!(existsSync(dest) && (await sha(dest)) === f.sha256)) {
    mkdirSync(dirname(dest), { recursive: true });
    process.stdout.write(`downloading ${f.dest} … `);
    const res = await fetch(f.url);
    if (!res.ok || !res.body) throw new Error(`${f.dest}: HTTP ${res.status}`);
    const tmp = `${dest}.part`;
    await pipeline(Readable.fromWeb(res.body as import('node:stream/web').ReadableStream), createWriteStream(tmp));
    const got = await sha(tmp);
    if (got !== f.sha256) {
      unlinkSync(tmp);
      throw new Error(`${f.dest}: SHA-256 ${got} is not the pinned ${f.sha256}. Deleted it.`);
    }
    renameSync(tmp, dest);
    console.log('ok');
  }
  const size = statSync(dest).size;
  if (f.size !== undefined && size !== f.size) throw new Error(`${f.dest}: ${size} bytes, pinned ${f.size}`);
  manifest.push({ dest: f.dest, size, sha256: f.sha256 });
}
writeFileSync(join(root, 'manifest.json'), `${JSON.stringify({ files: manifest }, null, 2)}\n`);
console.log(`${manifest.length} files, ${Math.round(manifest.reduce((n, f) => n + f.size, 0) / 1e6)} MB in build/models`);
