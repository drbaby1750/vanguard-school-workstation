import { SignJWT, jwtVerify } from 'jose';
import type { NextRequest } from 'next/server';

export const COOKIE_NAME = 'pv_session';

export type UserRole =
  | 'ADMIN'
  | 'TEACHER'
  | 'BOARDING_STAFF'
  | 'MEDICAL_STAFF'
  | 'PARENT';

export interface SessionPayload {
  userId: string;
  role: UserRole;
  schoolId: string;
  name: string;
  email: string;
  hostelHouseId?: string | null;
  isSuperAdmin?: boolean;
  permissions?: string[];
  jobTitle?: string | null;
  pwRev?: string;
}

const VALID_ROLES: ReadonlySet<string> = new Set([
  'ADMIN',
  'TEACHER',
  'BOARDING_STAFF',
  'MEDICAL_STAFF',
  'PARENT',
]);

function getJwtSecretRaw(): string {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.trim().length < 16) {
    throw new Error('JWT_SECRET environment variable is missing or too short.');
  }
  return secret;
}

function getJwtSecret(): Uint8Array {
  return new TextEncoder().encode(getJwtSecretRaw());
}

/**
 * Computes a non-reversible password revision tag using Web Crypto (Edge & Node safe)
 * so resetting or changing a password immediately revokes all existing JWT sessions.
 */
export async function computePasswordRevisionTag(passwordHash: string): Promise<string> {
  const input = new TextEncoder().encode(`${getJwtSecretRaw()}:${passwordHash}`);
  const digest = await globalThis.crypto.subtle.digest('SHA-256', input);
  const bytes = new Uint8Array(digest);
  let hex = '';
  for (let i = 0; i < 12; i++) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  return hex;
}

export function constantTimeStringEqual(a: string, b: string): boolean {
  if (a.length !== b.length || a.length === 0) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export async function signToken(payload: SessionPayload): Promise<string> {
  return new SignJWT({
    userId: payload.userId,
    role: payload.role,
    schoolId: payload.schoolId,
    name: payload.name,
    email: payload.email,
    hostelHouseId: payload.hostelHouseId ?? null,
    isSuperAdmin: Boolean(payload.isSuperAdmin),
    permissions: Array.isArray(payload.permissions) ? payload.permissions : [],
    jobTitle: payload.jobTitle ?? null,
    ...(payload.pwRev ? { pwRev: payload.pwRev } : {}),
  })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime('7d')
    .sign(getJwtSecret());
}

export async function verifyToken(token: string): Promise<SessionPayload | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, getJwtSecret());
    const userId = typeof payload.userId === 'string' ? payload.userId : null;
    const role = typeof payload.role === 'string' && VALID_ROLES.has(payload.role)
      ? (payload.role as UserRole)
      : null;
    const schoolId = typeof payload.schoolId === 'string' ? payload.schoolId : null;
    const name = typeof payload.name === 'string' ? payload.name : '';
    const email = typeof payload.email === 'string' ? payload.email : '';
    const hostelHouseId =
      typeof payload.hostelHouseId === 'string' ? payload.hostelHouseId : null;
    const isSuperAdmin = Boolean(payload.isSuperAdmin);
    const permissions = Array.isArray(payload.permissions)
      ? payload.permissions.filter((p): p is string => typeof p === 'string')
      : [];
    const jobTitle =
      typeof payload.jobTitle === 'string' ? payload.jobTitle : null;
    const pwRev =
      typeof payload.pwRev === 'string' && payload.pwRev.length > 0
        ? payload.pwRev
        : undefined;

    if (!userId || !role || !schoolId) {
      return null;
    }

    return {
      userId,
      role,
      schoolId,
      name,
      email,
      hostelHouseId,
      isSuperAdmin,
      permissions,
      jobTitle,
      pwRev,
    };
  } catch {
    return null;
  }
}

export async function getSessionFromRequest(
  request: NextRequest | Request
): Promise<SessionPayload | null> {
  let token: string | undefined;
  if ('cookies' in request && typeof request.cookies?.get === 'function') {
    token = request.cookies.get(COOKIE_NAME)?.value;
  } else {
    const cookieHeader = request.headers.get('cookie') ?? '';
    const match = cookieHeader
      .split(';')
      .map((c) => c.trim())
      .find((c) => c.startsWith(`${COOKIE_NAME}=`));
    if (match) {
      token = decodeURIComponent(match.slice(COOKIE_NAME.length + 1));
    }
  }
  return token ? verifyToken(token) : null;
}
