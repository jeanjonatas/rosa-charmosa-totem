// Golden & rose festive sparkle burst overlay for the reveal moment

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
  shape: 'star' | 'circle' | 'ribbon';
}

const COLORS = ['#C9A961', '#E6D4A7', '#E9A8B8', '#F4D4DC', '#FBF7F4'];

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

export function launchSparkles(canvas: HTMLCanvasElement): () => void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return () => {};

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = canvas.clientWidth || 540;
  const h = canvas.clientHeight || 960;
  canvas.width = w * dpr;
  canvas.height = h * dpr;
  ctx.scale(dpr, dpr);

  const particles: Particle[] = [];
  const count = 85;
  const originX = w / 2;
  const originY = h * 0.42;

  for (let i = 0; i < count; i++) {
    const angle = Math.random() * Math.PI * 2;
    const speed = 2.5 + Math.random() * 8.5;
    const shapes: Particle['shape'][] = ['star', 'star', 'circle', 'ribbon'];
    particles.push({
      x: originX + (Math.random() - 0.5) * w * 0.35,
      y: originY + (Math.random() - 0.5) * h * 0.25,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 2.2,
      size: 4 + Math.random() * 7.5,
      color: COLORS[i % COLORS.length],
      alpha: 0.95,
      decay: 0.008 + Math.random() * 0.009,
      rotation: Math.random() * Math.PI * 2,
      vr: (Math.random() - 0.5) * 0.14,
      shape: shapes[i % shapes.length],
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
      p.vx *= 0.985;
      p.vy = p.vy * 0.985 + 0.12; // gentle champagne drift
      p.rotation += p.vr;
      p.alpha = Math.max(0, p.alpha - p.decay);

      ctx.save();
      ctx.globalAlpha = p.alpha;
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rotation);
      ctx.fillStyle = p.color;

      if (p.shape === 'star') {
        drawFourPointStar(ctx, p.size);
      } else if (p.shape === 'circle') {
        ctx.beginPath();
        ctx.arc(0, 0, p.size * 0.42, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillRect(-p.size * 0.7, -p.size * 0.22, p.size * 1.4, p.size * 0.44);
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
