import crypto from 'node:crypto';
import type { UserRole } from '../../src/types/mms';

export interface SignedSessionPayload {
  uid: string;
  role: UserRole;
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
