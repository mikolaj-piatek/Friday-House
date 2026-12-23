// Fetch wrapper for the JSON API. Errors carry a Polish, user-facing message.

export class ApiError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

// The auth gate listens here: 401 means the session ended (idle, revoked, locked elsewhere).
let onUnauthorized: () => void = () => {};
export function setUnauthorizedHandler(handler: () => void): void {
  onUnauthorized = handler;
}

const NETWORK_MESSAGE = 'Brak połączenia z serwerem. Sprawdź sieć lub VPN i spróbuj ponownie.';

// Away from home the server's address may not answer at all, so never wait for long.
const TIMEOUT_MS = 8_000;

// background: sent by the app itself, not by a tap; does not keep an idle session alive.
type Options = { background?: boolean; timeoutMs?: number };

async function request<T>(method: string, url: string, body?: unknown, options: Options = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, {
      method,
      credentials: 'same-origin',
      headers: {
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...(options.background ? { 'X-Background': '1' } : {}),
      },
      signal: AbortSignal.timeout(options.timeoutMs ?? TIMEOUT_MS),
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, NETWORK_MESSAGE);
  }
  if (res.status === 204) return undefined as T;
  let data: unknown = null;
  try {
    data = await res.json();
  } catch {
    // Non-JSON response; handled below.
  }
  if (!res.ok) {
    if (res.status === 401) onUnauthorized();
    const msg = data && typeof data === 'object' && 'error' in data && typeof data.error === 'string'
      ? data.error
      : 'Coś poszło nie tak. Spróbuj ponownie za chwilę.';
    throw new ApiError(res.status, msg);
  }
  return data as T;
}

export const http = {
  get: <T>(url: string, options?: Options) => request<T>('GET', url, undefined, options),
  post: <T>(url: string, body?: unknown, options?: Options) => request<T>('POST', url, body ?? {}, options),
  put: <T>(url: string, body?: unknown) => request<T>('PUT', url, body ?? {}),
  patch: <T>(url: string, body?: unknown) => request<T>('PATCH', url, body ?? {}),
  del: <T>(url: string) => request<T>('DELETE', url),
};

// Base URL of a module's API, matching the server's /api/m/<id>.
export function moduleUrl(moduleId: string, path = ''): string {
  return `/api/m/${moduleId}${path}`;
}
