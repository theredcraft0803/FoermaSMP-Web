import { withBase } from './lib/base';
import type { AppData } from './types';

let csrfToken = '';

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

async function request<T>(method: string, url: string, body?: unknown): Promise<T> {
  const form = body instanceof FormData;
  const headers: Record<string, string> = { 'X-Requested-With': 'claimmap' };
  if (csrfToken) headers['X-CSRF-Token'] = csrfToken;
  if (body !== undefined && !form) headers['Content-Type'] = 'application/json';
  const response = await fetch(withBase(url), {
    method,
    headers,
    credentials: 'same-origin',
    body: form ? body : body === undefined ? undefined : JSON.stringify(body),
  }).catch(() => {
    throw new ApiError(0, 'Server nicht erreichbar');
  });
  const json = response.headers.get('content-type')?.includes('json') ? await response.json() : null;
  if (!response.ok) {
    const fallback =
      response.status === 413 ? 'Datei ist zu groß' : response.status === 429 ? 'Zu viele Anfragen, bitte kurz warten' : `Fehler ${response.status}`;
    throw new ApiError(response.status, json?.error ?? fallback);
  }
  return json as T;
}

interface Session {
  authenticated: boolean;
  csrfToken?: string;
}

const remember = (session: Session) => {
  csrfToken = session.csrfToken ?? '';
  return session.authenticated;
};

export const api = {
  data: async () => {
    const data = await request<AppData | null>('GET', '/api/data');
    if (!data) throw new ApiError(0, 'Der Server liefert keine Daten. Proxy-Einstellungen prüfen.');
    if (data.map) data.map.url = withBase(data.map.url);
    return data;
  },
  session: async () => remember(await request<Session>('GET', '/api/auth/session')),
  login: async (password: string) => remember(await request<Session>('POST', '/api/auth/login', { password })),
  logout: async () => {
    await request('POST', '/api/auth/logout');
    csrfToken = '';
  },
  admin: <T = void>(method: 'POST' | 'PUT' | 'DELETE', path: string, body?: unknown) =>
    request<T>(method, `/api/admin${path}`, body),
};
