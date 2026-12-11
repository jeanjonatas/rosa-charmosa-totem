// Dual-provider Virtual Try-On client:
// - 'demo': Zero-cost local simulation to validate full UX, waiting showcase & comparison
// - 'gemini': Google Gemini Image (gemini-3.1-flash-image) with strict identity/body/skin preservation
// - 'fashn': FASHN AI v1.6 (tryon-v1.6) specialized fashion virtual try-on
//
// Security: In production (Cloudflare Pages), API keys stay server-side in functions/api/tryon/.
// For local/GitHub Pages evaluation, optional BYOK test keys are stored ONLY in sessionStorage.
import type { CatalogDress } from '~/utils/catalog';

export type TryOnProviderId = 'demo' | 'gemini' | 'fashn';
export type TryOnStatus = 'preparing' | 'queued' | 'processing' | 'completed' | 'error';

export interface TryOnResult {
  dress: CatalogDress;
  status: TryOnStatus;
  statusLabel: string;
  imageDataUrl?: string;
  error?: string;
  provider: TryOnProviderId;
  isDemo: boolean;
}

export interface TryOnOptions {
  provider: TryOnProviderId;
  geminiKey?: string;
  fashnKey?: string;
  totemPin?: string;
  signal?: AbortSignal;
  onProgress?: (status: TryOnStatus, label: string) => void;
}

export const STRICT_TRYON_PROMPT = (dress: CatalogDress): string =>
  [
    `Virtual try-on photography task for a luxury evening dress boutique.`,
    `Image 1 is the customer. Image 2 is the catalog dress ("${dress.nome}", color: ${dress.corLabel}, silhouette: ${dress.modelagemLabel}).`,
    `Replace ONLY the outfit worn by the person in Image 1 with the exact dress shown in Image 2.`,
    ``,
    `STRICT NON-NEGOTIABLE PRESERVATION RULES:`,
    `1. FACE & IDENTITY: Keep the customer's exact face, facial features, eyes, nose, mouth, expression, glasses, jewelry, and hairstyle 100% IDENTICAL to Image 1. Do NOT beautify, retouch, smooth, age, or alter facial identity in any way.`,
    `2. EXACT REAL BODY SHAPE: Preserve the customer's EXACT real body shape, weight, waist, hips, bust, shoulders, arms, height, and posture from Image 1. Do NOT slim, thin, reshape, elongate, or alter her body to look "more flattering" or idealized. Fit the dress naturally onto her exact real body as photographed.`,
    `3. EXACT SKIN TONE: Preserve the customer's EXACT natural skin tone, undertone, and texture across face, neck, chest, and arms. Do NOT lighten, darken, tan, or smooth her skin.`,
    `4. ENVIRONMENT & LIGHTING: Keep the exact background, camera angle, and ambient lighting of Image 1 unchanged.`,
    `5. DRESS FIDELITY: Transfer the exact color (${dress.corLabel}), neckline, fabric texture, embroidery, straps/sleeves, and drape of the dress in Image 2 with natural folds and shadows.`,
    `Output a single realistic full-body 9:16 photograph.`,
  ].join('\n');

const SESSION_KEYS = {
  provider: 'rc_tryon_provider',
  geminiKey: 'rc_tryon_gemini_key',
  fashnKey: 'rc_tryon_fashn_key',
};

export function loadSavedTryOnConfig(): {
  provider: TryOnProviderId;
  geminiKey: string;
  fashnKey: string;
} {
  if (typeof window === 'undefined') {
    return { provider: 'demo', geminiKey: '', fashnKey: '' };
  }
  const savedProv = sessionStorage.getItem(SESSION_KEYS.provider) as TryOnProviderId | null;
  const provider: TryOnProviderId =
    savedProv === 'gemini' || savedProv === 'fashn' || savedProv === 'demo' ? savedProv : 'demo';
  return {
    provider,
    geminiKey: sessionStorage.getItem(SESSION_KEYS.geminiKey) || '',
    fashnKey: sessionStorage.getItem(SESSION_KEYS.fashnKey) || '',
  };
}

export function saveTryOnConfig(cfg: {
  provider: TryOnProviderId;
  geminiKey: string;
  fashnKey: string;
}): void {
  if (typeof window === 'undefined') return;
  sessionStorage.setItem(SESSION_KEYS.provider, cfg.provider);
  if (cfg.geminiKey.trim()) sessionStorage.setItem(SESSION_KEYS.geminiKey, cfg.geminiKey.trim());
  else sessionStorage.removeItem(SESSION_KEYS.geminiKey);
  if (cfg.fashnKey.trim()) sessionStorage.setItem(SESSION_KEYS.fashnKey, cfg.fashnKey.trim());
  else sessionStorage.removeItem(SESSION_KEYS.fashnKey);
}

/** Resizes a canvas to JPEG base64 (max 1024px) for fast, high-quality API transmission */
export function canvasToJpegBase64(source: HTMLCanvasElement, maxSide = 1024): {
  base64: string;
  dataUrl: string;
} {
  const sw = source.width;
  const sh = source.height;
  const scale = Math.min(1, maxSide / Math.max(sw, sh));
  const dw = Math.round(sw * scale);
  const dh = Math.round(sh * scale);

  const out = document.createElement('canvas');
  out.width = dw;
  out.height = dh;
  const ctx = out.getContext('2d');
  ctx?.drawImage(source, 0, 0, dw, dh);
  const dataUrl = out.toDataURL('image/jpeg', 0.9);
  return { dataUrl, base64: dataUrl.split(',')[1] || '' };
}

/** Loads a dress image URL and converts to JPEG base64 (avoids webp incompatibilities in VTON APIs) */
async function dressImageToJpegBase64(url: string): Promise<{ base64: string; dataUrl: string }> {
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.crossOrigin = 'anonymous';
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Não foi possível carregar a foto do vestido do catálogo.'));
    el.src = url;
  });

  const c = document.createElement('canvas');
  c.width = img.naturalWidth;
  c.height = img.naturalHeight;
  c.getContext('2d')?.drawImage(img, 0, 0);
  return canvasToJpegBase64(c, 1024);
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('Aborted', 'AbortError'));
      return;
    }
    const id = window.setTimeout(resolve, ms);
    signal?.addEventListener(
      'abort',
      () => {
        window.clearTimeout(id);
        reject(new DOMException('Aborted', 'AbortError'));
      },
      { once: true }
    );
  });
}

/** Renders a realistic local demo preview card (zero cost) so full UX can be tested */
async function buildDemoSimulationImage(
  customerCanvas: HTMLCanvasElement,
  dress: CatalogDress
): Promise<string> {
  const w = 900;
  const h = 1600;
  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  const ctx = out.getContext('2d');
  if (!ctx) return '';

  // Draw customer photo cover-fit (preserving her real image untouched)
  const sw = customerCanvas.width;
  const sh = customerCanvas.height;
  const targetRatio = w / h;
  const srcRatio = sw / sh;
  let sx = 0;
  let sy = 0;
  let sWidth = sw;
  let sHeight = sh;
  if (srcRatio > targetRatio) {
    sWidth = sh * targetRatio;
    sx = (sw - sWidth) / 2;
  } else {
    sHeight = sw / targetRatio;
    sy = (sh - sHeight) / 2;
  }
  ctx.drawImage(customerCanvas, sx, sy, sWidth, sHeight, 0, 0, w, h);

  // Elegant bottom vignette
  const grad = ctx.createLinearGradient(0, h - 540, 0, h);
  grad.addColorStop(0, 'rgba(42, 18, 22, 0)');
  grad.addColorStop(0.45, 'rgba(42, 18, 22, 0.82)');
  grad.addColorStop(1, 'rgba(30, 12, 16, 0.96)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, h - 540, w, 540);

  // Inset card showing the selected catalog dress
  try {
    const dressImg = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.crossOrigin = 'anonymous';
      el.onload = () => resolve(el);
      el.onerror = () => reject();
      el.src = dress.imagens[0];
    });
    const cw = 260;
    const ch = 360;
    const cx = w - cw - 44;
    const cy = h - ch - 110;
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.55)';
    ctx.shadowBlur = 24;
    ctx.fillStyle = '#3F1A20';
    ctx.fillRect(cx - 6, cy - 6, cw + 12, ch + 12);
    ctx.restore();
    ctx.drawImage(dressImg, cx, cy, cw, ch);
    ctx.strokeStyle = '#E6D4A7';
    ctx.lineWidth = 3;
    ctx.strokeRect(cx, cy, cw, ch);
  } catch {
    // Ignore inset load failure
  }

  // Demo badge + dress details
  ctx.fillStyle = 'rgba(63, 26, 32, 0.88)';
  ctx.fillRect(40, 44, 430, 56);
  ctx.strokeStyle = '#C9A961';
  ctx.lineWidth = 2;
  ctx.strokeRect(40, 44, 430, 56);
  ctx.fillStyle = '#E6D4A7';
  ctx.font = '500 22px "Jost Variable", Jost, sans-serif';
  ctx.fillText('MODO DEMO · ATIVE IA EM ⚙', 64, 80);

  ctx.fillStyle = '#E6D4A7';
  ctx.font = '500 26px "Jost Variable", Jost, sans-serif';
  ctx.fillText(dress.codigo, 46, h - 246);

  ctx.fillStyle = '#FBF7F4';
  ctx.font = '400 54px "Cormorant Garamond", Georgia, serif';
  ctx.fillText(dress.nome, 46, h - 184);

  ctx.fillStyle = '#F4D4DC';
  ctx.font = '300 26px "Jost Variable", Jost, sans-serif';
  ctx.fillText(`${dress.corLabel} · ${dress.modelagemLabel}`, 46, h - 134);

  ctx.fillStyle = 'rgba(251, 247, 244, 0.72)';
  ctx.font = '300 21px "Jost Variable", Jost, sans-serif';
  ctx.fillText('Conecte sua chave Gemini ou FASHN em ⚙ para gerar com IA real.', 46, h - 68);

  return out.toDataURL('image/jpeg', 0.9);
}

/** Runs via Cloudflare Pages Function (/api/tryon) when PUBLIC_TRYON_API_URL is configured */
async function runViaBackend(
  apiBase: string,
  customerCanvas: HTMLCanvasElement,
  dress: CatalogDress,
  opts: TryOnOptions
): Promise<string> {
  opts.onProgress?.('preparing', 'Preparando sua foto...');
  const modelImg = canvasToJpegBase64(customerCanvas, 1024);
  const dressImg = await dressImageToJpegBase64(dress.imagens[0]);

  opts.onProgress?.('queued', 'Enviando ao ateliê digital...');
  const startRes = await fetch(`${apiBase}/tryon`, {
    method: 'POST',
    signal: opts.signal,
    headers: {
      'Content-Type': 'application/json',
      ...(opts.totemPin ? { 'X-Totem-Pin': opts.totemPin } : {}),
    },
    body: JSON.stringify({
      provider: opts.provider,
      modelImageBase64: modelImg.base64,
      garmentImageBase64: dressImg.base64,
      dress: {
        codigo: dress.codigo,
        nome: dress.nome,
        corLabel: dress.corLabel,
        modelagemLabel: dress.modelagemLabel,
      },
    }),
  });

  if (!startRes.ok) {
    const errText = await startRes.text().catch(() => '');
    throw new Error(errText || `Erro no servidor (${startRes.status})`);
  }

  const startData = (await startRes.json()) as {
    status: 'completed' | 'pending';
    imageDataUrl?: string;
    jobId?: string;
    error?: string;
  };

  if (startData.status === 'completed' && startData.imageDataUrl) {
    return startData.imageDataUrl;
  }

  if (startData.status === 'pending' && startData.jobId) {
    for (let attempt = 0; attempt < 45; attempt++) {
      await sleep(1600, opts.signal);
      opts.onProgress?.('processing', 'Ajustando tecido e caimento...');
      const pollRes = await fetch(`${apiBase}/tryon/${encodeURIComponent(startData.jobId)}`, {
        signal: opts.signal,
      });
      if (!pollRes.ok) throw new Error('Falha ao consultar status da geração.');
      const pollData = (await pollRes.json()) as {
        status: string;
        imageDataUrl?: string;
        error?: string;
      };
      if (pollData.status === 'completed' && pollData.imageDataUrl) {
        return pollData.imageDataUrl;
      }
      if (pollData.status === 'failed') {
        throw new Error(pollData.error || 'A IA não conseguiu gerar esta combinação.');
      }
    }
    throw new Error('Tempo limite excedido ao gerar a imagem.');
  }

  throw new Error(startData.error || 'Resposta inesperada do servidor.');
}

/** Direct browser call to Google Gemini Interactions API (for BYOK evaluation) */
async function runGeminiDirect(
  customerCanvas: HTMLCanvasElement,
  dress: CatalogDress,
  opts: TryOnOptions
): Promise<string> {
  const key = opts.geminiKey?.trim();
  if (!key) {
    throw new Error('Cole sua Gemini API Key em ⚙ Ajustes do Totem ou use o Modo Demo.');
  }

  opts.onProgress?.('preparing', 'Preparando fotos com proteção de identidade...');
  const modelImg = canvasToJpegBase64(customerCanvas, 1024);
  const dressImg = await dressImageToJpegBase64(dress.imagens[0]);

  opts.onProgress?.('processing', 'Gemini vestindo o modelo do catálogo...');
  const res = await fetch('https://generativelanguage.googleapis.com/v1beta/interactions', {
    method: 'POST',
    signal: opts.signal,
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': key,
    },
    body: JSON.stringify({
      model: 'gemini-3.1-flash-image',
      input: [
        { type: 'image', mime_type: 'image/jpeg', data: modelImg.base64 },
        { type: 'image', mime_type: 'image/jpeg', data: dressImg.base64 },
        { type: 'text', text: STRICT_TRYON_PROMPT(dress) },
      ],
      response_format: {
        type: 'image',
        aspect_ratio: '9:16',
        image_size: '1K',
      },
    }),
  });

  if (!res.ok) {
    const errBody = await res.text().catch(() => '');
    if (res.status === 429 || errBody.includes('quota') || errBody.includes('RESOURCE_EXHAUSTED')) {
      throw new Error(
        'Sua chave Gemini retornou limite/quota 0 para geração de imagem. Verifique se o faturamento/créditos estão ativos no Google AI Studio.'
      );
    }
    throw new Error(`Erro Gemini (${res.status}): ${errBody.slice(0, 160)}`);
  }

  const data = (await res.json()) as {
    output_image?: { data?: string; mime_type?: string };
    outputs?: Array<{ type?: string; data?: string; mime_type?: string }>;
  };

  if (data.output_image?.data) {
    const mime = data.output_image.mime_type || 'image/png';
    return `data:${mime};base64,${data.output_image.data}`;
  }

  const imgOut = data.outputs?.find((o) => o.type === 'image' && o.data);
  if (imgOut?.data) {
    const mime = imgOut.mime_type || 'image/png';
    return `data:${mime};base64,${imgOut.data}`;
  }

  throw new Error('O Gemini não retornou imagem para esta combinação. Tente outra foto com melhor iluminação.');
}

/** Direct browser call to FASHN v1.6 API (for BYOK evaluation; note CORS may require Cloudflare proxy) */
async function runFashnDirect(
  customerCanvas: HTMLCanvasElement,
  dress: CatalogDress,
  opts: TryOnOptions
): Promise<string> {
  const key = opts.fashnKey?.trim();
  if (!key) {
    throw new Error('Cole sua FASHN API Key em ⚙ Ajustes do Totem ou use o Modo Demo.');
  }

  opts.onProgress?.('preparing', 'Preparando fotos para FASHN v1.6...');
  const modelImg = canvasToJpegBase64(customerCanvas, 1024);
  const dressImg = await dressImageToJpegBase64(dress.imagens[0]);

  let runRes: Response;
  try {
    opts.onProgress?.('queued', 'Enviando para FASHN v1.6...');
    runRes = await fetch('https://api.fashn.ai/v1/run', {
      method: 'POST',
      signal: opts.signal,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${key}`,
      },
      body: JSON.stringify({
        model_name: 'tryon-v1.6',
        inputs: {
          model_image: modelImg.dataUrl,
          garment_image: dressImg.dataUrl,
          category: 'one-pieces',
          mode: 'balanced',
          garment_photo_type: 'auto',
          moderation_level: 'strict',
          return_base64: true,
        },
      }),
    });
  } catch (err) {
    if ((err as Error)?.name === 'AbortError') throw err;
    throw new Error(
      'A FASHN bloqueou a chamada direta do navegador (CORS). Publique na Cloudflare Pages (functions/api/tryon) para usar a FASHN API.'
    );
  }

  if (!runRes.ok) {
    const errBody = await runRes.text().catch(() => '');
    throw new Error(`Erro FASHN (${runRes.status}): ${errBody.slice(0, 160)}`);
  }

  const runData = (await runRes.json()) as { id?: string; error?: string };
  if (!runData.id) throw new Error(runData.error || 'FASHN não retornou ID de processamento.');

  for (let attempt = 0; attempt < 45; attempt++) {
    await sleep(1600, opts.signal);
    const statusRes = await fetch(`https://api.fashn.ai/v1/status/${encodeURIComponent(runData.id)}`, {
      signal: opts.signal,
      headers: { Authorization: `Bearer ${key}` },
    });
    if (!statusRes.ok) throw new Error('Falha ao consultar status na FASHN.');

    const statusData = (await statusRes.json()) as {
      status: string;
      output?: string[];
      error?: { message?: string } | string;
    };

    if (statusData.status === 'in_queue' || statusData.status === 'starting') {
      opts.onProgress?.('queued', 'Na fila do ateliê FASHN...');
    } else if (statusData.status === 'processing') {
      opts.onProgress?.('processing', 'FASHN ajustando tecido e caimento...');
    } else if (statusData.status === 'completed' && statusData.output?.[0]) {
      const out = statusData.output[0];
      return out.startsWith('data:') || out.startsWith('http')
        ? out
        : `data:image/png;base64,${out}`;
    } else if (statusData.status === 'failed') {
      const msg =
        typeof statusData.error === 'string'
          ? statusData.error
          : statusData.error?.message || 'Falha na geração FASHN.';
      throw new Error(msg);
    }
  }

  throw new Error('Tempo limite excedido aguardando a FASHN.');
}

/** Unified entrypoint to generate a virtual try-on for one catalog dress */
export async function generateVirtualTryOn(
  customerCanvas: HTMLCanvasElement,
  dress: CatalogDress,
  opts: TryOnOptions,
  staggerIndex = 0
): Promise<TryOnResult> {
  try {
    if (opts.provider === 'demo') {
      opts.onProgress?.('preparing', 'Analisando postura e luz...');
      await sleep(1800 + staggerIndex * 900, opts.signal);
      opts.onProgress?.('processing', 'Ajustando tecido e caimento...');
      await sleep(3200 + staggerIndex * 1800, opts.signal);
      const demoUrl = await buildDemoSimulationImage(customerCanvas, dress);
      opts.onProgress?.('completed', 'Pronto!');
      return {
        dress,
        status: 'completed',
        statusLabel: 'Pronto!',
        imageDataUrl: demoUrl,
        provider: 'demo',
        isDemo: true,
      };
    }

    const backendBase = (import.meta.env.PUBLIC_TRYON_API_URL || '').trim().replace(/\/$/, '');
    let imageDataUrl: string;

    if (backendBase) {
      imageDataUrl = await runViaBackend(backendBase, customerCanvas, dress, opts);
    } else if (opts.provider === 'gemini') {
      imageDataUrl = await runGeminiDirect(customerCanvas, dress, opts);
    } else {
      imageDataUrl = await runFashnDirect(customerCanvas, dress, opts);
    }

    opts.onProgress?.('completed', 'Pronto!');
    return {
      dress,
      status: 'completed',
      statusLabel: 'Pronto!',
      imageDataUrl,
      provider: opts.provider,
      isDemo: false,
    };
  } catch (err) {
    if ((err as Error)?.name === 'AbortError') throw err;
    const msg = (err as Error)?.message || 'Erro ao gerar simulação.';
    opts.onProgress?.('error', msg);
    return {
      dress,
      status: 'error',
      statusLabel: 'Falhou',
      error: msg,
      provider: opts.provider,
      isDemo: false,
    };
  }
}
