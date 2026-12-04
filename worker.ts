import { handleWorkerApi, type EdgeEnv } from './server/edge/workerApp.ts';

function validateBackendOrigin(rawOrigin: string | undefined): URL | null {
  if (!rawOrigin) return null;
  let parsed: URL;
  try {
    parsed = new URL(rawOrigin.trim());
  } catch {
    return null;
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return null;
  }

  const host = parsed.hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '::1' ||
    host === '0.0.0.0' ||
    host.startsWith('10.') ||
    host.startsWith('192.168.') ||
    host.startsWith('169.254.') ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host)
  ) {
    return null;
  }

  return parsed;
}

export default {
  async fetch(request: Request, env: EdgeEnv): Promise<Response> {
    const url = new URL(request.url);
    const isApiOrWs =
      url.pathname.startsWith('/api/') ||
      url.pathname === '/api' ||
      url.pathname === '/ws';

    if (isApiOrWs) {
      const backendOrigin = validateBackendOrigin(env.BACKEND_ORIGIN);
      if (backendOrigin) {
        const targetUrl = new URL(url.pathname + url.search, backendOrigin);
        const proxiedHeaders = new Headers(request.headers);
        proxiedHeaders.set('x-forwarded-host', url.host);
        proxiedHeaders.set('x-forwarded-proto', url.protocol.replace(':', ''));

        if (request.headers.get('upgrade')?.toLowerCase() === 'websocket') {
          return fetch(targetUrl.toString(), { headers: proxiedHeaders });
        }

        const proxiedRequest = new Request(targetUrl.toString(), {
          method: request.method,
          headers: proxiedHeaders,
          body: request.method === 'GET' || request.method === 'HEAD' ? undefined : request.body,
          redirect: 'manual',
        });

        return fetch(proxiedRequest);
      }

      return handleWorkerApi(request, env);
    }

    if (env.ASSETS) {
      return env.ASSETS.fetch(request);
    }

    return new Response(
      JSON.stringify({ error: 'Static assets binding (ASSETS) is not configured.' }),
      {
        status: 500,
        headers: { 'content-type': 'application/json; charset=utf-8' },
      },
    );
  },
};
