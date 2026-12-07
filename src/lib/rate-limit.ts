import type { NextRequest } from 'next/server';

interface BucketEntry {
  timestamps: number[];
}

const WINDOW_MS = 15 * 60 * 1000; // 15 minutes
const MAX_ATTEMPTS_PER_ACCOUNT = 8;
const MAX_ATTEMPTS_PER_EMAIL_ONLY = 15;
const MAX_ATTEMPTS_PER_IP = 30;
const MAX_PASSWORD_CHANGE_ATTEMPTS = 8;
const MAX_STORE_KEYS = 5000;

const globalRateStore = globalThis as unknown as {
  __pvLoginRateStore?: Map<string, BucketEntry>;
};

const store: Map<string, BucketEntry> =
  globalRateStore.__pvLoginRateStore ?? new Map<string, BucketEntry>();
globalRateStore.__pvLoginRateStore = store;

function prune(key: string, now: number): number[] {
  const entry = store.get(key);
  if (!entry) return [];
  const valid = entry.timestamps.filter((ts) => now - ts < WINDOW_MS);
  if (valid.length === 0) {
    store.delete(key);
  } else {
    entry.timestamps = valid;
  }
  return valid;
}

function setBounded(key: string, timestamps: number[]): void {
  if (!store.has(key) && store.size >= MAX_STORE_KEYS) {
    const oldestKey = store.keys().next().value;
    if (oldestKey !== undefined) {
      store.delete(oldestKey);
    }
  }
  store.set(key, { timestamps });
}

export function getClientIp(request: NextRequest): string {
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) {
    // Use rightmost proxy-appended entry rather than spoofable leftmost entries
    const parts = forwarded
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (parts.length > 0) {
      return parts[parts.length - 1];
    }
  }
  const realIp = request.headers.get('x-real-ip')?.trim();
  if (realIp) return realIp;
  return 'local';
}

export function checkLoginRateLimit(
  ip: string,
  email: string
): { allowed: true } | { allowed: false; retryAfterSeconds: number } {
  const now = Date.now();
  const normalizedEmail = email.trim().toLowerCase();
  const checks: Array<{ key: string; limit: number }> = [
    { key: `acct:${ip}:${normalizedEmail}`, limit: MAX_ATTEMPTS_PER_ACCOUNT },
    { key: `email:${normalizedEmail}`, limit: MAX_ATTEMPTS_PER_EMAIL_ONLY },
    { key: `ip:${ip}`, limit: MAX_ATTEMPTS_PER_IP },
  ];

  for (const item of checks) {
    const hits = prune(item.key, now);
    if (hits.length >= item.limit) {
      const oldest = hits[0] ?? now;
      const retryAfterSeconds = Math.max(
        1,
        Math.ceil((WINDOW_MS - (now - oldest)) / 1000)
      );
      return { allowed: false, retryAfterSeconds };
    }
  }

  return { allowed: true };
}

export function recordLoginFailure(ip: string, email: string): void {
  const now = Date.now();
  const normalizedEmail = email.trim().toLowerCase();
  for (const key of [
    `acct:${ip}:${normalizedEmail}`,
    `email:${normalizedEmail}`,
    `ip:${ip}`,
  ]) {
    const valid = prune(key, now);
    valid.push(now);
    setBounded(key, valid);
  }
}

export function clearLoginFailures(ip: string, email: string): void {
  const normalizedEmail = email.trim().toLowerCase();
  store.delete(`acct:${ip}:${normalizedEmail}`);
  store.delete(`email:${normalizedEmail}`);
}

export function checkPasswordChangeRateLimit(
  ip: string,
  userId: string
): { allowed: true } | { allowed: false; retryAfterSeconds: number } {
  const now = Date.now();
  const key = `pwchg:${userId}:${ip}`;
  const hits = prune(key, now);
  if (hits.length >= MAX_PASSWORD_CHANGE_ATTEMPTS) {
    const oldest = hits[0] ?? now;
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil((WINDOW_MS - (now - oldest)) / 1000)
    );
    return { allowed: false, retryAfterSeconds };
  }
  return { allowed: true };
}

export function recordPasswordChangeFailure(ip: string, userId: string): void {
  const now = Date.now();
  const key = `pwchg:${userId}:${ip}`;
  const valid = prune(key, now);
  valid.push(now);
  setBounded(key, valid);
}

export function clearPasswordChangeFailures(ip: string, userId: string): void {
  store.delete(`pwchg:${userId}:${ip}`);
}

const MAX_REGISTRATIONS_PER_IP = 10;

export function checkRegistrationRateLimit(
  ip: string
): { allowed: true } | { allowed: false; retryAfterSeconds: number } {
  const now = Date.now();
  const key = `reg:${ip}`;
  const hits = prune(key, now);
  if (hits.length >= MAX_REGISTRATIONS_PER_IP) {
    const oldest = hits[0] ?? now;
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil((WINDOW_MS - (now - oldest)) / 1000)
    );
    return { allowed: false, retryAfterSeconds };
  }
  return { allowed: true };
}

export function recordRegistrationAttempt(ip: string): void {
  const now = Date.now();
  const key = `reg:${ip}`;
  const valid = prune(key, now);
  valid.push(now);
  setBounded(key, valid);
}

/**
 * Bounded sliding-window rate limiter for verification and security-sensitive routes.
 */
export function checkEndpointRateLimit(
  scope: string,
  identifier: string,
  maxHits: number,
  windowMs: number
): { allowed: true } | { allowed: false; retryAfterSeconds: number } {
  const now = Date.now();
  const key = `ep:${scope}:${identifier}`;
  const entry = store.get(key);
  const valid = entry ? entry.timestamps.filter((ts) => now - ts < windowMs) : [];
  if (valid.length >= maxHits) {
    const oldest = valid[0] ?? now;
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil((windowMs - (now - oldest)) / 1000)
    );
    setBounded(key, valid);
    return { allowed: false, retryAfterSeconds };
  }
  valid.push(now);
  setBounded(key, valid);
  return { allowed: true };
}
