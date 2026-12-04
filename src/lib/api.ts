export class ApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

let inMemoryToken: string | null = null;

export function setAuthToken(token: string | null): void {
  inMemoryToken = token;
}

export function getAuthToken(): string | null {
  return inMemoryToken;
}

const RAW_API_BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.trim() || '';
export const API_BASE_URL = RAW_API_BASE.replace(/\/+$/, '');

export function resolveApiUrl(path: string): string {
  if (/^https?:\/\//i.test(path)) return path;
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  return API_BASE_URL ? `${API_BASE_URL}${normalizedPath}` : normalizedPath;
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-Requested-With': 'fetch',
    ...(options.headers as Record<string, string> | undefined),
  };

  if (inMemoryToken) {
    headers.Authorization = `Bearer ${inMemoryToken}`;
  }

  const targetUrl = resolveApiUrl(path);
  const response = await fetch(targetUrl, {
    credentials: API_BASE_URL ? 'include' : 'same-origin',
    ...options,
    headers,
  });

  if (response.status === 405) {
    throw new ApiError(
      'Backend API is not active on this host (HTTP 405). Deploy with the Node.js server (server.ts) or configure BACKEND_ORIGIN / VITE_API_BASE_URL.',
      405,
    );
  }

  const contentType = (response.headers.get('content-type') || '').toLowerCase();
  const rawText = await response.text();
  const trimmed = rawText.trimStart();

  if (
    contentType.includes('text/html') ||
    trimmed.startsWith('<!doctype') ||
    trimmed.startsWith('<html') ||
    trimmed.startsWith('<')
  ) {
    throw new ApiError(
      'Backend API returned HTML instead of JSON. This static URL does not have the backend server running — configure BACKEND_ORIGIN or VITE_API_BASE_URL.',
      response.ok ? 502 : response.status,
    );
  }

  let data: ({ error?: string } & T) | null = null;
  if (rawText) {
    try {
      data = JSON.parse(rawText) as { error?: string } & T;
    } catch {
      throw new ApiError(
        response.ok
          ? 'Backend API returned an invalid non-JSON response.'
          : `Request failed (${response.status})`,
        response.ok ? 502 : response.status,
      );
    }
  }

  if (!response.ok) {
    throw new ApiError(data?.error || `Request failed (${response.status})`, response.status);
  }

  return (data ?? ({} as T));
}
