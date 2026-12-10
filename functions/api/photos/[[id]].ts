// Ready-to-deploy Cloudflare Pages Function for temporary 24h photo transfer (LGPD)
// Bind an R2 bucket named PHOTOS_BUCKET in Cloudflare Pages -> Settings -> Functions -> R2 bucket bindings
// and configure an R2 Lifecycle Rule to auto-delete objects after 1 day (24h).

interface R2ObjectBody {
  body: ReadableStream;
  httpMetadata?: { contentType?: string };
}

interface R2BucketLike {
  put(key: string, value: ArrayBuffer, options?: { httpMetadata?: { contentType?: string } }): Promise<void>;
  get(key: string): Promise<R2ObjectBody | null>;
  delete(key: string): Promise<void>;
}

interface PagesContext {
  request: Request;
  params: { id?: string | string[] };
  env: { PHOTOS_BUCKET?: R2BucketLike };
}

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

export async function onRequest(ctx: PagesContext): Promise<Response> {
  const { request, env, params } = ctx;
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: CORS });
  }

  const bucket = env.PHOTOS_BUCKET;
  if (!bucket) {
    return new Response(JSON.stringify({ error: 'PHOTOS_BUCKET not configured' }), {
      status: 503,
      headers: { ...CORS, 'Content-Type': 'application/json' },
    });
  }

  const rawId = Array.isArray(params.id) ? params.id[0] : params.id;

  // POST /api/photos -> upload PNG, return unguessable token
  if (request.method === 'POST' && !rawId) {
    const id = crypto.randomUUID().replace(/-/g, '').slice(0, 16);
    const bytes = await request.arrayBuffer();
    if (bytes.byteLength > 10 * 1024 * 1024) {
      return new Response(JSON.stringify({ error: 'File too large' }), {
        status: 413,
        headers: { ...CORS, 'Content-Type': 'application/json' },
      });
    }
    await bucket.put(`totem/${id}.png`, bytes, {
      httpMetadata: { contentType: 'image/png' },
    });
    return new Response(JSON.stringify({ id }), {
      status: 201,
      headers: { ...CORS, 'Content-Type': 'application/json' },
    });
  }

  // GET /api/photos/:id -> download PNG
  if (request.method === 'GET' && rawId) {
    const obj = await bucket.get(`totem/${rawId}.png`);
    if (!obj) {
      return new Response('Not found or expired', { status: 404, headers: CORS });
    }
    return new Response(obj.body, {
      status: 200,
      headers: {
        ...CORS,
        'Content-Type': obj.httpMetadata?.contentType || 'image/png',
        'Cache-Control': 'private, max-age=300',
      },
    });
  }

  // DELETE /api/photos/:id -> immediate LGPD deletion
  if (request.method === 'DELETE' && rawId) {
    await bucket.delete(`totem/${rawId}.png`);
    return new Response(JSON.stringify({ deleted: true }), {
      status: 200,
      headers: { ...CORS, 'Content-Type': 'application/json' },
    });
  }

  return new Response('Method not allowed', { status: 405, headers: CORS });
}
