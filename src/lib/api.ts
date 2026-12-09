import { downloadClientXlsxWorkbook } from './xlsxBuilder';

const RAW_API_BASE = (
  (import.meta as unknown as { env?: Record<string, string | undefined> }).env?.VITE_API_BASE_URL || ''
)
  .trim()
  .replace(/\/+$/, '');

const RAW_WS_BASE = (
  (import.meta as unknown as { env?: Record<string, string | undefined> }).env?.VITE_WS_BASE_URL || ''
)
  .trim()
  .replace(/\/+$/, '');

function resolveApiOrigin(): string {
  if (!RAW_API_BASE) return '';
  try {
    const parsed = new URL(RAW_API_BASE);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.origin;
    }
  } catch {
    // fallback to same-origin when invalid
  }
  return '';
}

function resolveExplicitWsBase(): string {
  if (!RAW_WS_BASE) return '';
  try {
    const parsed = new URL(RAW_WS_BASE);
    if (parsed.protocol === 'wss:' || parsed.protocol === 'ws:') {
      return `${parsed.protocol}//${parsed.host}`;
    }
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return `${parsed.protocol === 'https:' ? 'wss:' : 'ws:'}//${parsed.host}`;
    }
  } catch {
    // ignore invalid VITE_WS_BASE_URL
  }
  return '';
}

export function getApiOrigin(): string {
  const configured = resolveApiOrigin();
  if (configured) return configured;
  return typeof window !== 'undefined' && window.location?.origin ? window.location.origin : '';
}

export function resolveApiUrl(path: string): string {
  const normalizedPath = path.startsWith('/api')
    ? path
    : `/api/v1${path.startsWith('/') ? path : `/${path}`}`;
  const origin = resolveApiOrigin();
  return origin ? `${origin}${normalizedPath}` : normalizedPath;
}

export function resolveWebSocketUrlWithTicket(ticket: string): string {
  const explicitWs = resolveExplicitWsBase();
  const configured = resolveApiOrigin();
  let wsBase = explicitWs;
  if (!wsBase && configured) {
    const u = new URL(configured);
    const wsProto = u.protocol === 'https:' ? 'wss:' : 'ws:';
    wsBase = `${wsProto}//${u.host}`;
  } else if (!wsBase && typeof window !== 'undefined') {
    const wsProto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    wsBase = `${wsProto}//${window.location.host}`;
  }
  return `${wsBase}/ws?ticket=${encodeURIComponent(ticket)}`;
}

// Held strictly in JS memory (never written to web storage; HttpOnly cookie restores sessions on reload)
let memoryToken: string | null = null;

export function setAuthToken(token: string | null) {
  memoryToken = token;
}

export function getAuthToken(): string | null {
  return memoryToken;
}

export async function fetchWsTicket(): Promise<string | null> {
  try {
    const res = await api.post<{ ticket?: string }>('/auth/ws-ticket', {});
    return res?.ticket || null;
  } catch {
    return null;
  }
}

async function request<T>(method: string, path: string, body?: unknown, isFormData = false): Promise<T> {
  const headers: Record<string, string> = {
    'X-Requested-With': 'EASYFIRMS-SPA',
  };
  if (memoryToken) {
    headers['Authorization'] = `Bearer ${memoryToken}`;
  }
  if (!isFormData && body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  const res = await fetch(resolveApiUrl(path), {
    method,
    headers,
    credentials: 'include',
    body: isFormData ? (body as FormData) : body !== undefined ? JSON.stringify(body) : undefined,
  });

  const nextExpiry = res.headers.get('x-session-expires-at');
  if (nextExpiry && typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('easyfirms:session-extended', { detail: nextExpiry }));
  }

  const contentType = res.headers.get('content-type') || '';
  if (!res.ok) {
    let msg = `Request failed (${res.status})`;
    if (contentType.includes('application/json')) {
      const err = await res.json().catch(() => ({}));
      if (err.error) msg = err.error;
    }
    if (
      res.status === 401 &&
      !path.includes('/auth/login') &&
      !path.includes('/auth/register') &&
      !path.includes('/auth/demo-login')
    ) {
      setAuthToken(null);
      if (typeof window !== 'undefined' && !path.includes('/auth/me')) {
        window.dispatchEvent(new CustomEvent('easyfirms:unauthorized', { detail: msg }));
      }
    }
    throw new Error(msg);
  }
  if (contentType.includes('application/json')) {
    return (await res.json()) as T;
  }
  if (contentType.includes('text/html')) {
    throw new Error('Server response was temporarily unavailable. Please retry.');
  }
  return (await res.text()) as unknown as T;
}

export const api = {
  get: <T = any>(path: string) => request<T>('GET', path),
  post: <T = any>(path: string, body?: unknown) => request<T>('POST', path, body),
  put: <T = any>(path: string, body?: unknown) => request<T>('PUT', path, body),
  del: <T = any>(path: string) => request<T>('DELETE', path),
  upload: <T = any>(path: string, formData: FormData) => request<T>('POST', path, formData, true),
};

export function exportToExcel(rows: Record<string, any>[], filename: string, sheetName = 'Data') {
  downloadClientXlsxWorkbook(rows, filename, sheetName);
}

export function formatINR(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number(amount || 0));
}

export function formatDateDisplay(iso: string): string {
  if (!iso) return '-';
  const d = new Date(iso.length === 10 ? iso + 'T00:00:00' : iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}

export async function fetchAuthenticatedFileBlob(path: string, signal?: AbortSignal): Promise<{ blob: Blob; contentType: string }> {
  const headers: Record<string, string> = { 'X-Requested-With': 'EASYFIRMS-SPA' };
  if (memoryToken) headers['Authorization'] = `Bearer ${memoryToken}`;
  const res = await fetch(resolveApiUrl(path), {
    headers,
    credentials: 'include',
    signal,
  });
  const nextExpiry = res.headers.get('x-session-expires-at');
  if (nextExpiry && typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('easyfirms:session-extended', { detail: nextExpiry }));
  }
  if (!res.ok) {
    let errMsg = `Unable to load file (${res.status})`;
    const resContentType = res.headers.get('content-type') || '';
    if (resContentType.includes('application/json')) {
      const errBody = await res.json().catch(() => ({}));
      if (errBody?.error) errMsg = errBody.error;
    }
    if (res.status === 401 && typeof window !== 'undefined') {
      setAuthToken(null);
      window.dispatchEvent(new CustomEvent('easyfirms:unauthorized', { detail: errMsg }));
    }
    throw new Error(errMsg);
  }
  const contentType = res.headers.get('content-type') || 'application/octet-stream';
  const blob = await res.blob();
  return { blob, contentType };
}

function parseContentDispositionFilename(disposition: string, fallback: string): string {
  if (!disposition) return fallback;
  const utf8Match = disposition.match(/filename\*\s*=\s*UTF-8''([^;]+)/i);
  if (utf8Match?.[1]) {
    try {
      return decodeURIComponent(utf8Match[1].trim());
    } catch {
      // fall through
    }
  }
  const match = disposition.match(/filename="?([^";]+)"?/i);
  return match?.[1]?.trim() || fallback;
}

export async function downloadAuthenticatedFile(path: string, fallbackFilename = 'download') {
  const headers: Record<string, string> = { 'X-Requested-With': 'EASYFIRMS-SPA' };
  if (memoryToken) headers['Authorization'] = `Bearer ${memoryToken}`;
  const res = await fetch(resolveApiUrl(path), {
    headers,
    credentials: 'include',
  });
  const nextExpiry = res.headers.get('x-session-expires-at');
  if (nextExpiry && typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('easyfirms:session-extended', { detail: nextExpiry }));
  }
  if (!res.ok) {
    let errMsg = `Download failed (${res.status})`;
    const resContentType = res.headers.get('content-type') || '';
    if (resContentType.includes('application/json')) {
      const errBody = await res.json().catch(() => ({}));
      if (errBody?.error) errMsg = errBody.error;
    }
    throw new Error(errMsg);
  }
  const blob = await res.blob();
  const disp = res.headers.get('content-disposition') || '';
  const filename = parseContentDispositionFilename(disp, fallbackFilename);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
