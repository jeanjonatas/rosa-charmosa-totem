// High-resolution (1080x1920) HTML5 Canvas compositor using official Rosa Charmosa logos & typography
import { asset } from '~/utils/asset';

export type FrameId = 'gala' | 'capa' | 'polaroid' | 'clean';
export type FilterId = 'natural' | 'brilho' | 'editorial';

export interface FrameOption {
  id: FrameId;
  label: string;
  subtitle: string;
}

export interface FilterOption {
  id: FilterId;
  label: string;
  cssFilter: string;
}

export const FRAMES: FrameOption[] = [
  { id: 'gala', label: 'Gala Dourada', subtitle: 'Clássico da loja' },
  { id: 'capa', label: 'Capa Charmosa', subtitle: 'Estilo revista' },
  { id: 'polaroid', label: 'Polaroid Festa', subtitle: 'Com ocasião' },
  { id: 'clean', label: 'Editorial Clean', subtitle: 'Ideal p/ Stories' },
];

export const FILTERS: FilterOption[] = [
  { id: 'natural', label: 'Natural', cssFilter: 'none' },
  {
    id: 'brilho',
    label: 'Brilho de Festa',
    cssFilter: 'brightness(1.06) contrast(1.06) saturate(1.12) sepia(0.06)',
  },
  {
    id: 'editorial',
    label: 'Clássico P&B',
    cssFilter: 'grayscale(1) contrast(1.14) brightness(1.04)',
  },
];

export const OCCASIONS = [
  'Pronta para brilhar',
  'Madrinha',
  'Formatura',
  '15 Anos',
  'Mãe dos Noivos',
  'Convidada Especial',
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

/** Draws an image centered horizontally at (cx, topY) scaled to targetHeight */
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

/** Draws source image with cover-fit inside target rect (dx, dy, dw, dh) */
function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  source: HTMLCanvasElement,
  dx: number,
  dy: number,
  dw: number,
  dh: number,
  cssFilter: string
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
  ctx.filter = cssFilter;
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

function renderGala(
  ctx: CanvasRenderingContext2D,
  source: HTMLCanvasElement,
  logos: BrandLogos,
  cssFilter: string,
  occasion: string
): void {
  drawCoverImage(ctx, source, 0, 0, OUT_W, OUT_H, cssFilter);

  // Subtle top & bottom burgundy vignette
  const topGrad = ctx.createLinearGradient(0, 0, 0, 360);
  topGrad.addColorStop(0, 'rgba(63, 26, 32, 0.84)');
  topGrad.addColorStop(1, 'rgba(63, 26, 32, 0)');
  ctx.fillStyle = topGrad;
  ctx.fillRect(0, 0, OUT_W, 360);

  const botGrad = ctx.createLinearGradient(0, OUT_H - 440, 0, OUT_H);
  botGrad.addColorStop(0, 'rgba(63, 26, 32, 0)');
  botGrad.addColorStop(0.5, 'rgba(63, 26, 32, 0.78)');
  botGrad.addColorStop(1, 'rgba(42, 18, 22, 0.96)');
  ctx.fillStyle = botGrad;
  ctx.fillRect(0, OUT_H - 440, OUT_W, 440);

  // Double champagne-gold & rose hairline frame
  ctx.strokeStyle = 'rgba(201, 169, 97, 0.78)';
  ctx.lineWidth = 2.5;
  ctx.strokeRect(42, 42, OUT_W - 84, OUT_H - 84);

  ctx.strokeStyle = 'rgba(233, 168, 184, 0.42)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(56, 56, OUT_W - 112, OUT_H - 112);

  drawCornerOrnaments(ctx, 34, 34, OUT_W - 68, OUT_H - 68, 56, COLORS.goldLight);

  // Official pink rose logo at top + occasion eyebrow
  drawLogoCentered(ctx, logos.roseMark, OUT_W / 2, 82, 114);

  ctx.textAlign = 'center';
  ctx.fillStyle = COLORS.goldLight;
  ctx.font = '400 22px "Jost Variable", Jost, sans-serif';
  ctx.fillText(`✦  ${occasion.toUpperCase()}  ✦`, OUT_W / 2, 238);

  // Official Rosa Charmosa wordmark at bottom
  drawLogoCentered(ctx, logos.wordmarkDark, OUT_W / 2, OUT_H - 228, 92, 660);

  ctx.strokeStyle = 'rgba(201, 169, 97, 0.65)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(OUT_W / 2 - 140, OUT_H - 118);
  ctx.lineTo(OUT_W / 2 + 140, OUT_H - 118);
  ctx.stroke();

  ctx.fillStyle = COLORS.goldLight;
  ctx.font = '300 22px "Jost Variable", Jost, sans-serif';
  ctx.fillText('@ROSACHARMOSAVESTIDOS  ·  GOIÂNIA', OUT_W / 2, OUT_H - 80);
}

function renderCapa(
  ctx: CanvasRenderingContext2D,
  source: HTMLCanvasElement,
  logos: BrandLogos,
  cssFilter: string,
  occasion: string
): void {
  drawCoverImage(ctx, source, 0, 0, OUT_W, OUT_H, cssFilter);

  const topGrad = ctx.createLinearGradient(0, 0, 0, 470);
  topGrad.addColorStop(0, 'rgba(42, 18, 22, 0.78)');
  topGrad.addColorStop(0.65, 'rgba(42, 18, 22, 0.28)');
  topGrad.addColorStop(1, 'rgba(42, 18, 22, 0)');
  ctx.fillStyle = topGrad;
  ctx.fillRect(0, 0, OUT_W, 470);

  const botGrad = ctx.createLinearGradient(0, OUT_H - 470, 0, OUT_H);
  botGrad.addColorStop(0, 'rgba(42, 18, 22, 0)');
  botGrad.addColorStop(1, 'rgba(42, 18, 22, 0.92)');
  ctx.fillStyle = botGrad;
  ctx.fillRect(0, OUT_H - 470, OUT_W, 470);

  ctx.strokeStyle = 'rgba(251, 247, 244, 0.55)';
  ctx.lineWidth = 2;
  ctx.strokeRect(28, 28, OUT_W - 56, OUT_H - 56);

  ctx.textAlign = 'center';
  ctx.fillStyle = COLORS.goldLight;
  ctx.font = '400 22px "Jost Variable", Jost, sans-serif';
  ctx.fillText('EDIÇÃO ESPECIAL DE FESTA  ·  MODA FESTA GOIÂNIA', OUT_W / 2, 86);

  // Magazine masthead in Cormorant Garamond 300 (same editorial display voice as Hero)
  ctx.save();
  ctx.shadowColor = 'rgba(42, 18, 22, 0.6)';
  ctx.shadowBlur = 24;
  ctx.fillStyle = COLORS.cream;
  ctx.font = '300 176px "Cormorant Garamond", Georgia, serif';
  ctx.fillText('CHARMOSA', OUT_W / 2, 248);
  ctx.restore();

  // Left editorial callout
  ctx.textAlign = 'left';
  ctx.fillStyle = COLORS.roseSoft;
  ctx.font = 'italic 400 50px "Cormorant Garamond", Georgia, serif';
  ctx.fillText('Prévia da Noite', 70, OUT_H - 236);

  ctx.fillStyle = COLORS.cream;
  ctx.font = '300 32px "Jost Variable", Jost, sans-serif';
  ctx.fillText(occasion, 70, OUT_H - 182);

  // Official wordmark + handle
  if (logos.wordmarkDark.complete && logos.wordmarkDark.naturalWidth > 0) {
    const h = 44;
    const w = (logos.wordmarkDark.naturalWidth / logos.wordmarkDark.naturalHeight) * h;
    ctx.drawImage(logos.wordmarkDark, 70, OUT_H - 140, w, h);
  }

  ctx.fillStyle = COLORS.goldLight;
  ctx.font = '300 20px "Jost Variable", Jost, sans-serif';
  ctx.fillText('@ROSACHARMOSAVESTIDOS', 70, OUT_H - 72);

  // Official pink rose badge on bottom right
  drawLogoCentered(ctx, logos.roseMark, OUT_W - 118, OUT_H - 256, 152);
}

function renderPolaroid(
  ctx: CanvasRenderingContext2D,
  source: HTMLCanvasElement,
  logos: BrandLogos,
  cssFilter: string,
  occasion: string
): void {
  const bg = ctx.createLinearGradient(0, 0, OUT_W, OUT_H);
  bg.addColorStop(0, COLORS.cream);
  bg.addColorStop(1, COLORS.creamWarm);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, OUT_W, OUT_H);

  ctx.strokeStyle = 'rgba(201, 169, 97, 0.42)';
  ctx.lineWidth = 2;
  ctx.strokeRect(24, 24, OUT_W - 48, OUT_H - 48);

  const px = 68;
  const py = 74;
  const pw = OUT_W - 136;
  const ph = 1360;

  ctx.save();
  ctx.shadowColor = 'rgba(42, 26, 30, 0.16)';
  ctx.shadowBlur = 28;
  ctx.shadowOffsetY = 10;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(px, py, pw, ph);
  ctx.restore();

  drawCoverImage(ctx, source, px, py, pw, ph, cssFilter);

  ctx.strokeStyle = 'rgba(201, 169, 97, 0.55)';
  ctx.lineWidth = 2;
  ctx.strokeRect(px, py, pw, ph);

  // Occasion title in Cormorant Garamond italic
  ctx.textAlign = 'center';
  ctx.fillStyle = COLORS.burgundy;
  ctx.font = 'italic 400 66px "Cormorant Garamond", Georgia, serif';
  ctx.fillText(occasion, OUT_W / 2, 1526);

  // Official full Rosa Charmosa light logo (rose + ROSA + CHARMOSA + vestidos de festa)
  drawLogoCentered(ctx, logos.fullLight, OUT_W / 2, 1564, 214, 540);

  const today = new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  }).format(new Date());
  ctx.fillStyle = 'rgba(90, 66, 72, 0.72)';
  ctx.font = '300 21px "Jost Variable", Jost, sans-serif';
  ctx.fillText(`@rosacharmosavestidos  ·  ${today}`, OUT_W / 2, 1838);
}

function renderClean(
  ctx: CanvasRenderingContext2D,
  source: HTMLCanvasElement,
  logos: BrandLogos,
  cssFilter: string,
  occasion: string
): void {
  drawCoverImage(ctx, source, 0, 0, OUT_W, OUT_H, cssFilter);

  const botGrad = ctx.createLinearGradient(0, OUT_H - 300, 0, OUT_H);
  botGrad.addColorStop(0, 'rgba(42, 18, 22, 0)');
  botGrad.addColorStop(1, 'rgba(42, 18, 22, 0.74)');
  ctx.fillStyle = botGrad;
  ctx.fillRect(0, OUT_H - 300, OUT_W, 300);

  drawLogoCentered(ctx, logos.roseMark, OUT_W / 2, OUT_H - 252, 82);
  drawLogoCentered(ctx, logos.wordmarkDark, OUT_W / 2, OUT_H - 154, 58, 440);

  ctx.textAlign = 'center';
  ctx.fillStyle = COLORS.goldLight;
  ctx.font = '300 20px "Jost Variable", Jost, sans-serif';
  ctx.fillText(`${occasion.toUpperCase()}  ·  @ROSACHARMOSAVESTIDOS`, OUT_W / 2, OUT_H - 58);
}

export async function renderFramedPhoto(
  sourceCanvas: HTMLCanvasElement,
  options: {
    frame: FrameId;
    filter: FilterId;
    occasion: string;
  }
): Promise<HTMLCanvasElement> {
  const logos = await loadBrandLogos();
  const out = document.createElement('canvas');
  out.width = OUT_W;
  out.height = OUT_H;
  const ctx = out.getContext('2d');
  if (!ctx) return out;

  const filterObj = FILTERS.find((f) => f.id === options.filter) ?? FILTERS[0];
  const cssFilter = filterObj.cssFilter;

  switch (options.frame) {
    case 'gala':
      renderGala(ctx, sourceCanvas, logos, cssFilter, options.occasion);
      break;
    case 'capa':
      renderCapa(ctx, sourceCanvas, logos, cssFilter, options.occasion);
      break;
    case 'polaroid':
      renderPolaroid(ctx, sourceCanvas, logos, cssFilter, options.occasion);
      break;
    case 'clean':
      renderClean(ctx, sourceCanvas, logos, cssFilter, options.occasion);
      break;
  }

  return out;
}
