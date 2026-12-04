/**
 * Shared Pure Server Security Validators & Bounded Rate-Limit / Session Guards.
 * Extracted so Express runtime (`server.ts`) and `node:test` security suites execute identical logic.
 */

export const GITHUB_SESSION_TTL_MS = 24 * 60 * 60 * 1000;
export const OAUTH_STATE_TTL_MS = 10 * 60 * 1000;
export const MAX_GITHUB_SESSIONS = 256;
export const MAX_PENDING_OAUTH_STATES = 512;
export const MAX_RATE_LIMIT_BUCKETS = 2048;

export interface RateLimitBucket {
  startedAt: number;
  count: number;
}

export function isValidRepoSlug(repo: string): boolean {
  if (!repo || repo.includes('..')) return false;
  const parts = repo.split('/');
  if (parts.length !== 2) return false;
  return parts.every((part) => /^[A-Za-z0-9](?:[A-Za-z0-9_.-]{0,98}[A-Za-z0-9])?$/.test(part));
}

export function sanitizeRepoSubpath(rawPath: string): string | null {
  const trimmed = rawPath.trim().replace(/^\/+|\/+$/g, '');
  if (!trimmed) return '';
  if (trimmed.includes('..') || trimmed.includes('\\') || !/^[A-Za-z0-9_./-]+$/.test(trimmed)) {
    return null;
  }
  return trimmed;
}

export function isExactSameOrigin(originHeader: string | undefined, expectedBaseUrl: string): boolean {
  if (typeof originHeader !== 'string' || !originHeader) return false;
  try {
    return new URL(originHeader).origin === new URL(expectedBaseUrl).origin;
  } catch {
    return false;
  }
}

export function isRepoAllowedForServerTokenPush(repo: string, allowlistEnv: string | undefined): boolean {
  if (!isValidRepoSlug(repo)) return false;
  const allowedRepos = new Set(
    (allowlistEnv ?? '')
      .split(',')
      .map((value) => value.trim().toLowerCase())
      .filter(Boolean)
  );
  return allowedRepos.has(repo.toLowerCase());
}

export function validateOAuthCallbackState(
  pendingStates: Map<string, number>,
  queryState: string,
  cookieState: string,
  now = Date.now()
): { valid: boolean; reason?: string } {
  if (!queryState || !cookieState) {
    return { valid: false, reason: 'missing_state' };
  }
  if (cookieState !== queryState) {
    return { valid: false, reason: 'cookie_mismatch' };
  }
  const createdAt = pendingStates.get(queryState);
  if (createdAt === undefined) {
    return { valid: false, reason: 'unknown_or_replayed_state' };
  }
  if (now - createdAt > OAUTH_STATE_TTL_MS) {
    pendingStates.delete(queryState);
    return { valid: false, reason: 'expired_state' };
  }
  // Consume one-time state immediately to block replay attacks
  pendingStates.delete(queryState);
  return { valid: true };
}

export function checkBoundedRateLimit(
  buckets: Map<string, RateLimitBucket>,
  bucketKey: string,
  limit: number,
  windowMs: number,
  now = Date.now(),
  maxBuckets = MAX_RATE_LIMIT_BUCKETS
): boolean {
  if (buckets.size >= maxBuckets && !buckets.has(bucketKey)) {
    for (const [candidate, bucket] of buckets) {
      if (now - bucket.startedAt >= windowMs) buckets.delete(candidate);
    }
    while (buckets.size >= maxBuckets) {
      const oldest = buckets.keys().next().value as string | undefined;
      if (!oldest) break;
      buckets.delete(oldest);
    }
  }
  let bucket = buckets.get(bucketKey);
  if (!bucket || now - bucket.startedAt >= windowMs) {
    bucket = { startedAt: now, count: 0 };
    buckets.set(bucketKey, bucket);
  }
  bucket.count += 1;
  return bucket.count > limit;
}

export function buildPartitionedHttpOnlyCookie(name: string, value: string, maxAgeSec: number): string {
  return `${name}=${encodeURIComponent(value)}; Path=/; Max-Age=${maxAgeSec}; HttpOnly; Secure; SameSite=None; Partitioned`;
}

export function escapeHtmlServer(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
