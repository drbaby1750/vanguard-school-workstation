import { NextRequest, NextResponse } from 'next/server';
import { verifyToken, COOKIE_NAME, UserRole } from './lib/auth';

const ROLE_DASHBOARDS: Record<UserRole, string> = {
  ADMIN: '/dashboard/admin',
  TEACHER: '/dashboard/teacher',
  BOARDING_STAFF: '/dashboard/boarding',
  MEDICAL_STAFF: '/dashboard/medical',
  PARENT: '/dashboard/parent',
};

function getHomeForSession(session: { role: UserRole; isSuperAdmin?: boolean }): string {
  if (session.isSuperAdmin && session.role === 'ADMIN') {
    return '/dashboard/admin/super-admin';
  }
  return ROLE_DASHBOARDS[session.role] || '/dashboard/admin';
}

const MUTATING_METHODS: ReadonlySet<string> = new Set([
  'POST',
  'PUT',
  'PATCH',
  'DELETE',
]);

function getAllowedOriginHosts(request: NextRequest): Set<string> {
  const hosts = new Set<string>();
  const directHost = request.headers.get('host')?.trim().toLowerCase();
  if (directHost) hosts.add(directHost);
  const nextHost = request.nextUrl.host?.trim().toLowerCase();
  if (nextHost) hosts.add(nextHost);

  for (const envVal of [
    process.env.APP_URL,
    process.env.NEXT_PUBLIC_APP_URL,
    process.env.RAILWAY_PUBLIC_DOMAIN,
    process.env.RAILWAY_STATIC_URL,
  ]) {
    const raw = envVal?.trim();
    if (!raw) continue;
    try {
      const parsed = new URL(raw.includes('://') ? raw : `https://${raw}`);
      if (parsed.host) hosts.add(parsed.host.toLowerCase());
    } catch {
      // Ignore malformed URL values
    }
  }
  return hosts;
}

function isSameOriginMutation(request: NextRequest): boolean {
  // Cron automation uses explicit Bearer token without browser ambient cookies
  if (
    request.nextUrl.pathname === '/api/birthdays/cron' &&
    request.headers.get('authorization')?.startsWith('Bearer ')
  ) {
    return true;
  }

  const fetchSite = request.headers.get('sec-fetch-site')?.trim().toLowerCase();
  if (fetchSite === 'cross-site') {
    return false;
  }

  const allowedHosts = getAllowedOriginHosts(request);

  const origin = request.headers.get('origin')?.trim();
  if (origin) {
    try {
      const originHost = new URL(origin).host.trim().toLowerCase();
      return allowedHosts.has(originHost);
    } catch {
      return false;
    }
  }

  const referer = request.headers.get('referer')?.trim();
  if (referer) {
    try {
      const refererHost = new URL(referer).host.trim().toLowerCase();
      return allowedHosts.has(refererHost);
    } catch {
      return false;
    }
  }

  // Allow browser requests explicitly marked same-origin when Origin/Referer are stripped
  if (fetchSite === 'same-origin') {
    return true;
  }

  // Reject cookie-bearing mutations that provide no same-origin proof
  if (request.cookies.get(COOKIE_NAME)?.value) {
    return false;
  }

  // Allow unauthenticated non-browser / server-to-server calls without ambient session cookies
  return true;
}

function buildPageCsp(nonce: string): string {
  const isDev = process.env.NODE_ENV === 'development';
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDev ? " 'unsafe-eval'" : ''}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "media-src 'self' blob:",
    "font-src 'self' data:",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ');
}

function applyNoStore(response: NextResponse): NextResponse {
  response.headers.set('Cache-Control', 'private, no-store, max-age=0');
  return response;
}

export async function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname;

  // 0. API CSRF origin guard + private no-store cache headers
  if (path.startsWith('/api')) {
    if (MUTATING_METHODS.has(request.method) && !isSameOriginMutation(request)) {
      return applyNoStore(
        NextResponse.json(
          { error: 'Forbidden: cross-origin state-mutating request rejected.' },
          { status: 403 }
        )
      );
    }
    return applyNoStore(NextResponse.next());
  }

  // Per-request cryptographic nonce CSP for HTML page routes
  const nonce = btoa(crypto.randomUUID());
  const cspHeader = buildPageCsp(nonce);
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set('x-nonce', nonce);
  requestHeaders.set('Content-Security-Policy', cspHeader);

  const nextWithCsp = () => {
    const response = NextResponse.next({ request: { headers: requestHeaders } });
    response.headers.set('Content-Security-Policy', cspHeader);
    return response;
  };

  const redirectWithCsp = (url: URL, noStore = false) => {
    const response = NextResponse.redirect(url);
    response.headers.set('Content-Security-Policy', cspHeader);
    return noStore ? applyNoStore(response) : response;
  };

  // Public compliance notices & sanitized document verification lookup
  if (
    path === '/privacy' ||
    path === '/terms' ||
    path === '/verify' ||
    path.startsWith('/verify/')
  ) {
    return nextWithCsp();
  }

  const token = request.cookies.get(COOKIE_NAME)?.value;

  const session = token ? await verifyToken(token) : null;

  // 1. If trying to access login or registration page while authenticated
  if (path === '/login' || path === '/register') {
    if (session) {
      return redirectWithCsp(new URL(getHomeForSession(session), request.url));
    }
    return nextWithCsp();
  }

  // 2. Protected dashboard routes
  if (path.startsWith('/dashboard')) {
    if (!session) {
      let targetPortal = '';
      if (path.startsWith('/dashboard/teacher')) targetPortal = '?portal=teacher';
      else if (path.startsWith('/dashboard/boarding')) targetPortal = '?portal=boarding';
      else if (path.startsWith('/dashboard/medical')) targetPortal = '?portal=medical';
      else if (path.startsWith('/dashboard/parent')) targetPortal = '?portal=parent';
      else if (path.startsWith('/dashboard/admin/super-admin')) targetPortal = '?portal=super-admin';
      else if (path.startsWith('/dashboard/admin')) targetPortal = '?portal=admin';

      return redirectWithCsp(new URL(`/login${targetPortal}`, request.url), true);
    }

    // Direct /dashboard root redirect to role home
    if (path === '/dashboard' || path === '/dashboard/') {
      return redirectWithCsp(new URL(getHomeForSession(session), request.url), true);
    }

    // Super Admin-only Command Center route protection at proxy edge
    if (path.startsWith('/dashboard/admin/super-admin') && !session.isSuperAdmin) {
      return redirectWithCsp(new URL('/dashboard/admin', request.url), true);
    }

    // School Super Admin has unrestricted visibility across ALL school dashboards
    if (session.isSuperAdmin && session.role === 'ADMIN') {
      return applyNoStore(nextWithCsp());
    }

    // Standard role-specific section guards
    if (path.startsWith('/dashboard/admin') && session.role !== 'ADMIN') {
      return redirectWithCsp(new URL(ROLE_DASHBOARDS[session.role], request.url), true);
    }
    if (path.startsWith('/dashboard/teacher') && session.role !== 'TEACHER') {
      return redirectWithCsp(new URL(ROLE_DASHBOARDS[session.role], request.url), true);
    }
    if (path.startsWith('/dashboard/boarding') && session.role !== 'BOARDING_STAFF') {
      return redirectWithCsp(new URL(ROLE_DASHBOARDS[session.role], request.url), true);
    }
    if (path.startsWith('/dashboard/medical') && session.role !== 'MEDICAL_STAFF') {
      return redirectWithCsp(new URL(ROLE_DASHBOARDS[session.role], request.url), true);
    }
    if (path.startsWith('/dashboard/parent') && session.role !== 'PARENT') {
      return redirectWithCsp(new URL(ROLE_DASHBOARDS[session.role], request.url), true);
    }
    if (path.startsWith('/dashboard/verify-id') && session.role === 'PARENT') {
      return redirectWithCsp(new URL('/dashboard/parent', request.url), true);
    }
    if (path.startsWith('/dashboard/gate-pass') && session.role === 'PARENT') {
      return redirectWithCsp(new URL('/dashboard/parent', request.url), true);
    }

    return applyNoStore(nextWithCsp());
  }

  // Root path redirect
  if (path === '/') {
    if (session) {
      return redirectWithCsp(new URL(getHomeForSession(session), request.url));
    }
    return redirectWithCsp(new URL('/login', request.url));
  }

  return nextWithCsp();
}

export const config = {
  matcher: [
    {
      source: '/((?!_next/static|_next/image|favicon.ico).*)',
      missing: [
        { type: 'header', key: 'next-router-prefetch' },
        { type: 'header', key: 'purpose', value: 'prefetch' },
      ],
    },
  ],
};
