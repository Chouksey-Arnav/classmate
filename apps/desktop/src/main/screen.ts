// Screenshots for Learn ("look at my screen") and for the agent. Primary display only in v1.
// Classmate's own floating windows use setContentProtection, so they never appear in what the model sees.

import { desktopCapturer, screen } from 'electron';
import { fitScreenshot } from '../shared/agentPolicy.ts';
import type { Point } from './hands/index.ts';

export type Shot = { base64: string; mediaType: 'image/jpeg'; width: number; height: number; scale: number; scaleFactor: number };

export async function captureScreen(longEdge: number): Promise<Shot> {
  const d = screen.getPrimaryDisplay();
  const sf = d.scaleFactor || 1;
  const phys = { width: Math.round(d.size.width * sf), height: Math.round(d.size.height * sf) };
  const sources = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: phys });
  const src = sources.find((s) => s.display_id === String(d.id)) ?? sources[0];
  if (!src || src.thumbnail.isEmpty()) {
    throw new Error(
      process.platform === 'darwin'
        ? 'Classmate can’t see your screen yet. Turn on System Settings → Privacy & Security → Screen & System Audio Recording → Classmate. Already on? Quit Classmate and open it again: macOS only applies it after a restart.'
        : 'Classmate couldn’t capture the screen.',
    );
  }
  const real = src.thumbnail.getSize();
  const fit = fitScreenshot(real.width, real.height, longEdge);
  const img = fit.scale < 1 ? src.thumbnail.resize({ width: fit.width, height: fit.height, quality: 'good' }) : src.thumbnail;
  // fit.scale maps physical pixels → screenshot pixels; physical = DIP × (real.width / DIP width).
  const physPerDip = real.width / d.size.width;
  return { base64: img.toJPEG(82).toString('base64'), mediaType: 'image/jpeg', width: fit.width, height: fit.height, scale: fit.scale, scaleFactor: physPerDip };
}

/** A point Claude picked on the screenshot → where the OS helper should put the pointer. */
export function shotToPointer(p: [number, number], shot: Pick<Shot, 'scale' | 'scaleFactor'>): Point {
  const d = screen.getPrimaryDisplay();
  const dip = { x: d.bounds.x + p[0] / shot.scale / shot.scaleFactor, y: d.bounds.y + p[1] / shot.scale / shot.scaleFactor };
  if (process.platform === 'darwin') return dip; // CoreGraphics takes points
  if (process.platform === 'win32') return screen.dipToScreenPoint(dip); // SendInput takes physical pixels
  return { x: Math.round(dip.x * shot.scaleFactor), y: Math.round(dip.y * shot.scaleFactor) };
}

/** Where the pointer is, in screenshot pixels (for cursor_position). */
export function pointerToShot(p: Point, shot: Pick<Shot, 'scale' | 'scaleFactor'>): [number, number] {
  const d = screen.getPrimaryDisplay();
  const dip = process.platform === 'win32' ? screen.screenToDipPoint(p) : process.platform === 'darwin' ? p : { x: p.x / shot.scaleFactor, y: p.y / shot.scaleFactor };
  return [Math.round((dip.x - d.bounds.x) * shot.scaleFactor * shot.scale), Math.round((dip.y - d.bounds.y) * shot.scaleFactor * shot.scale)];
}
