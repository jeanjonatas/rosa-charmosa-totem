// Festive Rosa Charmosa sparkle + blooming rose mark burst overlay
import { asset } from '~/utils/asset';

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  alpha: number;
  decay: number;
  rotation: number;
  vr: number;
  shape: 'star' | 'circle' | 'petal' | 'rose';
}

const COLORS = ['#C9A961', '#E6D4A7', '#E9A8B8', '#F4D4DC', '#FBF7F4'];

let cachedRoseImg: HTMLImageElement | null = null;
function getRoseImage(): HTMLImageElement | null {
  if (typeof window === 'undefined') return null;
  if (!cachedRoseImg) {
    const img = new Image();
    img.src = asset('/logo/tulipa-mark-160.webp');
    cachedRoseImg = img;
  }
  return cachedRoseImg.complete && cachedRoseImg.naturalWidth > 0 ? cachedRoseImg : null;
}

// Pre-warm rose image on module load
if (typeof window !== 'undefined') {
  getRoseImage();
}

function drawFourPointStar(ctx: CanvasRenderingContext2D, r: number): void {
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const rad = i % 2 === 0 ? r : r * 0.32;
    const angle = (i * Math.PI) / 4;
    const x = Math.cos(angle) * rad;
    const y = Math.sin(angle) * rad;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fill();
}

function drawRosePetal(ctx: CanvasRenderingContext2D, size: number): void {
  ctx.beginPath();
  ctx.moveTo(0, -size);
  ctx.bezierCurveTo(size * 0.85, -size * 0.4, size * 0.75, size * 0.75, 0, size);
  ctx.bezierCurveTo(-size * 0.75, size * 0.75, -size * 0.85, -size * 0.4, 0, -size);
  ctx.closePath();
  ctx.fill();
}

export function launchSparkles(canvas: HTMLCanvasElement): () => void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return () => {};

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = canvas.clientWidth || 540;
  const h = canvas.clientHeight || 960;
  canvas.width = w * dpr;
  canvas.height = h * dpr;
  ctx.scale(dpr, dpr);

  const roseImg = getRoseImage();
  const particles: Particle[] = [];
  const count = 90;
  const originX = w / 2;
  const originY = h * 0.4;

  for (let i = 0; i < count; i++) {
    const angle = Math.random() * Math.PI * 2;
    const speed = 2.4 + Math.random() * 8.2;
    const isRose = roseImg && i % 7 === 0;
    const shapes: Particle['shape'][] = ['star', 'petal', 'petal', 'circle'];
    particles.push({
      x: originX + (Math.random() - 0.5) * w * 0.36,
      y: originY + (Math.random() - 0.5) * h * 0.24,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 2.6,
      size: isRose ? 18 + Math.random() * 14 : 4.5 + Math.random() * 7.5,
      color: COLORS[i % COLORS.length],
      alpha: 0.96,
      decay: isRose ? 0.007 + Math.random() * 0.006 : 0.009 + Math.random() * 0.009,
      rotation: (Math.random() - 0.5) * 0.8,
      vr: (Math.random() - 0.5) * (isRose ? 0.06 : 0.13),
      shape: isRose ? 'rose' : shapes[i % shapes.length],
    });
  }

  let rafId = 0;
  let stopped = false;

  const tick = () => {
    if (stopped) return;
    ctx.clearRect(0, 0, w, h);
    let alive = 0;

    for (const p of particles) {
      if (p.alpha <= 0.01) continue;
      alive++;
      p.x += p.vx;
      p.y += p.vy;
      p.vx *= 0.984;
      p.vy = p.vy * 0.984 + 0.11;
      p.rotation += p.vr;
      p.alpha = Math.max(0, p.alpha - p.decay);

      ctx.save();
      ctx.globalAlpha = p.alpha;
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rotation);

      if (p.shape === 'rose' && roseImg) {
        const aspect = roseImg.naturalWidth / roseImg.naturalHeight;
        const rh = p.size * 1.45;
        const rw = rh * aspect;
        ctx.drawImage(roseImg, -rw / 2, -rh / 2, rw, rh);
      } else {
        ctx.fillStyle = p.color;
        if (p.shape === 'star') {
          drawFourPointStar(ctx, p.size);
        } else if (p.shape === 'petal') {
          drawRosePetal(ctx, p.size * 0.9);
        } else {
          ctx.beginPath();
          ctx.arc(0, 0, p.size * 0.42, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();
    }

    if (alive > 0) {
      rafId = requestAnimationFrame(tick);
    } else {
      ctx.clearRect(0, 0, w, h);
    }
  };

  rafId = requestAnimationFrame(tick);

  return () => {
    stopped = true;
    cancelAnimationFrame(rafId);
    ctx.clearRect(0, 0, w, h);
  };
}
