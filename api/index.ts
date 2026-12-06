import { handleWorkerApi, type EdgeEnv } from '../server/edge/workerApp.ts';

function getAllowedCorsOrigin(request: Request): string | null {
  const origin = request.headers.get('origin');
  if (!origin) return null;

  let parsedOrigin: string;
  try {
    parsedOrigin = new URL(origin).origin;
  } catch {
    return null;
  }

  const host = request.headers.get('x-forwarded-host') || request.headers.get('host');
  if (host) {
    try {
      if (new URL(parsedOrigin).host === host) {
        return parsedOrigin;
      }
    } catch {
      // Fall through to explicit allowlist
    }
  }

  const rawAllowed = process.env.ALLOWED_ORIGINS || '';
  for (const entry of rawAllowed.split(',')) {
    const trimmed = entry.trim();
    if (!trimmed) continue;
    try {
      if (new URL(trimmed).origin === parsedOrigin) {
        return parsedOrigin;
      }
    } catch {
      // Ignore malformed origin entry
    }
  }

  return null;
}

function buildCorsHeaders(allowedOrigin: string | null): Record<string, string> {
  const headers: Record<string, string> = {
    Vary: 'Origin',
  };
  if (allowedOrigin) {
    headers['Access-Control-Allow-Origin'] = allowedOrigin;
    headers['Access-Control-Allow-Credentials'] = 'true';
    headers['Access-Control-Allow-Headers'] = 'Content-Type, Authorization, X-Requested-With';
    headers['Access-Control-Allow-Methods'] = 'GET, POST, PUT, PATCH, DELETE, OPTIONS';
  }
  return headers;
}

function normalizeVercelRequestUrl(request: Request): URL {
  const url = new URL(request.url);
  const vercelPath = url.searchParams.get('__vercel_path');

  if (vercelPath !== null) {
    url.searchParams.delete('__vercel_path');
    if (url.pathname === '/api/index' || url.pathname === '/api/index/') {
      const cleaned = vercelPath.replace(/^\/+/, '');
      url.pathname = cleaned ? `/api/${cleaned}` : '/api';
    }
  } else if (url.pathname === '/api/index' || url.pathname === '/api/index/') {
    url.pathname = '/api';
  }

  return url;
}

export default {
  async fetch(request: Request): Promise<Response> {
    const allowedOrigin = getAllowedCorsOrigin(request);
    const corsHeaders = buildCorsHeaders(allowedOrigin);

    if (request.method.toUpperCase() === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders });
    }

    const normalizedUrl = normalizeVercelRequestUrl(request);
    const method = request.method.toUpperCase();
    const hasBody = method !== 'GET' && method !== 'HEAD';
    const bodyBuffer = hasBody ? await request.arrayBuffer() : undefined;

    const forwardedRequest = new Request(normalizedUrl.toString(), {
      method,
      headers: request.headers,
      body: hasBody && bodyBuffer && bodyBuffer.byteLength > 0 ? bodyBuffer : undefined,
    });

    const env: EdgeEnv = {
      SESSION_SECRET: process.env.SESSION_SECRET,
      ADMIN_ACCESS_CODE: process.env.ADMIN_ACCESS_CODE,
      ADMIN_BOOTSTRAP_SECRET: process.env.ADMIN_BOOTSTRAP_SECRET,
      GEMINI_API_KEY: process.env.GEMINI_API_KEY,
      SUPABASE_URL: process.env.SUPABASE_URL,
      SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
    };

    const apiResponse = await handleWorkerApi(forwardedRequest, env);
    const responseHeaders = new Headers(apiResponse.headers);
    for (const [k, v] of Object.entries(corsHeaders)) {
      if (k === 'Vary') {
        const existing = responseHeaders.get('Vary');
        responseHeaders.set('Vary', existing ? `${existing}, ${v}` : v);
      } else {
        responseHeaders.set(k, v);
      }
    }

    return new Response(apiResponse.body, {
      status: apiResponse.status,
      statusText: apiResponse.statusText,
      headers: responseHeaders,
    });
  },
};
