// Ported verbatim from Chouksey-Arnav/Classmate-Animations@26a3425 src/animation/storyCut.ts. Edit there first, then re-copy.
import {
  ASSEMBLED_CENTER_SWEEP,
  ASSEMBLED_DOT,
  ASSEMBLED_LEFT_CRADLE,
  ASSEMBLED_RIGHT_CORNER,
  ASSEMBLED_WAKE_ARC,
  SplinePath,
  STORY_DURATION_MS,
} from './logoGeometry';

export interface StoryActInfo {
  index: number;
  label: string;
  title: string;
  subtitle: string;
  jumpMs: number;
}

export const DEFAULT_MAC_KEYBIND_LABEL = '⌥ ⇧ Space';

// 18.0s unhurried first-time onboarding rhythm:
// Act I   (0.0s - 4.6s):  Summon with voice or ⌥ ⇧ Space
// Act II  (4.6s - 9.4s):  Speak naturally or drop photos & notes
// Act III (9.4s - 14.4s): Guided step by step toward your own solve
// Act IV  (14.4s - 18.0s): Luminous Classmate lockup & shortcut prompt
export const STORY_ACTS: StoryActInfo[] = [
  {
    index: 0,
    label: '01 · Summon',
    title: 'Say “Hey, Classmate” or press ⌥ ⇧ Space.',
    subtitle:
      'Built for the Mac keyboard—kept clear of Fn (Wispr Flow), ⌥ Space (Granola), and Spotlight.',
    jumpMs: 2550,
  },
  {
    index: 1,
    label: '02 · Voice & Photos',
    title: 'Ask out loud. Or drop any photo.',
    subtitle:
      'Talk naturally through what you see, or upload pictures, screenshots, and notes anytime.',
    jumpMs: 7400,
  },
  {
    index: 2,
    label: '03 · Guided',
    title: 'Guides you forward—never spoils the answer.',
    subtitle:
      'Classmate talks you through the intuition step by step so you make the final solve.',
    jumpMs: 12950,
  },
  {
    index: 3,
    label: '04 · Classmate',
    title: 'Press ⌥ ⇧ Space anytime.',
    subtitle: 'Your voice-first study companion on macOS.',
    jumpMs: 16200,
  },
];

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function easeOutExpo(t: number): number {
  const x = clamp01(t);
  return x === 1 ? 1 : 1 - Math.pow(2, -10 * x);
}

function easeInOutCubic(t: number): number {
  const x = clamp01(t);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

function easeOutBackSoft(t: number): number {
  const x = clamp01(t);
  const c1 = 1.35;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
}

function quadBezierPoint(
  x0: number,
  y0: number,
  cx: number,
  cy: number,
  x1: number,
  y1: number,
  t: number
): { x: number; y: number } {
  const u = 1 - t;
  return {
    x: u * u * x0 + 2 * u * t * cx + t * t * x1,
    y: u * u * y0 + 2 * u * t * cy + t * t * y1,
  };
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

function drawAmbientGlow(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  rgbaInner: string,
  rgbaOuter: string
) {
  const grad = ctx.createRadialGradient(cx, cy, 4, cx, cy, radius);
  grad.addColorStop(0, rgbaInner);
  grad.addColorStop(1, rgbaOuter);
  ctx.save();
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawCardSpecularSheen(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  color: string
) {
  const grad = ctx.createLinearGradient(x + 18, y, x + w - 18, y);
  grad.addColorStop(0, 'rgba(255,255,255,0)');
  grad.addColorStop(0.5, color);
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.save();
  ctx.strokeStyle = grad;
  ctx.lineWidth = 1.25;
  ctx.beginPath();
  ctx.moveTo(x + 20, y + 0.75);
  ctx.lineTo(x + w - 20, y + 0.75);
  ctx.stroke();
  ctx.restore();
}

function drawSpline(
  ctx: CanvasRenderingContext2D,
  spline: SplinePath,
  color: string,
  width: number,
  opacity: number
) {
  if (opacity <= 0.01) return;
  ctx.save();
  ctx.globalAlpha *= opacity;
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(spline.start.x, spline.start.y);
  for (const seg of spline.segments) {
    ctx.bezierCurveTo(
      seg.c1.x,
      seg.c1.y,
      seg.c2.x,
      seg.c2.y,
      seg.end.x,
      seg.end.y
    );
  }
  ctx.stroke();
  ctx.restore();
}

function drawAssembledLogo(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  scale: number,
  ink: string,
  terracotta: string,
  opacity = 1
) {
  if (opacity <= 0.01) return;
  ctx.save();
  ctx.globalAlpha *= opacity;
  ctx.translate(cx, cy);
  ctx.scale(scale, scale);
  ctx.translate(-200, -130);

  drawSpline(ctx, ASSEMBLED_LEFT_CRADLE, ink, 10.8, 1);
  drawSpline(ctx, ASSEMBLED_CENTER_SWEEP, ink, 10.8, 1);
  drawSpline(ctx, ASSEMBLED_RIGHT_CORNER, ink, 10.8, 1);
  drawSpline(ctx, ASSEMBLED_WAKE_ARC, terracotta, 10.8, 1);

  ctx.fillStyle = terracotta;
  ctx.beginPath();
  ctx.arc(ASSEMBLED_DOT.x, ASSEMBLED_DOT.y, 6.15, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawRichVoiceWave(
  ctx: CanvasRenderingContext2D,
  left: number,
  centerY: number,
  width: number,
  timeMs: number,
  amplitudeScale: number,
  barCount = 23
) {
  ctx.save();

  // Flowing terracotta harmonic sine ribbon behind bars
  ctx.beginPath();
  const steps = 42;
  for (let s = 0; s <= steps; s++) {
    const u = s / steps;
    const env = Math.sin(u * Math.PI);
    const yOff =
      Math.sin(u * Math.PI * 3.5 + timeMs * 0.0065) * 9.5 * env * amplitudeScale;
    const px = left + u * width;
    const py = centerY + yOff;
    if (s === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.strokeStyle = 'rgba(232,106,66,0.48)';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  // Feathered 23-band precision spectrum bars
  for (let i = 0; i < barCount; i++) {
    const u = i / (barCount - 1);
    const env = Math.sin(u * Math.PI);
    const wave =
      0.28 +
      0.72 * Math.abs(Math.sin(timeMs * 0.0058 + i * 0.54)) * env;
    const h = Math.max(3, wave * 24 * amplitudeScale);
    const x = left + u * width;
    const isCenter = Math.abs(u - 0.5) < 0.24;
    ctx.fillStyle = isCenter ? '#FF7D52' : 'rgba(243,244,246,0.82)';
    drawRoundedRectPath(ctx, x - 1.25, centerY - h / 2, 2.5, h, 1.25);
    ctx.fill();
  }

  ctx.restore();
}

function drawMacKeycap(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  label: string,
  pressAmount: number,
  darkMode: boolean,
  terracotta: string
) {
  const pressY = pressAmount * 3;
  const pressed = pressAmount > 0.25;
  ctx.save();

  if (pressed) {
    drawAmbientGlow(
      ctx,
      x + w / 2,
      y + h / 2,
      Math.max(w, h) * 0.8,
      darkMode ? 'rgba(232,106,66,0.22)' : 'rgba(216,90,52,0.16)',
      'rgba(216,90,52,0)'
    );
  }

  // Tactile base lip
  drawRoundedRectPath(ctx, x, y + 4, w, h, 10);
  ctx.fillStyle = darkMode ? '#040507' : 'rgba(30,34,38,0.16)';
  ctx.fill();

  // Keycap body
  drawRoundedRectPath(ctx, x, y + pressY, w, h, 10);
  ctx.fillStyle = pressed
    ? darkMode
      ? '#2B1915'
      : '#FFF0EA'
    : darkMode
    ? '#191E29'
    : '#FFFFFF';
  ctx.fill();

  ctx.strokeStyle = pressed
    ? terracotta
    : darkMode
    ? 'rgba(255,255,255,0.18)'
    : 'rgba(30,34,38,0.18)';
  ctx.lineWidth = pressed ? 1.8 : 1.15;
  ctx.stroke();

  ctx.font = '600 13.5px "IBM Plex Mono", "DM Sans", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = pressed
    ? terracotta
    : darkMode
    ? '#F3F4F6'
    : '#1E2226';
  ctx.fillText(label, x + w / 2, y + pressY + h / 2 + 4.5);

  ctx.restore();
}

function drawMicroSparks(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  progress: number,
  colorA: string,
  colorB: string
) {
  if (progress <= 0.01 || progress >= 0.99) return;
  const count = 8;
  const alpha = Math.sin(progress * Math.PI);
  ctx.save();
  ctx.globalAlpha *= alpha * 0.85;
  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2 + 0.22;
    const dist = lerp(16, 46, easeOutExpo(progress));
    const px = cx + Math.cos(angle) * dist;
    const py = cy + Math.sin(angle) * dist;
    const r = lerp(2.8, 0.8, progress);
    ctx.fillStyle = i % 2 === 0 ? colorA : colorB;
    ctx.beginPath();
    ctx.arc(px, py, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

export function getStoryActIndex(timeMs: number): number {
  if (timeMs < 4600) return 0;
  if (timeMs < 9400) return 1;
  if (timeMs < 14400) return 2;
  return 3;
}

/**
 * Unhurried, luminous 18.0s 16:9 first-time onboarding story.
 * Gives new students spacious breathing room to absorb:
 * 1) Say "Hey, Classmate" or press ⌥ ⇧ Space (conflict-free Mac default)
 * 2) Speak naturally or upload photos/notes
 * 3) Guided step-by-step intuition toward solving it yourself
 */
export function renderStoryCutFrame(
  ctx: CanvasRenderingContext2D,
  canvasWidth: number,
  canvasHeight: number,
  rawTimeMs: number,
  darkMode: boolean
) {
  const t = Math.max(0, Math.min(STORY_DURATION_MS, rawTimeMs));
  const W = 960;
  const H = 540;

  const bg = darkMode ? '#090A0E' : '#FBFBF9';
  const cardBg = darkMode ? '#121620' : '#FFFFFF';
  const softBg = darkMode ? '#171C28' : '#F4F3EF';
  const border = darkMode ? 'rgba(255,255,255,0.12)' : 'rgba(30,34,38,0.09)';
  const ink = darkMode ? '#F3F4F6' : '#1E2226';
  const muted = darkMode ? '#9CA3AF' : '#5B626B';
  const terracotta = darkMode ? '#E86A42' : '#D85A34';
  const emerald = darkMode ? '#34D399' : '#059669';

  ctx.save();
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, canvasWidth, canvasHeight);

  const s = Math.min(canvasWidth / W, canvasHeight / H);
  ctx.translate((canvasWidth - W * s) / 2, (canvasHeight - H * s) / 2);
  ctx.scale(s, s);

  // Subtle architectural dot grid
  ctx.fillStyle = darkMode ? 'rgba(255,255,255,0.032)' : 'rgba(30,34,38,0.04)';
  for (let gx = 48; gx < W; gx += 48) {
    for (let gy = 48; gy < H; gy += 48) {
      ctx.fillRect(gx - 0.75, gy - 0.75, 1.5, 1.5);
    }
  }

  // Soft living ambient stage aura
  const auraDriftX = W / 2 + Math.sin(t * 0.0008) * 34;
  drawAmbientGlow(
    ctx,
    auraDriftX,
    220,
    300,
    darkMode ? 'rgba(232,106,66,0.14)' : 'rgba(216,90,52,0.09)',
    'rgba(216,90,52,0)'
  );

  const actIdx = getStoryActIndex(t);
  const act = STORY_ACTS[actIdx];

  // Top editorial chrome
  ctx.save();
  ctx.font = '500 12px "IBM Plex Mono", monospace';
  ctx.textAlign = 'left';
  ctx.fillStyle = terracotta;
  ctx.fillText(act.label, 48, 40);

  ctx.textAlign = 'right';
  ctx.fillStyle = muted;
  ctx.fillText(
    `${(t / 1000).toFixed(1)}s / ${(STORY_DURATION_MS / 1000).toFixed(1)}s`,
    W - 48,
    40
  );
  ctx.restore();

  // =========================================================================
  // ACT I (0 .. 4600ms): Summon Anywhere — Voice + Conflict-Free Mac Shortcut
  // =========================================================================
  if (t < 4600) {
    const logoIn = easeOutExpo(t / 680);
    const dissolveT = clamp01((t - 760) / 560);
    const dissolveEase = easeInOutCubic(dissolveT);
    const cardsIn = easeOutBackSoft(clamp01((t - 1420) / 620));
    const pressWave =
      t >= 2350 && t <= 3250 ? Math.sin(((t - 2350) / 900) * Math.PI) : 0;
    const exitT = clamp01((t - 4180) / 420);
    const actAlpha = 1 - easeInOutCubic(exitT);

    ctx.save();
    ctx.globalAlpha = actAlpha;

    // 5-stroke mark breathing in before 560ms optical dissolve
    if (dissolveT < 0.98) {
      drawAmbientGlow(
        ctx,
        W / 2,
        158,
        130,
        darkMode ? 'rgba(232,106,66,0.2)' : 'rgba(216,90,52,0.14)',
        'rgba(216,90,52,0)'
      );
      ctx.save();
      ctx.translate(W / 2, 158);
      ctx.scale(lerp(1, 1.68, dissolveEase), lerp(1, 0.34, dissolveEase));
      ctx.translate(-W / 2, -158);
      drawAssembledLogo(
        ctx,
        W / 2,
        158,
        lerp(0.84, 0.98, logoIn),
        ink,
        terracotta,
        (1 - dissolveEase) * logoIn
      );
      ctx.restore();
    }

    // Matte-obsidian voice instrument capsule blooming out of the dissolve
    if (dissolveT > 0.08) {
      const capAppear = easeOutExpo((dissolveT - 0.08) / 0.85);
      const capW = lerp(116, 384, capAppear);
      const capH = 56;
      const capX = W / 2 - capW / 2;
      const capY = 130;

      // Dual acoustic ripple rings
      if (t > 800 && t < 2000) {
        [0, 260].forEach((delay) => {
          const ripT = clamp01((t - 800 - delay) / 900);
          if (ripT > 0 && ripT < 1) {
            ctx.save();
            ctx.strokeStyle = terracotta;
            ctx.lineWidth = 1.8;
            ctx.globalAlpha *= (1 - ripT) * 0.45;
            drawRoundedRectPath(
              ctx,
              capX - ripT * 32,
              capY - ripT * 14,
              capW + ripT * 64,
              capH + ripT * 28,
              28 + ripT * 12
            );
            ctx.stroke();
            ctx.restore();
          }
        });
      }

      ctx.save();
      ctx.globalAlpha *= capAppear;
      ctx.shadowColor = darkMode
        ? 'rgba(0,0,0,0.6)'
        : 'rgba(17,19,24,0.22)';
      ctx.shadowBlur = 28;
      ctx.shadowOffsetY = 12;
      drawRoundedRectPath(ctx, capX, capY, capW, capH, 28);
      ctx.fillStyle = '#111318';
      ctx.fill();
      ctx.shadowColor = 'transparent';
      ctx.strokeStyle = 'rgba(232,106,66,0.34)';
      ctx.lineWidth = 1.25;
      ctx.stroke();

      drawCardSpecularSheen(ctx, capX, capY, capW, 'rgba(232,106,66,0.55)');
      drawRichVoiceWave(ctx, capX + 26, capY + capH / 2, 106, t, capAppear, 21);

      if (capW > 240) {
        const txtOp = clamp01((capW - 240) / 130);
        ctx.save();
        ctx.globalAlpha *= txtOp;
        ctx.font = '500 14.5px "DM Sans", sans-serif';
        ctx.fillStyle = '#F3F4F6';
        ctx.textAlign = 'left';
        ctx.fillText('“Hey, Classmate…”', capX + 152, capY + capH / 2 + 5);
        ctx.restore();
      }
      ctx.restore();
    }

    // Two spacious, tactile Summon Cards
    if (t > 1420) {
      const yBase = 234 + (1 - cardsIn) * 14;
      ctx.save();
      ctx.globalAlpha *= clamp01((t - 1420) / 380);

      // Left Card: Speak naturally
      ctx.shadowColor = darkMode
        ? 'rgba(0,0,0,0.45)'
        : 'rgba(17,19,24,0.08)';
      ctx.shadowBlur = 24;
      ctx.shadowOffsetY = 10;
      drawRoundedRectPath(ctx, 130, yBase, 310, 158, 18);
      ctx.fillStyle = cardBg;
      ctx.fill();
      ctx.shadowColor = 'transparent';
      ctx.strokeStyle = border;
      ctx.lineWidth = 1.25;
      ctx.stroke();
      drawCardSpecularSheen(
        ctx,
        130,
        yBase,
        310,
        darkMode ? 'rgba(255,255,255,0.18)' : 'rgba(255,255,255,0.9)'
      );

      ctx.font = '500 11.5px "IBM Plex Mono", monospace';
      ctx.textAlign = 'left';
      ctx.fillStyle = terracotta;
      ctx.fillText('01 · Speak Aloud', 158, yBase + 34);

      ctx.font = '700 22px "Plus Jakarta Sans", sans-serif';
      ctx.fillStyle = ink;
      ctx.fillText('“Hey, Classmate”', 158, yBase + 76);

      ctx.font = '400 13.5px "DM Sans", sans-serif';
      ctx.fillStyle = muted;
      ctx.fillText('Summon hands-free from any app,', 158, yBase + 112);
      ctx.fillText('PDF, or study page.', 158, yBase + 132);

      // Center OR badge
      ctx.font = '600 11.5px "IBM Plex Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = muted;
      ctx.fillText('OR', W / 2, yBase + 84);

      // Right Card: Default Mac Keybind (with tactile press shockwave)
      const rightScale = 1 + pressWave * 0.015;
      ctx.save();
      ctx.translate(520 + 155, yBase + 79);
      ctx.scale(rightScale, rightScale);
      ctx.translate(-(520 + 155), -(yBase + 79));

      ctx.shadowColor = darkMode
        ? 'rgba(0,0,0,0.45)'
        : 'rgba(17,19,24,0.08)';
      ctx.shadowBlur = 24;
      ctx.shadowOffsetY = 10;
      drawRoundedRectPath(ctx, 520, yBase, 310, 158, 18);
      ctx.fillStyle = cardBg;
      ctx.fill();
      ctx.shadowColor = 'transparent';
      ctx.strokeStyle = pressWave > 0.25 ? terracotta : border;
      ctx.lineWidth = pressWave > 0.25 ? 1.7 : 1.25;
      ctx.stroke();
      drawCardSpecularSheen(
        ctx,
        520,
        yBase,
        310,
        pressWave > 0.25
          ? 'rgba(232,106,66,0.55)'
          : darkMode
          ? 'rgba(255,255,255,0.18)'
          : 'rgba(255,255,255,0.9)'
      );

      ctx.font = '500 11.5px "IBM Plex Mono", monospace';
      ctx.textAlign = 'left';
      ctx.fillStyle = terracotta;
      ctx.fillText('02 · Default Mac Keybind', 548, yBase + 34);

      drawMacKeycap(ctx, 548, yBase + 54, 48, 42, '⌥', pressWave, darkMode, terracotta);
      drawMacKeycap(ctx, 606, yBase + 54, 48, 42, '⇧', pressWave, darkMode, terracotta);
      drawMacKeycap(
        ctx,
        664,
        yBase + 54,
        138,
        42,
        'Space',
        pressWave,
        darkMode,
        terracotta
      );

      ctx.font = '400 12.5px "DM Sans", sans-serif';
      ctx.fillStyle = muted;
      ctx.fillText('Clear of Wispr Flow (Fn) and', 548, yBase + 122);
      ctx.fillText('Granola (⌥ Space) shortcuts.', 548, yBase + 140);
      ctx.restore();

      ctx.restore();
    }

    ctx.restore();
  }

  // =========================================================================
  // ACT II (4600 .. 9400ms): Speak Naturally OR Drop Any Photo / Notes
  // =========================================================================
  if (t >= 4600 && t < 9400) {
    const local = t - 4600; // 0 .. 4800ms
    const leftPop = easeOutBackSoft(clamp01(local / 580));
    const rightPop = easeOutBackSoft(clamp01((local - 520) / 580));
    const linkT = easeOutExpo((local - 1150) / 720);
    const photoAttached = local >= 1580;
    const pulseLoop = ((local - 1350) / 1450) % 1;
    const exitT = clamp01((local - 4380) / 420);
    const alpha = 1 - easeInOutCubic(exitT);

    ctx.save();
    ctx.globalAlpha = alpha;

    const leftX = 124;
    const cardW = 332;
    const cardH = 196;
    const lCardY = 98 + (1 - leftPop) * 14;

    // 1) Left Voice Input Card
    ctx.save();
    ctx.globalAlpha *= clamp01(local / 360);
    ctx.shadowColor = darkMode
      ? 'rgba(0,0,0,0.45)'
      : 'rgba(17,19,24,0.08)';
    ctx.shadowBlur = 24;
    ctx.shadowOffsetY = 10;
    drawRoundedRectPath(ctx, leftX, lCardY, cardW, cardH, 18);
    ctx.fillStyle = cardBg;
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.strokeStyle = border;
    ctx.lineWidth = 1.25;
    ctx.stroke();
    drawCardSpecularSheen(
      ctx,
      leftX,
      lCardY,
      cardW,
      darkMode ? 'rgba(255,255,255,0.18)' : 'rgba(255,255,255,0.9)'
    );

    ctx.font = '500 11.5px "IBM Plex Mono", monospace';
    ctx.textAlign = 'left';
    ctx.fillStyle = terracotta;
    ctx.fillText('Voice First', leftX + 26, lCardY + 34);

    // Embedded living obsidian voice bar
    drawRoundedRectPath(ctx, leftX + 24, lCardY + 54, 284, 52, 26);
    ctx.fillStyle = '#111318';
    ctx.fill();
    ctx.strokeStyle = 'rgba(232,106,66,0.28)';
    ctx.lineWidth = 1.1;
    ctx.stroke();
    drawRichVoiceWave(ctx, leftX + 46, lCardY + 80, 96, t, 1, 19);

    ctx.font = '500 13px "DM Sans", sans-serif';
    ctx.fillStyle = '#F3F4F6';
    ctx.fillText('“Walk me through this”', leftX + 156, lCardY + 85);

    ctx.font = '400 14px "DM Sans", sans-serif';
    ctx.fillStyle = muted;
    ctx.fillText('Talk out loud naturally like you', leftX + 26, lCardY + 140);
    ctx.fillText('would with a study partner.', leftX + 26, lCardY + 162);
    ctx.restore();

    // 2) Right Upload Photo / Screenshot Card
    if (local > 520) {
      const rightX = W - 124 - cardW;
      const rCardY = 98 + (1 - rightPop) * 14;
      ctx.save();
      ctx.globalAlpha *= clamp01((local - 520) / 380);
      ctx.shadowColor = darkMode
        ? 'rgba(0,0,0,0.45)'
        : 'rgba(17,19,24,0.08)';
      ctx.shadowBlur = 24;
      ctx.shadowOffsetY = 10;
      drawRoundedRectPath(ctx, rightX, rCardY, cardW, cardH, 18);
      ctx.fillStyle = cardBg;
      ctx.fill();
      ctx.shadowColor = 'transparent';
      ctx.strokeStyle = photoAttached
        ? darkMode
          ? 'rgba(232,106,66,0.35)'
          : 'rgba(216,90,52,0.28)'
        : border;
      ctx.lineWidth = 1.25;
      ctx.stroke();
      drawCardSpecularSheen(
        ctx,
        rightX,
        rCardY,
        cardW,
        darkMode ? 'rgba(255,255,255,0.18)' : 'rgba(255,255,255,0.9)'
      );

      ctx.font = '500 11.5px "IBM Plex Mono", monospace';
      ctx.textAlign = 'left';
      ctx.fillStyle = terracotta;
      ctx.fillText('Photos · Screenshots · Notes', rightX + 26, rCardY + 34);

      // Interactive-feel drop chip that lights up cleanly when photo settles
      const snapScale = photoAttached
        ? lerp(0.96, 1, easeOutBackSoft(clamp01((local - 1580) / 380)))
        : 0.96;
      ctx.save();
      ctx.translate(rightX + 24 + 142, rCardY + 54 + 26);
      ctx.scale(snapScale, snapScale);
      ctx.translate(-(rightX + 24 + 142), -(rCardY + 54 + 26));

      drawRoundedRectPath(ctx, rightX + 24, rCardY + 54, 284, 54, 14);
      ctx.fillStyle = softBg;
      ctx.fill();
      ctx.strokeStyle = photoAttached ? terracotta : border;
      ctx.lineWidth = photoAttached ? 1.4 : 1;
      ctx.stroke();

      // Crisp picture thumbnail icon
      drawRoundedRectPath(ctx, rightX + 38, rCardY + 66, 32, 30, 7);
      ctx.fillStyle = cardBg;
      ctx.fill();
      ctx.strokeStyle = terracotta;
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(rightX + 49, rCardY + 76, 3.2, 0, Math.PI * 2);
      ctx.fillStyle = terracotta;
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(rightX + 43, rCardY + 90);
      ctx.lineTo(rightX + 54, rCardY + 80);
      ctx.lineTo(rightX + 65, rCardY + 90);
      ctx.strokeStyle = ink;
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.font = '500 13.5px "DM Sans", sans-serif';
      ctx.fillStyle = ink;
      ctx.fillText('Page snapshot attached', rightX + 82, rCardY + 79);

      ctx.font = '500 11px "IBM Plex Mono", monospace';
      ctx.fillStyle = photoAttached ? emerald : muted;
      ctx.fillText(
        photoAttached ? '● Ready with your question' : 'Drop image or screenshot',
        rightX + 82,
        rCardY + 97
      );
      ctx.restore();

      ctx.font = '400 14px "DM Sans", sans-serif';
      ctx.fillStyle = muted;
      ctx.fillText('Upload a photo of your notes so', rightX + 26, rCardY + 140);
      ctx.fillText('Classmate sees every detail.', rightX + 26, rCardY + 162);
      ctx.restore();
    }

    // 3) Glowing Curved Guide Paths + Traveling Energy Beads
    if (linkT > 0.02) {
      const startLX = leftX + cardW / 2;
      const startRX = W - 124 - cardW / 2;
      const startY = 294;
      const destLX = W / 2 - 148;
      const destRX = W / 2 + 148;
      const destY = 352;

      ctx.save();
      ctx.strokeStyle = terracotta;
      ctx.lineWidth = 2;
      ctx.globalAlpha *= linkT * 0.72;

      ctx.beginPath();
      ctx.moveTo(startLX, startY);
      ctx.quadraticCurveTo(startLX, destY, lerp(startLX, destLX, linkT), destY);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(startRX, startY);
      ctx.quadraticCurveTo(startRX, destY, lerp(startRX, destRX, linkT), destY);
      ctx.stroke();

      // Traveling energy beads along both paths
      if (local > 1350) {
        const ptL = quadBezierPoint(
          startLX,
          startY,
          startLX,
          destY,
          destLX,
          destY,
          pulseLoop
        );
        const ptR = quadBezierPoint(
          startRX,
          startY,
          startRX,
          destY,
          destRX,
          destY,
          pulseLoop
        );
        [ptL, ptR].forEach((pt) => {
          drawAmbientGlow(
            ctx,
            pt.x,
            pt.y,
            14,
            'rgba(232,106,66,0.55)',
            'rgba(232,106,66,0)'
          );
          ctx.fillStyle = '#FF8A65';
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, 4, 0, Math.PI * 2);
          ctx.fill();
        });
      }
      ctx.restore();
    }

    // 4) Unified Destination Pill
    const pillPop = easeOutBackSoft(clamp01((local - 1080) / 520));
    if (local > 1080) {
      const pillW = 316;
      const pillH = 52;
      const px = W / 2 - pillW / 2;
      const py = 326 + (1 - pillPop) * 8;

      ctx.save();
      ctx.globalAlpha *= clamp01((local - 1080) / 360);
      drawAmbientGlow(
        ctx,
        W / 2,
        py + pillH / 2,
        150,
        darkMode ? 'rgba(232,106,66,0.22)' : 'rgba(216,90,52,0.14)',
        'rgba(216,90,52,0)'
      );
      drawRoundedRectPath(ctx, px, py, pillW, pillH, 26);
      ctx.fillStyle = '#111318';
      ctx.fill();
      ctx.strokeStyle = 'rgba(232,106,66,0.38)';
      ctx.lineWidth = 1.25;
      ctx.stroke();

      drawAssembledLogo(ctx, px + 44, py + pillH / 2, 0.27, '#F3F4F6', terracotta, 1);

      ctx.font = '500 14px "DM Sans", sans-serif';
      ctx.textAlign = 'left';
      ctx.fillStyle = '#F3F4F6';
      ctx.fillText('Classmate understands your page', px + 76, py + 31);
      ctx.restore();
    }

    ctx.restore();
  }

  // =========================================================================
  // ACT III (9400 .. 14400ms): Guided Stepping Stones -> You Solve & Seal
  // =========================================================================
  if (t >= 9400 && t < 14400) {
    const local = t - 9400; // 0 .. 5000ms
    const frameIn = easeOutExpo(local / 460);
    const step1T = easeOutBackSoft(clamp01((local - 240) / 520));
    const step2T = easeOutBackSoft(clamp01((local - 1150) / 520));
    const pauseBeacon =
      local >= 1500 && local < 2850
        ? 0.5 + 0.5 * Math.sin((local - 1500) * 0.008)
        : 0;
    const solved = local >= 2850;
    const solvePop = solved ? easeOutBackSoft(clamp01((local - 2850) / 560)) : 0;
    const sparkProg = solved ? clamp01((local - 2950) / 900) : 0;
    const exitT = clamp01((local - 4550) / 450);
    const alpha = frameIn * (1 - easeInOutCubic(exitT));

    ctx.save();
    ctx.globalAlpha = alpha;

    // Main stage card
    ctx.shadowColor = darkMode
      ? 'rgba(0,0,0,0.5)'
      : 'rgba(17,19,24,0.09)';
    ctx.shadowBlur = 28;
    ctx.shadowOffsetY = 12;
    drawRoundedRectPath(ctx, 108, 104, 744, 276, 20);
    ctx.fillStyle = cardBg;
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.strokeStyle = border;
    ctx.lineWidth = 1.25;
    ctx.stroke();
    drawCardSpecularSheen(
      ctx,
      108,
      104,
      744,
      darkMode ? 'rgba(255,255,255,0.18)' : 'rgba(255,255,255,0.9)'
    );

    ctx.font = '500 12px "IBM Plex Mono", monospace';
    ctx.textAlign = 'left';
    ctx.fillStyle = muted;
    ctx.fillText('Guided Learning Flow', 146, 146);

    ctx.textAlign = 'right';
    ctx.fillStyle = solved ? emerald : terracotta;
    ctx.fillText(
      solved
        ? '● Verified & Sealed by Classmate'
        : local >= 1250
        ? '● Guardrail Active · Holds Answer'
        : '● Voice Session Active',
      814,
      146
    );

    const cols = [
      {
        x: 146,
        badge: '01 · Listen',
        title: 'Understands your goal',
        line1: 'Reads your question',
        line2: 'by voice or photo.',
        appear: clamp01((local - 240) / 380),
        pop: step1T,
        activeAccent: terracotta,
        glow: false,
        isFinal: false,
      },
      {
        x: 376,
        badge: '02 · Guide',
        title: 'Points to the link',
        line1: 'Talks you forward,',
        line2: 'then pauses for you.',
        appear: clamp01((local - 1150) / 380),
        pop: step2T,
        activeAccent: terracotta,
        glow: pauseBeacon > 0.1,
        isFinal: false,
      },
      {
        x: 606,
        badge: '03 · You Solve',
        title: solved ? 'Solved by you' : 'Your turn to finish',
        line1: solved ? 'Sealed in your own' : 'Make the final',
        line2: solved ? 'words and reasoning.' : 'connection yourself.',
        appear: clamp01((local - 1850) / 380),
        pop: solved ? solvePop : clamp01((local - 1850) / 480),
        activeAccent: solved ? emerald : muted,
        glow: false,
        isFinal: true,
      },
    ];

    // Animated connectors between milestone cards
    const cyLine = 262;
    const bridge1 = clamp01((local - 1020) / 320);
    const bridge2 = solved ? clamp01((local - 2700) / 320) : 0;

    ctx.save();
    ctx.strokeStyle = darkMode ? 'rgba(255,255,255,0.12)' : 'rgba(30,34,38,0.12)';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(354, cyLine);
    ctx.lineTo(376, cyLine);
    ctx.moveTo(584, cyLine);
    ctx.lineTo(606, cyLine);
    ctx.stroke();

    if (bridge1 > 0.01) {
      ctx.strokeStyle = terracotta;
      ctx.beginPath();
      ctx.moveTo(354, cyLine);
      ctx.lineTo(lerp(354, 376, bridge1), cyLine);
      ctx.stroke();
    }
    if (bridge2 > 0.01) {
      ctx.strokeStyle = emerald;
      ctx.beginPath();
      ctx.moveTo(584, cyLine);
      ctx.lineTo(lerp(584, 606, bridge2), cyLine);
      ctx.stroke();
    }
    ctx.restore();

    cols.forEach((c) => {
      if (c.appear <= 0.01) return;
      const wBox = 208;
      const hBox = 166;
      const yBox = 178 + (1 - c.pop) * 10;

      ctx.save();
      ctx.globalAlpha *= c.appear;

      if (c.isFinal && solved) {
        drawAmbientGlow(
          ctx,
          c.x + wBox / 2,
          yBox + hBox / 2,
          140,
          darkMode ? 'rgba(52,211,153,0.22)' : 'rgba(5,150,105,0.13)',
          'rgba(5,150,105,0)'
        );
      } else if (c.glow) {
        drawAmbientGlow(
          ctx,
          c.x + wBox / 2,
          yBox + hBox / 2,
          120,
          `rgba(232,106,66,${0.12 + pauseBeacon * 0.1})`,
          'rgba(232,106,66,0)'
        );
      }

      drawRoundedRectPath(ctx, c.x, yBox, wBox, hBox, 16);
      ctx.fillStyle =
        c.isFinal && solved
          ? darkMode
            ? 'rgba(16,44,34,0.65)'
            : 'rgba(5,150,105,0.06)'
          : softBg;
      ctx.fill();
      ctx.strokeStyle =
        c.isFinal && solved
          ? emerald
          : c.glow
          ? terracotta
          : border;
      ctx.lineWidth = c.isFinal && solved ? 1.6 : c.glow ? 1.4 : 1.15;
      ctx.stroke();

      ctx.font = '500 11px "IBM Plex Mono", monospace';
      ctx.textAlign = 'left';
      ctx.fillStyle = c.activeAccent;
      ctx.fillText(c.badge, c.x + 18, yBox + 32);

      ctx.font = '600 17px "Plus Jakarta Sans", sans-serif';
      ctx.fillStyle = c.isFinal && solved ? emerald : ink;
      ctx.fillText(c.title, c.x + 18, yBox + 74);

      ctx.font = '400 13px "DM Sans", sans-serif';
      ctx.fillStyle = muted;
      ctx.fillText(c.line1, c.x + 18, yBox + 108);
      ctx.fillText(c.line2, c.x + 18, yBox + 127);

      if (c.isFinal && solved) {
        const sealCx = c.x + wBox - 30;
        const sealCy = yBox + 30;
        drawAssembledLogo(
          ctx,
          sealCx,
          sealCy,
          0.26 * Math.min(1.08, solvePop),
          emerald,
          terracotta,
          clamp01((local - 2850) / 360)
        );
        drawMicroSparks(ctx, sealCx, sealCy, sparkProg, emerald, terracotta);
      }

      ctx.restore();
    });

    ctx.restore();
  }

  // =========================================================================
  // ACT IV (14400 .. 18000ms): Luminous Lockup + Pop-In Shortcut Prompt
  // =========================================================================
  if (t >= 14400) {
    const local = t - 14400; // 0 .. 3600ms
    const lockT = easeOutBackSoft(clamp01(local / 760));
    const textT = easeOutExpo((local - 480) / 620);
    const keyPromptT = easeOutBackSoft(clamp01((local - 920) / 580));
    const pulse1 = clamp01((local - 460) / 960);
    const pulse2 = clamp01((local - 720) / 960);
    const sparkT = clamp01((local - 520) / 920);
    const gentlePress =
      local >= 1850 && local <= 2650
        ? Math.sin(((local - 1850) / 800) * Math.PI)
        : 0;

    // Warm radiant halo behind the Classmate mark
    drawAmbientGlow(
      ctx,
      W / 2,
      174,
      180,
      darkMode ? 'rgba(232,106,66,0.22)' : 'rgba(216,90,52,0.14)',
      'rgba(216,90,52,0)'
    );

    // Dual concentric hairline pulse rings
    [pulse1, pulse2].forEach((p, idx) => {
      if (p > 0.02 && p < 0.99) {
        ctx.save();
        ctx.strokeStyle = terracotta;
        ctx.lineWidth = idx === 0 ? 1.8 : 1.2;
        ctx.globalAlpha = (1 - p) * (idx === 0 ? 0.48 : 0.3);
        ctx.beginPath();
        ctx.arc(W / 2, 174, 58 + p * 66, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    });

    drawMicroSparks(ctx, W / 2, 174, sparkT, terracotta, emerald);

    drawAssembledLogo(
      ctx,
      W / 2,
      lerp(194, 172, textT),
      lerp(0.82, 1.06, lockT),
      ink,
      terracotta,
      clamp01(local / 420)
    );

    if (textT > 0.01) {
      ctx.save();
      ctx.globalAlpha = textT;
      ctx.textAlign = 'center';

      ctx.font = '700 42px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.fillStyle = ink;
      ctx.fillText('Classmate', W / 2, 294 + (1 - textT) * 10);

      ctx.font = '400 16px "DM Sans", system-ui, sans-serif';
      ctx.fillStyle = muted;
      ctx.fillText(
        'Say “Hey, Classmate” or press your Mac keybind to begin.',
        W / 2,
        328 + (1 - textT) * 10
      );
      ctx.restore();
    }

    // Pop-in sculpted keybind bar at bottom of lockup
    if (local > 920) {
      const yKey = 358 + (1 - keyPromptT) * 10;
      ctx.save();
      ctx.globalAlpha = clamp01((local - 920) / 420);
      drawMacKeycap(
        ctx,
        W / 2 - 122,
        yKey,
        46,
        38,
        '⌥',
        gentlePress,
        darkMode,
        terracotta
      );
      drawMacKeycap(
        ctx,
        W / 2 - 68,
        yKey,
        46,
        38,
        '⇧',
        gentlePress,
        darkMode,
        terracotta
      );
      drawMacKeycap(
        ctx,
        W / 2 - 14,
        yKey,
        136,
        38,
        'Space',
        gentlePress,
        darkMode,
        terracotta
      );
      ctx.restore();
    }
  }

  // =========================================================================
  // Bottom Editorial Title + Segmented 4-Act Progress Hairline
  // =========================================================================
  ctx.save();
  ctx.textAlign = 'center';
  if (t < 14400) {
    ctx.font = '600 22px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillStyle = ink;
    ctx.fillText(act.title, W / 2, H - 64);

    ctx.font = '400 13.5px "DM Sans", system-ui, sans-serif';
    ctx.fillStyle = muted;
    ctx.fillText(act.subtitle, W / 2, H - 38);
  }

  const segW = 68;
  const gap = 8;
  const totalBarW = segW * 4 + gap * 3;
  const startBarX = (W - totalBarW) / 2;
  const bounds = [
    [0, 4600],
    [4600, 9400],
    [9400, 14400],
    [14400, STORY_DURATION_MS],
  ];

  bounds.forEach(([bStart, bEnd], i) => {
    const bx = startBarX + i * (segW + gap);
    const p = clamp01((t - bStart) / (bEnd - bStart));
    ctx.fillStyle = darkMode
      ? 'rgba(255,255,255,0.12)'
      : 'rgba(30,34,38,0.12)';
    drawRoundedRectPath(ctx, bx, H - 18, segW, 2.5, 1.25);
    ctx.fill();

    if (p > 0) {
      ctx.fillStyle = terracotta;
      drawRoundedRectPath(ctx, bx, H - 18, segW * p, 2.5, 1.25);
      ctx.fill();
    }
  });
  ctx.restore();

  ctx.restore();
}
