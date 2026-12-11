// Production Cloudflare Pages Function for Phase 2 Virtual Try-On (FASHN v1.6 + Google Gemini Image)
// Configure Secrets in Cloudflare Pages -> Settings -> Environment Variables:
// - FASHN_API_KEY (for provider: "fashn")
// - GEMINI_API_KEY (for provider: "gemini")
// - TOTEM_PIN (optional store PIN protection)

interface Env {
  FASHN_API_KEY?: string;
  GEMINI_API_KEY?: string;
  TOTEM_PIN?: string;
}

interface PagesContext {
  request: Request;
  params: { id?: string | string[] };
  env: Env;
}

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, X-Totem-Pin',
};

function jsonRes(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json' },
  });
}

function buildStrictPrompt(dress: {
  nome?: string;
  corLabel?: string;
  modelagemLabel?: string;
}): string {
  return [
    `Virtual try-on photography task for a luxury evening dress boutique.`,
    `Image 1 is the customer. Image 2 is the catalog dress ("${dress.nome || 'Vestido de festa'}", color: ${dress.corLabel || 'original'}, silhouette: ${dress.modelagemLabel || 'original'}).`,
    `Replace ONLY the outfit worn by the person in Image 1 with the exact dress shown in Image 2.`,
    `STRICT NON-NEGOTIABLE PRESERVATION RULES:`,
    `1. FACE & IDENTITY: Keep the customer's exact face, facial features, expression, glasses, jewelry, and hair 100% IDENTICAL to Image 1. Do NOT beautify or alter facial identity.`,
    `2. EXACT REAL BODY SHAPE: Preserve the customer's EXACT real body shape, weight, waist, hips, shoulders, arms, height, and posture from Image 1. Do NOT slim, thin, reshape, or idealize her body.`,
    `3. EXACT SKIN TONE: Preserve the customer's EXACT natural skin tone and texture across face, neck, chest, and arms. Do NOT lighten, darken, or smooth skin.`,
    `4. ENVIRONMENT & LIGHTING: Keep the exact background, framing, and lighting of Image 1 unchanged.`,
    `5. DRESS FIDELITY: Transfer the exact color, neckline, fabric texture, embroidery, and drape of Image 2 naturally onto her real body.`,
    `Output a single realistic full-body 9:16 photograph.`,
  ].join('\n');
}

export async function onRequest(ctx: PagesContext): Promise<Response> {
  const { request, env, params } = ctx;
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: CORS });
  }

  if (env.TOTEM_PIN) {
    const providedPin = request.headers.get('X-Totem-Pin') || '';
    if (providedPin !== env.TOTEM_PIN) {
      return jsonRes({ error: 'PIN do totem inválido ou ausente.' }, 401);
    }
  }

  const rawId = Array.isArray(params.id) ? params.id[0] : params.id;

  // GET /api/tryon/:jobId -> Poll FASHN prediction status
  if (request.method === 'GET' && rawId) {
    if (!env.FASHN_API_KEY) {
      return jsonRes({ error: 'FASHN_API_KEY não configurada no servidor.' }, 503);
    }
    const res = await fetch(`https://api.fashn.ai/v1/status/${encodeURIComponent(rawId)}`, {
      headers: { Authorization: `Bearer ${env.FASHN_API_KEY}` },
    });
    if (!res.ok) return jsonRes({ error: 'Falha ao consultar FASHN.' }, res.status);
    const data = (await res.json()) as {
      status: string;
      output?: string[];
      error?: { message?: string } | string;
    };
    if (data.status === 'completed' && data.output?.[0]) {
      const out = data.output[0];
      const imageDataUrl =
        out.startsWith('data:') || out.startsWith('http') ? out : `data:image/png;base64,${out}`;
      return jsonRes({ status: 'completed', imageDataUrl });
    }
    if (data.status === 'failed') {
      const msg = typeof data.error === 'string' ? data.error : data.error?.message || 'Falha na FASHN.';
      return jsonRes({ status: 'failed', error: msg });
    }
    return jsonRes({ status: data.status || 'processing' });
  }

  // POST /api/tryon -> Start FASHN or run Gemini synchronously
  if (request.method === 'POST' && !rawId) {
    const payload = (await request.json()) as {
      provider?: 'fashn' | 'gemini';
      modelImageBase64?: string;
      garmentImageBase64?: string;
      dress?: { nome?: string; corLabel?: string; modelagemLabel?: string };
    };

    if (!payload.modelImageBase64 || !payload.garmentImageBase64) {
      return jsonRes({ error: 'Imagens obrigatórias ausentes.' }, 400);
    }

    if (payload.provider === 'fashn') {
      if (!env.FASHN_API_KEY) {
        return jsonRes({ error: 'FASHN_API_KEY não configurada no servidor.' }, 503);
      }
      const runRes = await fetch('https://api.fashn.ai/v1/run', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${env.FASHN_API_KEY}`,
        },
        body: JSON.stringify({
          model_name: 'tryon-v1.6',
          inputs: {
            model_image: `data:image/jpeg;base64,${payload.modelImageBase64}`,
            garment_image: `data:image/jpeg;base64,${payload.garmentImageBase64}`,
            category: 'one-pieces',
            mode: 'balanced',
            garment_photo_type: 'auto',
            moderation_level: 'strict',
            return_base64: true,
          },
        }),
      });
      if (!runRes.ok) {
        const txt = await runRes.text().catch(() => '');
        return jsonRes({ error: `Erro FASHN (${runRes.status}): ${txt.slice(0, 180)}` }, runRes.status);
      }
      const data = (await runRes.json()) as { id?: string };
      return jsonRes({ status: 'pending', jobId: data.id }, 202);
    }

    if (payload.provider === 'gemini') {
      if (!env.GEMINI_API_KEY) {
        return jsonRes({ error: 'GEMINI_API_KEY não configurada no servidor.' }, 503);
      }
      const res = await fetch('https://generativelanguage.googleapis.com/v1beta/interactions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': env.GEMINI_API_KEY,
        },
        body: JSON.stringify({
          model: 'gemini-3.1-flash-image',
          input: [
            { type: 'image', mime_type: 'image/jpeg', data: payload.modelImageBase64 },
            { type: 'image', mime_type: 'image/jpeg', data: payload.garmentImageBase64 },
            { type: 'text', text: buildStrictPrompt(payload.dress || {}) },
          ],
          response_format: {
            type: 'image',
            aspect_ratio: '9:16',
            image_size: '1K',
          },
        }),
      });
      if (!res.ok) {
        const txt = await res.text().catch(() => '');
        return jsonRes({ error: `Erro Gemini (${res.status}): ${txt.slice(0, 180)}` }, res.status);
      }
      const data = (await res.json()) as {
        output_image?: { data?: string; mime_type?: string };
        outputs?: Array<{ type?: string; data?: string; mime_type?: string }>;
      };
      const img = data.output_image?.data
        ? data.output_image
        : data.outputs?.find((o) => o.type === 'image' && o.data);
      if (!img?.data) {
        return jsonRes({ error: 'Gemini não retornou imagem.' }, 502);
      }
      return jsonRes({
        status: 'completed',
        imageDataUrl: `data:${img.mime_type || 'image/png'};base64,${img.data}`,
      });
    }

    return jsonRes({ error: 'Provedor inválido.' }, 400);
  }

  return jsonRes({ error: 'Method not allowed' }, 405);
}
