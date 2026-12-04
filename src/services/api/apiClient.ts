import type { ApiResponse } from '../../types/mms';

/**
 * Storage-independent API Service Adapter.
 * Holds the session Bearer token strictly in JavaScript memory (never localStorage/sessionStorage),
 * while also allowing the server's HttpOnly session cookie to persist sign-in safely across page reloads.
 */
let inMemoryBearerToken: string | null = null;
let lastKnownStateVersion = 0;

export function setAuthToken(token: string | null) {
  inMemoryBearerToken = token;
}

export function getAuthToken(): string | null {
  return inMemoryBearerToken;
}

export function resetStateVersion() {
  lastKnownStateVersion = 0;
}

export class ApiClientError extends Error {
  public readonly code: string;
  public readonly status: number;
  public readonly details?: Array<{ field?: string; message: string }>;

  constructor(
    message: string,
    code = 'INTERNAL_ERROR',
    status = 500,
    details?: Array<{ field?: string; message: string }>
  ) {
    super(message);
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

export async function apiRequest<T>(
  path: string,
  options: {
    method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
    body?: unknown;
    nfcBridgeToken?: string | null;
  } = {}
): Promise<ApiResponse<T>> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'X-Requested-With': 'XMLHttpRequest',
  };
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (options.nfcBridgeToken) {
    headers['X-NFC-Bridge-Token'] = options.nfcBridgeToken;
  } else if (inMemoryBearerToken) {
    headers['Authorization'] = `Bearer ${inMemoryBearerToken}`;
  }
  if (lastKnownStateVersion > 0) {
    headers['X-MMS-Min-Version'] = String(lastKnownStateVersion);
  }

  const res = await fetch(`/api/v1${path}`, {
    method: options.method ?? 'GET',
    credentials: 'same-origin',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  const json = (await res.json()) as ApiResponse<T>;
  if (typeof json?.meta?.stateVersion === 'number' && json.meta.stateVersion > lastKnownStateVersion) {
    lastKnownStateVersion = json.meta.stateVersion;
  }
  if (!res.ok || !json.success) {
    throw new ApiClientError(
      json.message || 'Unable to process the request.',
      json.error?.code || 'INTERNAL_ERROR',
      res.status,
      json.error?.details
    );
  }
  return json;
}
