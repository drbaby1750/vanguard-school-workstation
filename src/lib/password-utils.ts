import crypto from 'crypto';

export const MIN_PASSWORD_LENGTH = 8;
export const MAX_PASSWORD_LENGTH = 128;

const CHARSET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
const INVITE_CHARSET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const BASIC_EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/**
 * Normalizes any email address (corporate school domain, Gmail, Yahoo, Outlook, etc.).
 */
export function normalizeEmail(value: unknown): string {
  return typeof value === 'string' ? value.trim().toLowerCase() : '';
}

/**
 * Validates standard email syntax without locking to a corporate domain.
 * Schools without custom domains can use Gmail, Outlook, Yahoo, or any valid email.
 */
export function isValidEmail(email: string): boolean {
  if (!email || email.length > 254) return false;
  return BASIC_EMAIL_REGEX.test(email);
}

const WEAK_PASSWORDS: ReadonlySet<string> = new Set([
  'password',
  'password1',
  'password12',
  'password123',
  '12345678',
  '123456789',
  '1234567890',
  'qwertyui',
  'qwerty12',
  'qwerty123',
  'admin123',
  'letmein12',
  'welcome1',
  'pearlville',
  'vanguard',
]);

/**
 * Validates a newly chosen or reset password.
 */
export function validateNewPassword(password: unknown): string | null {
  if (typeof password !== 'string') {
    return 'Password must be a text string.';
  }
  if (password.trim().length < MIN_PASSWORD_LENGTH) {
    return `Password must contain at least ${MIN_PASSWORD_LENGTH} non-whitespace characters.`;
  }
  if (password.length > MAX_PASSWORD_LENGTH) {
    return `Password cannot exceed ${MAX_PASSWORD_LENGTH} characters.`;
  }
  if (WEAK_PASSWORDS.has(password.trim().toLowerCase())) {
    return 'Please choose a stronger password that is not commonly guessed.';
  }
  return null;
}

/**
 * Generates a cryptographically random temporary password suitable for
 * one-time handoff by school administration.
 */
export function generateTemporaryPassword(length = 12): string {
  const bytes = crypto.randomBytes(length);
  let out = '';
  for (let i = 0; i < length; i++) {
    out += CHARSET[bytes[i] % CHARSET.length];
  }
  return `VW-${out.slice(0, 4)}-${out.slice(4, 8)}-${out.slice(8)}`;
}

/**
 * Normalizes and SHA-256 hashes a parent invite code so raw codes are not persisted.
 */
export function hashInviteCode(rawCode: string): string {
  const canonical = rawCode.replace(/[\s-]+/g, '').toUpperCase();
  return crypto.createHash('sha256').update(canonical).digest('hex');
}

/**
 * Generates a single-use school parent registration invite code (e.g., VW-8H4K-2M9N).
 */
export function generateParentInviteCode(): {
  code: string;
  codeHash: string;
  codeHint: string;
} {
  const bytes = crypto.randomBytes(8);
  let chars = '';
  for (let i = 0; i < 8; i++) {
    chars += INVITE_CHARSET[bytes[i] % INVITE_CHARSET.length];
  }
  const code = `VW-${chars.slice(0, 4)}-${chars.slice(4, 8)}`;
  const codeHash = hashInviteCode(code);
  const codeHint = `VW-••••-${chars.slice(4, 8)}`;
  return { code, codeHash, codeHint };
}
