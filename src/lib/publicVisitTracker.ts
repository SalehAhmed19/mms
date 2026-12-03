const BLOCKED_MMS_PREFIXES = ['/mms', '/admin', '/portal', '/student', '/api'];

/**
 * Verifies whether a pathname belongs strictly to the public website
 * and MUST NEVER count internal MMS / Admin / Student Portal traffic.
 */
export function isPublicWebsiteVisitPath(pathname: string | undefined | null): boolean {
  const clean = String(pathname || '/').trim().toLowerCase();
  if (!clean.startsWith('/')) return false;
  for (const prefix of BLOCKED_MMS_PREFIXES) {
    if (clean === prefix || clean.startsWith(`${prefix}/`) || clean.startsWith(`${prefix}?`)) {
      return false;
    }
  }
  return clean === '/' || clean === '/index.html';
}

/**
 * Validates anonymous browser visitor token before hashing on the server.
 */
export function normalizeVisitorToken(raw: string | undefined | null): string | null {
  const clean = String(raw || '').trim();
  if (clean.length < 8 || clean.length > 80) return null;
  if (!/^[a-zA-Z0-9_-]+$/.test(clean)) return null;
  return clean;
}

/**
 * Records a hashed unique visitor ID in place and returns whether it was a new unique visit.
 */
export function recordUniquePublicVisitorHash(
  existingHashes: string[],
  visitorHash: string,
  sourcePath: string
): { uniqueVisits: number; isNewVisitor: boolean; counted: boolean } {
  if (!isPublicWebsiteVisitPath(sourcePath)) {
    return {
      uniqueVisits: existingHashes.length,
      isNewVisitor: false,
      counted: false,
    };
  }
  if (existingHashes.includes(visitorHash)) {
    return {
      uniqueVisits: existingHashes.length,
      isNewVisitor: false,
      counted: true,
    };
  }
  existingHashes.push(visitorHash);
  return {
    uniqueVisits: existingHashes.length,
    isNewVisitor: true,
    counted: true,
  };
}
