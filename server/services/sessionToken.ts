import crypto from 'node:crypto';
import type { UserRole } from '../../src/types/mms';

export interface SignedSessionPayload {
  uid: string;
  role: UserRole;
  studentId?: string;
  examAccountId?: string;
  scope?: 'NFC_COMPANION' | 'EXAM_HUB';
  iat: number;
  exp: number;
  jti: string;
}

function toBase64Url(input: string | Buffer): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function fromBase64Url(input: string): Buffer {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  return Buffer.from(padded + '='.repeat(padLen), 'base64');
}

/**
 * Signs a stateless HMAC-SHA256 Bearer session token so authentication works
 * reliably across serverless invocations (Netlify Functions) as well as local dev.
 */
export function signSessionToken(payload: SignedSessionPayload, secret: string): string {
  const encodedPayload = toBase64Url(JSON.stringify(payload));
  const sig = crypto.createHmac('sha256', secret).update(encodedPayload).digest();
  return `${encodedPayload}.${toBase64Url(sig)}`;
}

/**
 * Verifies signature (constant-time) and expiration of a signed Bearer token.
 * Returns null for any malformed, tampered, or expired token.
 */
export function verifySessionToken(
  token: string,
  secret: string,
  nowMs: number = Date.now()
): SignedSessionPayload | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;

  const [encodedPayload, encodedSig] = parts;
  if (!encodedPayload || !encodedSig) return null;

  try {
    const expectedSig = crypto.createHmac('sha256', secret).update(encodedPayload).digest();
    const actualSig = fromBase64Url(encodedSig);
    if (expectedSig.length !== actualSig.length) return null;
    if (!crypto.timingSafeEqual(expectedSig, actualSig)) return null;

    const decoded = JSON.parse(fromBase64Url(encodedPayload).toString('utf8')) as Partial<SignedSessionPayload>;
    if (
      typeof decoded.uid !== 'string' ||
      typeof decoded.role !== 'string' ||
      typeof decoded.iat !== 'number' ||
      typeof decoded.exp !== 'number' ||
      typeof decoded.jti !== 'string'
    ) {
      return null;
    }

    if (nowMs > decoded.exp) {
      return null;
    }

    return decoded as SignedSessionPayload;
  } catch {
    return null;
  }
}

export const SESSION_COOKIE_NAME = 'mms_session';

/**
 * Safely extracts a single cookie value from an HTTP Cookie header without ReDoS risk.
 */
export function parseCookieHeader(cookieHeader: string | undefined, name: string): string | undefined {
  if (!cookieHeader || !name) return undefined;
  const pairs = cookieHeader.split(';');
  for (const pair of pairs) {
    const eqIdx = pair.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = pair.slice(0, eqIdx).trim();
    if (key === name) {
      const rawVal = pair.slice(eqIdx + 1).trim();
      try {
        return decodeURIComponent(rawVal);
      } catch {
        return rawVal;
      }
    }
  }
  return undefined;
}

/**
 * Builds an HttpOnly session Set-Cookie header.
 * Uses Secure; SameSite=None; Partitioned on HTTPS (Netlify & iframe previews),
 * and HttpOnly; Path=/ on plain HTTP localhost dev.
 */
export function buildSessionCookieHeader(
  token: string,
  options: { isHttps: boolean; maxAgeSeconds: number }
): string {
  const value = token ? encodeURIComponent(token) : '';
  const parts = [
    `${SESSION_COOKIE_NAME}=${value}`,
    'Path=/',
    `Max-Age=${Math.max(0, Math.floor(options.maxAgeSeconds))}`,
    'HttpOnly',
  ];
  if (options.isHttps) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  return parts.join('; ');
}

/**
 * Verifies CSRF protection on cookie-authenticated state-changing requests.
 * Requires either the custom X-Requested-With header or an Origin matching Host / X-Forwarded-Host.
 */
export function isValidCookieCsrfRequest(params: {
  method: string;
  requestedWith?: string;
  origin?: string;
  host?: string;
  forwardedHost?: string;
}): boolean {
  const upperMethod = params.method.toUpperCase();
  if (upperMethod === 'GET' || upperMethod === 'HEAD' || upperMethod === 'OPTIONS') {
    return true;
  }

  if (params.requestedWith && params.requestedWith.trim().toLowerCase() === 'xmlhttprequest') {
    return true;
  }

  const origin = params.origin?.trim();
  if (!origin) return false;

  try {
    const originHost = new URL(origin).host.toLowerCase();
    const expectedHosts = [params.forwardedHost, params.host]
      .filter((h): h is string => Boolean(h && h.trim()))
      .flatMap((h) => h.split(',').map((part) => part.trim().toLowerCase()));
    return expectedHosts.includes(originHost);
  } catch {
    return false;
  }
}
