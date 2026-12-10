// High-resolution (1080x1920) HTML5 Canvas compositor for Rosa Charmosa party frames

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

/** Draws the official Rosa Charmosa tulip vector icon centered at (cx, cy) */
function drawTulip(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  height: number,
  strokeColor: string,
  lineWidth = 5.5
): void {
  const scale = height / 320;
  ctx.save();
  ctx.translate(cx - 100 * scale, cy - 160 * scale);
  ctx.scale(scale, scale);
  ctx.strokeStyle = strokeColor;
  ctx.lineWidth = lineWidth;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Top tip
  ctx.beginPath();
  ctx.moveTo(100, 44);
  ctx.lineTo(100, 26);
  ctx.moveTo(92, 36);
  ctx.lineTo(100, 26);
  ctx.lineTo(108, 36);
  ctx.stroke();

  // Main bulb
  ctx.beginPath();
  ctx.moveTo(100, 56);
  ctx.bezierCurveTo(72, 62, 58, 96, 68, 158);
  ctx.bezierCurveTo(72, 192, 92, 212, 100, 212);
  ctx.bezierCurveTo(108, 212, 128, 192, 132, 158);
  ctx.bezierCurveTo(142, 96, 128, 62, 100, 56);
  ctx.closePath();
  ctx.stroke();

  // Center petals
  ctx.beginPath();
  ctx.moveTo(100, 56);
  ctx.quadraticCurveTo(96, 108, 92, 160);
  ctx.quadraticCurveTo(90, 190, 100, 210);
  ctx.moveTo(100, 56);
  ctx.quadraticCurveTo(104, 108, 108, 160);
  ctx.quadraticCurveTo(110, 190, 100, 210);
  ctx.stroke();

  // Stem
  ctx.beginPath();
  ctx.moveTo(100, 212);
  ctx.lineTo(100, 316);
  ctx.stroke();

  // Left & right leaves
  ctx.beginPath();
  ctx.moveTo(100, 258);
  ctx.bezierCurveTo(72, 258, 42, 264, 20, 248);
  ctx.bezierCurveTo(42, 274, 76, 282, 100, 274);
  ctx.moveTo(100, 258);
  ctx.bezierCurveTo(128, 258, 158, 264, 180, 248);
  ctx.bezierCurveTo(158, 274, 124, 282, 100, 274);
  ctx.stroke();

  ctx.restore();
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
  // Top-left
  ctx.moveTo(x, y + len);
  ctx.lineTo(x, y);
  ctx.lineTo(x + len, y);
  // Top-right
  ctx.moveTo(x + w - len, y);
  ctx.lineTo(x + w, y);
  ctx.lineTo(x + w, y + len);
  // Bottom-left
  ctx.moveTo(x, y + h - len);
  ctx.lineTo(x, y + h);
  ctx.lineTo(x + len, y + h);
  // Bottom-right
  ctx.moveTo(x + w - len, y + h);
  ctx.lineTo(x + w, y + h);
  ctx.lineTo(x + w, y + h - len);
  ctx.stroke();
  ctx.restore();
}

function renderGala(
  ctx: CanvasRenderingContext2D,
  source: HTMLCanvasElement,
  cssFilter: string,
  occasion: string
): void {
  drawCoverImage(ctx, source, 0, 0, OUT_W, OUT_H, cssFilter);

  // Subtle luxury top & bottom burgundy vignette for readability
  const topGrad = ctx.createLinearGradient(0, 0, 0, 340);
  topGrad.addColorStop(0, 'rgba(63, 26, 32, 0.78)');
  topGrad.addColorStop(1, 'rgba(63, 26, 32, 0)');
  ctx.fillStyle = topGrad;
  ctx.fillRect(0, 0, OUT_W, 340);

  const botGrad = ctx.createLinearGradient(0, OUT_H - 420, 0, OUT_H);
  botGrad.addColorStop(0, 'rgba(63, 26, 32, 0)');
  botGrad.addColorStop(0.55, 'rgba(63, 26, 32, 0.72)');
  botGrad.addColorStop(1, 'rgba(42, 18, 22, 0.94)');
  ctx.fillStyle = botGrad;
  ctx.fillRect(0, OUT_H - 420, OUT_W, 420);

  // Double champagne-gold hairline frame
  ctx.strokeStyle = 'rgba(201, 169, 97, 0.78)';
  ctx.lineWidth = 2.5;
  ctx.strokeRect(42, 42, OUT_W - 84, OUT_H - 84);

  ctx.strokeStyle = 'rgba(233, 168, 184, 0.42)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(56, 56, OUT_W - 112, OUT_H - 112);

  drawCornerOrnaments(ctx, 34, 34, OUT_W - 68, OUT_H - 68, 56, COLORS.goldLight);

  // Top tulip + eyebrow
  drawTulip(ctx, OUT_W / 2, 134, 96, COLORS.rose, 6.5);

  ctx.textAlign = 'center';
  ctx.fillStyle = COLORS.goldLight;
  ctx.font = '500 22px "Jost Variable", Jost, sans-serif';
  ctx.fillText(occasion.toUpperCase().split('').join(' '), OUT_W / 2, 224);

  // Bottom brand signature
  ctx.fillStyle = COLORS.rose;
  ctx.font = '400 76px "Cormorant Garamond", Georgia, serif';
  ctx.fillText('ROSA', OUT_W / 2 - 155, OUT_H - 148);

  ctx.fillStyle = COLORS.cream;
  ctx.font = '400 76px "Cormorant Garamond", Georgia, serif';
  ctx.fillText('CHARMOSA', OUT_W / 2 + 108, OUT_H - 148);

  // Thin gold divider
  ctx.strokeStyle = COLORS.gold;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(OUT_W / 2 - 120, OUT_H - 118);
  ctx.lineTo(OUT_W / 2 + 120, OUT_H - 118);
  ctx.stroke();

  ctx.fillStyle = COLORS.goldLight;
  ctx.font = '400 24px "Jost Variable", Jost, sans-serif';
  ctx.fillText('MODA FESTA  ·  @ROSACHARMOSAVESTIDOS', OUT_W / 2, OUT_H - 82);
}

function renderCapa(
  ctx: CanvasRenderingContext2D,
  source: HTMLCanvasElement,
  cssFilter: string,
  occasion: string
): void {
  drawCoverImage(ctx, source, 0, 0, OUT_W, OUT_H, cssFilter);

  // Top editorial gradient for masthead pop
  const topGrad = ctx.createLinearGradient(0, 0, 0, 460);
  topGrad.addColorStop(0, 'rgba(42, 18, 22, 0.72)');
  topGrad.addColorStop(0.65, 'rgba(42, 18, 22, 0.28)');
  topGrad.addColorStop(1, 'rgba(42, 18, 22, 0)');
  ctx.fillStyle = topGrad;
  ctx.fillRect(0, 0, OUT_W, 460);

  // Bottom editorial gradient
  const botGrad = ctx.createLinearGradient(0, OUT_H - 460, 0, OUT_H);
  botGrad.addColorStop(0, 'rgba(42, 18, 22, 0)');
  botGrad.addColorStop(1, 'rgba(42, 18, 22, 0.88)');
  ctx.fillStyle = botGrad;
  ctx.fillRect(0, OUT_H - 460, OUT_W, 460);

  // Crisp editorial thin frame
  ctx.strokeStyle = 'rgba(251, 247, 244, 0.55)';
  ctx.lineWidth = 2;
  ctx.strokeRect(28, 28, OUT_W - 56, OUT_H - 56);

  // Top eyebrow
  ctx.textAlign = 'center';
  ctx.fillStyle = COLORS.goldLight;
  ctx.font = '500 22px "Jost Variable", Jost, sans-serif';
  ctx.fillText('EDIÇÃO ESPECIAL DE FESTA  ·  ROSA CHARMOSA', OUT_W / 2, 88);

  // Magazine masthead
  ctx.save();
  ctx.shadowColor = 'rgba(42, 18, 22, 0.55)';
  ctx.shadowBlur = 24;
  ctx.fillStyle = COLORS.cream;
  ctx.font = '400 172px "Cormorant Garamond", Georgia, serif';
  ctx.fillText('CHARMOSA', OUT_W / 2, 248);
  ctx.restore();

  // Left editorial callout
  ctx.textAlign = 'left';
  ctx.fillStyle = COLORS.roseSoft;
  ctx.font = 'italic 500 44px "Cormorant Garamond", Georgia, serif';
  ctx.fillText('Prévia da Noite', 72, OUT_H - 224);

  ctx.fillStyle = COLORS.cream;
  ctx.font = '300 30px "Jost Variable", Jost, sans-serif';
  ctx.fillText(occasion, 72, OUT_H - 172);

  ctx.fillStyle = COLORS.goldLight;
  ctx.font = '400 22px "Jost Variable", Jost, sans-serif';
  ctx.fillText('@ROSACHARMOSAVESTIDOS  ·  GOIÂNIA', 72, OUT_H - 112);

  // Right tulip badge
  drawTulip(ctx, OUT_W - 116, OUT_H - 170, 118, COLORS.goldLight, 6);
}

function renderPolaroid(
  ctx: CanvasRenderingContext2D,
  source: HTMLCanvasElement,
  cssFilter: string,
  occasion: string
): void {
  // Warm cream luxury background
  const bg = ctx.createLinearGradient(0, 0, OUT_W, OUT_H);
  bg.addColorStop(0, COLORS.cream);
  bg.addColorStop(1, COLORS.creamWarm);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, OUT_W, OUT_H);

  // Subtle decorative border on paper
  ctx.strokeStyle = 'rgba(201, 169, 97, 0.35)';
  ctx.lineWidth = 2;
  ctx.strokeRect(24, 24, OUT_W - 48, OUT_H - 48);

  // Photo viewport
  const px = 68;
  const py = 84;
  const pw = OUT_W - 136;
  const ph = 1420;

  // Soft drop shadow behind photo
  ctx.save();
  ctx.shadowColor = 'rgba(42, 26, 30, 0.16)';
  ctx.shadowBlur = 28;
  ctx.shadowOffsetY = 10;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(px, py, pw, ph);
  ctx.restore();

  drawCoverImage(ctx, source, px, py, pw, ph, cssFilter);

  // Inner gold rule on photo
  ctx.strokeStyle = 'rgba(201, 169, 97, 0.55)';
  ctx.lineWidth = 2;
  ctx.strokeRect(px, py, pw, ph);

  // Bottom polaroid caption area
  drawTulip(ctx, OUT_W / 2, 1596, 86, COLORS.rose, 6.5);

  ctx.textAlign = 'center';
  ctx.fillStyle = COLORS.burgundy;
  ctx.font = 'italic 500 66px "Cormorant Garamond", Georgia, serif';
  ctx.fillText(occasion, OUT_W / 2, 1716);

  // Brand line
  ctx.fillStyle = COLORS.ink;
  ctx.font = '400 24px "Jost Variable", Jost, sans-serif';
  ctx.fillText('ROSA CHARMOSA  ·  @ROSACHARMOSAVESTIDOS', OUT_W / 2, 1784);

  // Subtle date stamp
  const today = new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  }).format(new Date());
  ctx.fillStyle = 'rgba(90, 66, 72, 0.72)';
  ctx.font = '300 21px "Jost Variable", Jost, sans-serif';
  ctx.fillText(today, OUT_W / 2, 1830);
}

function renderClean(
  ctx: CanvasRenderingContext2D,
  source: HTMLCanvasElement,
  cssFilter: string,
  occasion: string
): void {
  drawCoverImage(ctx, source, 0, 0, OUT_W, OUT_H, cssFilter);

  // Very subtle bottom gradient for watermark legibility
  const botGrad = ctx.createLinearGradient(0, OUT_H - 260, 0, OUT_H);
  botGrad.addColorStop(0, 'rgba(42, 18, 22, 0)');
  botGrad.addColorStop(1, 'rgba(42, 18, 22, 0.65)');
  ctx.fillStyle = botGrad;
  ctx.fillRect(0, OUT_H - 260, OUT_W, 260);

  // Minimalist centered watermark at bottom
  drawTulip(ctx, OUT_W / 2, OUT_H - 160, 64, COLORS.goldLight, 6);

  ctx.textAlign = 'center';
  ctx.fillStyle = COLORS.cream;
  ctx.font = '400 44px "Cormorant Garamond", Georgia, serif';
  ctx.fillText('Rosa Charmosa', OUT_W / 2, OUT_H - 96);

  ctx.fillStyle = COLORS.goldLight;
  ctx.font = '400 20px "Jost Variable", Jost, sans-serif';
  ctx.fillText(`${occasion.toUpperCase()}  ·  @ROSACHARMOSAVESTIDOS`, OUT_W / 2, OUT_H - 58);
}

export function renderFramedPhoto(
  sourceCanvas: HTMLCanvasElement,
  options: {
    frame: FrameId;
    filter: FilterId;
    occasion: string;
  }
): HTMLCanvasElement {
  const out = document.createElement('canvas');
  out.width = OUT_W;
  out.height = OUT_H;
  const ctx = out.getContext('2d');
  if (!ctx) return out;

  const filterObj = FILTERS.find((f) => f.id === options.filter) ?? FILTERS[0];
  const cssFilter = filterObj.cssFilter;

  switch (options.frame) {
    case 'gala':
      renderGala(ctx, sourceCanvas, cssFilter, options.occasion);
      break;
    case 'capa':
      renderCapa(ctx, sourceCanvas, cssFilter, options.occasion);
      break;
    case 'polaroid':
      renderPolaroid(ctx, sourceCanvas, cssFilter, options.occasion);
      break;
    case 'clean':
      renderClean(ctx, sourceCanvas, cssFilter, options.occasion);
      break;
  }

  return out;
}
