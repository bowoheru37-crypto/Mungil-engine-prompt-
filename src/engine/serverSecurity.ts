export interface ServerSessionRecord {
  token: string;
  login: string;
  avatarUrl: string;
  name: string;
  scope: string;
  createdAt: number;
  lastAccessAt: number;
}

/**
 * Bounded LRU + TTL session store so unauthenticated/expired sessions cannot leak heap memory.
 */
export class BoundedSessionStore<T extends { createdAt: number; lastAccessAt?: number }> {
  private readonly map = new Map<string, T>();
  private readonly maxEntries: number;
  private readonly ttlMs: number;

  constructor(maxEntries = 256, ttlMs = 24 * 60 * 60 * 1000) {
    this.maxEntries = Math.max(8, maxEntries);
    this.ttlMs = Math.max(1000, ttlMs);
  }

  get size(): number {
    return this.map.size;
  }

  set(key: string, value: T, now = Date.now()): void {
    this.purgeExpired(now);
    if (this.map.has(key)) {
      this.map.delete(key);
    } else if (this.map.size >= this.maxEntries) {
      const oldestKey = this.map.keys().next().value;
      if (oldestKey !== undefined) {
        this.map.delete(oldestKey);
      }
    }
    this.map.set(key, { ...value, lastAccessAt: now });
  }

  get(key: string, now = Date.now()): T | null {
    const item = this.map.get(key);
    if (!item) return null;
    if (now - item.createdAt > this.ttlMs) {
      this.map.delete(key);
      return null;
    }
    // Refresh LRU order
    this.map.delete(key);
    const updated = { ...item, lastAccessAt: now };
    this.map.set(key, updated);
    return updated;
  }

  delete(key: string): boolean {
    return this.map.delete(key);
  }

  purgeExpired(now = Date.now()): number {
    let removed = 0;
    for (const [k, v] of this.map.entries()) {
      if (now - v.createdAt > this.ttlMs) {
        this.map.delete(k);
        removed++;
      }
    }
    return removed;
  }
}

/**
 * Bounded OAuth state nonce store with strict TTL and capacity cap.
 */
export class BoundedNonceStore {
  private readonly states = new Map<string, number>();
  private readonly maxEntries: number;
  private readonly ttlMs: number;

  constructor(maxEntries = 512, ttlMs = 10 * 60 * 1000) {
    this.maxEntries = Math.max(16, maxEntries);
    this.ttlMs = Math.max(1000, ttlMs);
  }

  get size(): number {
    return this.states.size;
  }

  issue(nonce: string, now = Date.now()): void {
    this.purge(now);
    if (this.states.size >= this.maxEntries) {
      const oldest = this.states.keys().next().value;
      if (oldest !== undefined) this.states.delete(oldest);
    }
    this.states.set(nonce, now);
  }

  consume(nonce: string, now = Date.now()): boolean {
    const ts = this.states.get(nonce);
    if (ts === undefined) return false;
    this.states.delete(nonce);
    return now - ts <= this.ttlMs;
  }

  purge(now = Date.now()): void {
    for (const [k, ts] of this.states.entries()) {
      if (now - ts > this.ttlMs) this.states.delete(k);
    }
  }
}

/**
 * Per-IP sliding-window rate limiter with bounded bucket map for low-RAM server safety.
 */
export class SlidingWindowRateLimiter {
  private readonly buckets = new Map<string, number[]>();
  private readonly maxRequests: number;
  private readonly windowMs: number;
  private readonly maxBuckets: number;

  constructor(maxRequests = 120, windowMs = 60_000, maxBuckets = 1024) {
    this.maxRequests = Math.max(1, maxRequests);
    this.windowMs = Math.max(1000, windowMs);
    this.maxBuckets = Math.max(32, maxBuckets);
  }

  allow(ipKey: string, now = Date.now()): { allowed: boolean; remaining: number; resetMs: number } {
    const key = ipKey.slice(0, 128) || 'unknown';
    const cutoff = now - this.windowMs;
    const prev = this.buckets.get(key) ?? [];
    const active = prev.filter((t) => t > cutoff);

    if (active.length >= this.maxRequests) {
      this.buckets.set(key, active);
      const oldest = active[0] ?? now;
      return {
        allowed: false,
        remaining: 0,
        resetMs: Math.max(0, oldest + this.windowMs - now),
      };
    }

    if (!this.buckets.has(key) && this.buckets.size >= this.maxBuckets) {
      const firstKey = this.buckets.keys().next().value;
      if (firstKey !== undefined) this.buckets.delete(firstKey);
    }
    active.push(now);
    // Refresh insertion order for simple LRU
    this.buckets.delete(key);
    this.buckets.set(key, active);

    return {
      allowed: true,
      remaining: Math.max(0, this.maxRequests - active.length),
      resetMs: this.windowMs,
    };
  }
}

export function normalizeOrigin(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    return parsed.origin.toLowerCase();
  } catch {
    return null;
  }
}

export function buildAllowedOrigins(opts: {
  appUrl?: string;
  forwardedProto?: string;
  forwardedHost?: string;
  hostHeader?: string;
  protocol?: string;
  port?: number;
}): Set<string> {
  const allowed = new Set<string>();
  if (opts.appUrl) {
    const norm = normalizeOrigin(opts.appUrl);
    if (norm) allowed.add(norm);
  }
  const proto = opts.forwardedProto?.split(',')[0]?.trim() || opts.protocol || 'http';
  const hosts = [
    opts.forwardedHost?.split(',')[0]?.trim(),
    opts.hostHeader?.trim(),
    opts.port ? `localhost:${opts.port}` : undefined,
    opts.port ? `127.0.0.1:${opts.port}` : undefined,
  ];
  for (const host of hosts) {
    if (!host) continue;
    if (!/^[A-Za-z0-9.:-]+$/.test(host)) continue;
    const norm = normalizeOrigin(`${proto}://${host}`);
    if (norm) allowed.add(norm);
  }
  return allowed;
}

export function isStrictOriginAllowed(originHeader: string | undefined, allowedOrigins: Set<string>): boolean {
  if (!originHeader) return false;
  const norm = normalizeOrigin(originHeader);
  if (!norm) return false;
  return allowedOrigins.has(norm);
}

/**
 * Validates Origin/Referer against allowedOrigins without allowing X-Requested-With
 * to bypass an explicitly forged or foreign Origin/Referer header.
 */
export function isRequestOriginAllowedOrCsrf(opts: {
  originHeader?: string;
  refererHeader?: string;
  requestedWithHeader?: string;
  allowedOrigins: Set<string>;
  requireExplicitForCookies?: boolean;
}): boolean {
  const originRaw = opts.originHeader?.trim();
  if (originRaw) {
    return isStrictOriginAllowed(originRaw, opts.allowedOrigins);
  }

  const refererRaw = opts.refererHeader?.trim();
  if (refererRaw) {
    const refOrigin = normalizeOrigin(refererRaw);
    return Boolean(refOrigin && opts.allowedOrigins.has(refOrigin));
  }

  const hasReqHeader = Boolean(opts.requestedWithHeader && opts.requestedWithHeader.trim().length > 0);
  if (opts.requireExplicitForCookies) {
    return hasReqHeader;
  }
  return true;
}

export interface SvgSanitizeResult {
  ok: boolean;
  sanitizedSvg: string;
  rejectedReasons: string[];
}

/**
 * Shared strict SVG safety sanitizer/validator used across both upload analysis
 * and production artifact inspection gates.
 */
export function sanitizeSvgMarkup(rawSvg: string): SvgSanitizeResult {
  const text = (rawSvg ?? '').trim();
  if (!text) {
    return { ok: false, sanitizedSvg: '', rejectedReasons: ['Empty SVG payload.'] };
  }
  const rejectedReasons: string[] = [];
  if (/<script\b/i.test(text)) rejectedReasons.push('SVG contains forbidden <script> element');
  if (/<foreignObject\b/i.test(text)) rejectedReasons.push('SVG contains forbidden <foreignObject> element');
  if (/<(?:iframe|embed|object|applet)\b/i.test(text)) rejectedReasons.push('SVG contains forbidden embedded active element');
  if (/\bon[a-z]+\s*=/i.test(text)) rejectedReasons.push('SVG contains forbidden inline event handler attribute');
  if (/(?:javascript|vbscript)\s*:/i.test(text)) rejectedReasons.push('SVG contains forbidden script URI scheme');
  if (/data\s*:\s*text\/html/i.test(text)) rejectedReasons.push('SVG contains forbidden data:text/html payload');
  if (/<use\b[^>]*\b(?:xlink:)?href\s*=\s*["']\s*(?:https?:|\/\/|javascript:|vbscript:|data:text)/i.test(text)) {
    rejectedReasons.push('SVG contains forbidden external/active <use href> reference');
  }

  return {
    ok: rejectedReasons.length === 0,
    sanitizedSvg: rejectedReasons.length === 0 ? text : '',
    rejectedReasons,
  };
}

/**
 * Safely serialize JSON strings embedded inside HTML <script> tags to prevent </script> breakout.
 */
export function safeInlineScriptJson(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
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
