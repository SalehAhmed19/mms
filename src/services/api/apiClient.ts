import type { ApiResponse } from '../../types/mms';

/**
 * Storage-independent API Service Adapter.
 * Holds the session Bearer token strictly in JavaScript memory (never localStorage/sessionStorage).
 * Transparently supports standard /api/v1 REST transport and Google Apps Script HTML Service bridge.
 */
let inMemoryBearerToken: string | null = null;

export function setAuthToken(token: string | null) {
  inMemoryBearerToken = token;
}

export function getAuthToken(): string | null {
  return inMemoryBearerToken;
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
    method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
    body?: unknown;
  } = {}
): Promise<ApiResponse<T>> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
  };
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (inMemoryBearerToken) {
    headers['Authorization'] = `Bearer ${inMemoryBearerToken}`;
  }

  const res = await fetch(`/api/v1${path}`, {
    method: options.method ?? 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  const json = (await res.json()) as ApiResponse<T>;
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
