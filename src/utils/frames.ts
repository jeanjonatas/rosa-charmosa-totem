// High-resolution (1080x1920) HTML5 Canvas compositor for Rosa Charmosa
// Supports single-pose frames (3 clean styles) AND a luxury 3-pose vertical collage strip.
// No color-distorting filters — true dress color fidelity is preserved.
import { asset } from '~/utils/asset';

export type FrameId = 'gala' | 'capa' | 'clean';

export interface FrameOption {
  id: FrameId;
  label: string;
  subtitle: string;
}

export const FRAMES: FrameOption[] = [
  { id: 'gala', label: 'Gala Dourada', subtitle: 'Clássico' },
  { id: 'capa', label: 'Capa Charmosa', subtitle: 'Revista' },
  { id: 'clean', label: 'Clean', subtitle: 'Stories' },
];

const OUT_W = 1080;
const OUT_H = 1920;

const COLORS = {
  cream: '#FBF7F4',
  creamWarm: '#F4EBE3',
  burgundy: '#5F2A33',
  burgundyDeep: '#3F1A20',
  rose: '#E9A8B8',
  roseSoft: '#F4D4DC',
  gold: '#C9A961',
  goldLight: '#E6D4A7',
  ink: '#2A1A1E',
};

interface BrandLogos {
  roseMark: HTMLImageElement;
  wordmarkDark: HTMLImageElement;
  fullLight: HTMLImageElement;
  fullDark: HTMLImageElement;
}

let logosPromise: Promise<BrandLogos> | null = null;

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(img);
    img.src = src;
  });
}

export function loadBrandLogos(): Promise<BrandLogos> {
  if (!logosPromise) {
    logosPromise = Promise.all([
      loadImage(asset('/logo/tulipa-mark-160.webp')),
      loadImage(asset('/logo/rosa-charmosa-wordmark-dark-640.webp')),
      loadImage(asset('/logo/rosa-charmosa-800.webp')),
      loadImage(asset('/logo/rosa-charmosa-dark-800.webp')),
    ]).then(([roseMark, wordmarkDark, fullLight, fullDark]) => ({
      roseMark,
      wordmarkDark,
      fullLight,
      fullDark,
    }));
  }
  return logosPromise;
}

function drawLogoCentered(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  cx: number,
  topY: number,
  targetHeight: number,
  maxWidth?: number
): void {
  if (!img.complete || img.naturalWidth === 0) return;
  let w = (img.naturalWidth / img.naturalHeight) * targetHeight;
  let h = targetHeight;
  if (maxWidth && w > maxWidth) {
    h = (img.naturalHeight / img.naturalWidth) * maxWidth;
    w = maxWidth;
  }
  ctx.drawImage(img, cx - w / 2, topY, w, h);
}

function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  source: HTMLCanvasElement,
  dx: number,
  dy: number,
  dw: number,
  dh: number
): void {
  const sw = source.width;
  const sh = source.height;
  const targetRatio = dw / dh;
  const sourceRatio = sw / sh;

  let sx = 0;
  let sy = 0;
  let sWidth = sw;
  let sHeight = sh;

  if (sourceRatio > targetRatio) {
    sWidth = sh * targetRatio;
    sx = (sw - sWidth) / 2;
  } else {
    sHeight = sw / targetRatio;
    sy = (sh - sHeight) / 2;
  }

  ctx.save();
  ctx.beginPath();
  ctx.rect(dx, dy, dw, dh);
  ctx.clip();
  ctx.drawImage(source, sx, sy, sWidth, sHeight, dx, dy, dw, dh);
  ctx.restore();
}

function drawCornerOrnaments(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  len: number,
  color: string
): void {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(x, y + len);
  ctx.lineTo(x, y);
  ctx.lineTo(x + len, y);
  ctx.moveTo(x + w - len, y);
  ctx.lineTo(x + w, y);
  ctx.lineTo(x + w, y + len);
  ctx.moveTo(x, y + h - len);
  ctx.lineTo(x, y + h);
  ctx.lineTo(x + len, y + h);
  ctx.moveTo(x + w - len, y + h);
  ctx.lineTo(x + w, y + h);
  ctx.lineTo(x + w, y + h - len);
  ctx.stroke();
  ctx.restore();
}

function renderGalaSingle(
  ctx: CanvasRenderingContext2D,
  source: HTMLCanvasElement,
  logos: BrandLogos
): void {
  drawCoverImage(ctx, source, 0, 0, OUT_W, OUT_H);

  const topGrad = ctx.createLinearGradient(0, 0, 0, 340);
  topGrad.addColorStop(0, 'rgba(63, 26, 32, 0.82)');
  topGrad.addColorStop(1, 'rgba(63, 26, 32, 0)');
  ctx.fillStyle = topGrad;
  ctx.fillRect(0, 0, OUT_W, 340);

  const botGrad = ctx.createLinearGradient(0, OUT_H - 420, 0, OUT_H);
  botGrad.addColorStop(0, 'rgba(63, 26, 32, 0)');
  botGrad.addColorStop(0.5, 'rgba(63, 26, 32, 0.78)');
  botGrad.addColorStop(1, 'rgba(42, 18, 22, 0.96)');
  ctx.fillStyle = botGrad;
  ctx.fillRect(0, OUT_H - 420, OUT_W, 420);

  ctx.strokeStyle = 'rgba(201, 169, 97, 0.78)';
  ctx.lineWidth = 2.5;
  ctx.strokeRect(42, 42, OUT_W - 84, OUT_H - 84);

  ctx.strokeStyle = 'rgba(233, 168, 184, 0.42)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(56, 56, OUT_W - 112, OUT_H - 112);

  drawCornerOrnaments(ctx, 34, 34, OUT_W - 68, OUT_H - 68, 56, COLORS.goldLight);

  drawLogoCentered(ctx, logos.roseMark, OUT_W / 2, 82, 114);

  ctx.textAlign = 'center';
  ctx.fillStyle = COLORS.goldLight;
  ctx.font = '400 22px "Jost Variable", Jost, sans-serif';
  ctx.fillText('✦  PRÉVIA DA FESTA  ✦', OUT_W / 2, 236);

  drawLogoCentered(ctx, logos.wordmarkDark, OUT_W / 2, OUT_H - 224, 92, 660);

  ctx.strokeStyle = 'rgba(201, 169, 97, 0.65)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(OUT_W / 2 - 140, OUT_H - 114);
  ctx.lineTo(OUT_W / 2 + 140, OUT_H - 114);
  ctx.stroke();

  ctx.fillStyle = COLORS.goldLight;
  ctx.font = '300 22px "Jost Variable", Jost, sans-serif';
  ctx.fillText('@ROSACHARMOSAVESTIDOS  ·  GOIÂNIA', OUT_W / 2, OUT_H - 76);
}

function renderCapaSingle(
  ctx: CanvasRenderingContext2D,
  source: HTMLCanvasElement,
  logos: BrandLogos
): void {
  drawCoverImage(ctx, source, 0, 0, OUT_W, OUT_H);

  const topGrad = ctx.createLinearGradient(0, 0, 0, 460);
  topGrad.addColorStop(0, 'rgba(42, 18, 22, 0.78)');
  topGrad.addColorStop(0.65, 'rgba(42, 18, 22, 0.25)');
  topGrad.addColorStop(1, 'rgba(42, 18, 22, 0)');
  ctx.fillStyle = topGrad;
  ctx.fillRect(0, 0, OUT_W, 460);

  const botGrad = ctx.createLinearGradient(0, OUT_H - 440, 0, OUT_H);
  botGrad.addColorStop(0, 'rgba(42, 18, 22, 0)');
  botGrad.addColorStop(1, 'rgba(42, 18, 22, 0.92)');
  ctx.fillStyle = botGrad;
  ctx.fillRect(0, OUT_H - 440, OUT_W, 440);

  ctx.strokeStyle = 'rgba(251, 247, 244, 0.55)';
  ctx.lineWidth = 2;
  ctx.strokeRect(28, 28, OUT_W - 56, OUT_H - 56);

  ctx.textAlign = 'center';
  ctx.fillStyle = COLORS.goldLight;
  ctx.font = '400 22px "Jost Variable", Jost, sans-serif';
  ctx.fillText('EDIÇÃO ESPECIAL DE FESTA  ·  MODA FESTA GOIÂNIA', OUT_W / 2, 86);

  ctx.save();
  ctx.shadowColor = 'rgba(42, 18, 22, 0.6)';
  ctx.shadowBlur = 24;
  ctx.fillStyle = COLORS.cream;
  ctx.font = '300 176px "Cormorant Garamond", Georgia, serif';
  ctx.fillText('CHARMOSA', OUT_W / 2, 248);
  ctx.restore();

  ctx.textAlign = 'left';
  ctx.fillStyle = COLORS.roseSoft;
  ctx.font = 'italic 400 54px "Cormorant Garamond", Georgia, serif';
  ctx.fillText('Pronta para brilhar', 70, OUT_H - 214);

  if (logos.wordmarkDark.complete && logos.wordmarkDark.naturalWidth > 0) {
    const h = 48;
    const w = (logos.wordmarkDark.naturalWidth / logos.wordmarkDark.naturalHeight) * h;
    ctx.drawImage(logos.wordmarkDark, 70, OUT_H - 168, w, h);
  }

  ctx.fillStyle = COLORS.goldLight;
  ctx.font = '300 22px "Jost Variable", Jost, sans-serif';
  ctx.fillText('@ROSACHARMOSAVESTIDOS', 70, OUT_H - 84);

  drawLogoCentered(ctx, logos.roseMark, OUT_W - 118, OUT_H - 252, 152);
}

function renderCleanSingle(
  ctx: CanvasRenderingContext2D,
  source: HTMLCanvasElement,
  logos: BrandLogos
): void {
  drawCoverImage(ctx, source, 0, 0, OUT_W, OUT_H);

  const botGrad = ctx.createLinearGradient(0, OUT_H - 280, 0, OUT_H);
  botGrad.addColorStop(0, 'rgba(42, 18, 22, 0)');
  botGrad.addColorStop(1, 'rgba(42, 18, 22, 0.74)');
  ctx.fillStyle = botGrad;
  ctx.fillRect(0, OUT_H - 280, OUT_W, 280);

  drawLogoCentered(ctx, logos.roseMark, OUT_W / 2, OUT_H - 242, 82);
  drawLogoCentered(ctx, logos.wordmarkDark, OUT_W / 2, OUT_H - 144, 58, 440);

  ctx.textAlign = 'center';
  ctx.fillStyle = COLORS.goldLight;
  ctx.font = '300 20px "Jost Variable", Jost, sans-serif';
  ctx.fillText('@ROSACHARMOSAVESTIDOS', OUT_W / 2, OUT_H - 54);
}

/**
 * Renders a luxury 3-in-1 editorial photo collage (1080x1920):
 * - Pose 1 prominent on the left (tall portrait showing the full front of the dress)
 * - Pose 2 & Pose 3 stacked on the right (side profile + back / movement)
 * Styled dynamically to match Gala Dourada, Capa Charmosa, or Clean!
 */
export async function renderThreePoseCollage(
  sources: HTMLCanvasElement[],
  frame: FrameId
): Promise<HTMLCanvasElement> {
  const logos = await loadBrandLogos();
  const out = document.createElement('canvas');
  out.width = OUT_W;
  out.height = OUT_H;
  const ctx = out.getContext('2d');
  if (!ctx || sources.length === 0) return out;

  const p1 = sources[0];
  const p2 = sources[1] ?? sources[0];
  const p3 = sources[2] ?? sources[0];

  const isLight = frame === 'capa';

  // Background
  if (isLight) {
    const bg = ctx.createLinearGradient(0, 0, OUT_W, OUT_H);
    bg.addColorStop(0, COLORS.cream);
    bg.addColorStop(1, COLORS.creamWarm);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, OUT_W, OUT_H);
  } else {
    const bg = ctx.createLinearGradient(0, 0, 0, OUT_H);
    bg.addColorStop(0, COLORS.burgundyDeep);
    bg.addColorStop(0.5, '#2F1318');
    bg.addColorStop(1, '#230D11');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, OUT_W, OUT_H);
  }

  // Outer editorial border
  if (frame === 'gala') {
    ctx.strokeStyle = 'rgba(201, 169, 97, 0.72)';
    ctx.lineWidth = 2.5;
    ctx.strokeRect(32, 32, OUT_W - 64, OUT_H - 64);
    drawCornerOrnaments(ctx, 24, 24, OUT_W - 48, OUT_H - 48, 48, COLORS.goldLight);
  } else if (frame === 'capa') {
    ctx.strokeStyle = 'rgba(201, 169, 97, 0.45)';
    ctx.lineWidth = 2;
    ctx.strokeRect(28, 28, OUT_W - 56, OUT_H - 56);
  }

  // Top Header
  ctx.textAlign = 'center';
  if (frame === 'capa') {
    ctx.fillStyle = COLORS.burgundy;
    ctx.font = '300 124px "Cormorant Garamond", Georgia, serif';
    ctx.fillText('CHARMOSA', OUT_W / 2, 162);
    ctx.fillStyle = COLORS.ink;
    ctx.font = '300 22px "Jost Variable", Jost, sans-serif';
    ctx.fillText('ENSAIO PRÉVIA DA FESTA  ·  3 POSES', OUT_W / 2, 206);
  } else if (frame === 'gala') {
    drawLogoCentered(ctx, logos.roseMark, OUT_W / 2, 62, 92);
    ctx.fillStyle = COLORS.goldLight;
    ctx.font = '400 22px "Jost Variable", Jost, sans-serif';
    ctx.fillText('✦  ENSAIO PRÉVIA DA FESTA  ✦', OUT_W / 2, 198);
  } else {
    ctx.fillStyle = COLORS.goldLight;
    ctx.font = 'italic 400 44px "Cormorant Garamond", Georgia, serif';
    ctx.fillText('Sua prévia da festa', OUT_W / 2, 134);
  }

  // Editorial 3-Photo Asymmetric Grid (shows full dress height cleanly!)
  const pad = 56;
  const gap = 22;
  const gridTop = frame === 'clean' ? 186 : 244;
  const gridHeight = 1320;
  const totalW = OUT_W - pad * 2;
  const leftW = Math.round(totalW * 0.54);
  const rightW = totalW - leftW - gap;
  const rightH = Math.round((gridHeight - gap) / 2);

  // Subtle shadow behind photos
  const drawSlot = (src: HTMLCanvasElement, x: number, y: number, w: number, h: number) => {
    ctx.save();
    ctx.shadowColor = isLight ? 'rgba(42, 26, 30, 0.16)' : 'rgba(0, 0, 0, 0.45)';
    ctx.shadowBlur = 24;
    ctx.shadowOffsetY = 8;
    ctx.fillStyle = isLight ? '#FFFFFF' : '#18090C';
    ctx.fillRect(x, y, w, h);
    ctx.restore();

    drawCoverImage(ctx, src, x, y, w, h);

    ctx.strokeStyle = isLight ? 'rgba(201, 169, 97, 0.55)' : 'rgba(230, 212, 167, 0.42)';
    ctx.lineWidth = 2;
    ctx.strokeRect(x, y, w, h);
  };

  // Left tall hero pose (Pose 1 - Front)
  drawSlot(p1, pad, gridTop, leftW, gridHeight);
  // Top-right pose (Pose 2 - Side)
  drawSlot(p2, pad + leftW + gap, gridTop, rightW, rightH);
  // Bottom-right pose (Pose 3 - Back / Finale)
  drawSlot(p3, pad + leftW + gap, gridTop + rightH + gap, rightW, rightH);

  // Footer Signature (official Rosa Charmosa logos)
  const footerTop = gridTop + gridHeight + 46;
  if (isLight) {
    drawLogoCentered(ctx, logos.fullLight, OUT_W / 2, footerTop, 200, 520);
    ctx.fillStyle = 'rgba(90, 66, 72, 0.78)';
    ctx.font = '300 22px "Jost Variable", Jost, sans-serif';
    ctx.fillText('@rosacharmosavestidos  ·  Goiânia', OUT_W / 2, OUT_H - 64);
  } else {
    drawLogoCentered(ctx, logos.wordmarkDark, OUT_W / 2, footerTop + 42, 86, 620);
    ctx.strokeStyle = 'rgba(201, 169, 97, 0.55)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(OUT_W / 2 - 130, footerTop + 150);
    ctx.lineTo(OUT_W / 2 + 130, footerTop + 150);
    ctx.stroke();

    ctx.fillStyle = COLORS.goldLight;
    ctx.font = '300 22px "Jost Variable", Jost, sans-serif';
    ctx.fillText('@ROSACHARMOSAVESTIDOS  ·  MODA FESTA', OUT_W / 2, footerTop + 190);
  }

  return out;
}

export async function renderFramedPhoto(
  sourceCanvas: HTMLCanvasElement,
  frame: FrameId
): Promise<HTMLCanvasElement> {
  const logos = await loadBrandLogos();
  const out = document.createElement('canvas');
  out.width = OUT_W;
  out.height = OUT_H;
  const ctx = out.getContext('2d');
  if (!ctx) return out;

  switch (frame) {
    case 'gala':
      renderGalaSingle(ctx, sourceCanvas, logos);
      break;
    case 'capa':
      renderCapaSingle(ctx, sourceCanvas, logos);
      break;
    case 'clean':
      renderCleanSingle(ctx, sourceCanvas, logos);
      break;
  }

  return out;
}
