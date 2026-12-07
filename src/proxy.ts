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

  const expectedHost = (
    request.headers.get('x-forwarded-host')?.split(',')[0]?.trim() ||
    request.headers.get('host') ||
    request.nextUrl.host
  )
    .trim()
    .toLowerCase();

  const origin = request.headers.get('origin')?.trim();
  if (origin) {
    try {
      const originHost = new URL(origin).host.trim().toLowerCase();
      return originHost === expectedHost;
    } catch {
      return false;
    }
  }

  const referer = request.headers.get('referer')?.trim();
  if (referer) {
    try {
      const refererHost = new URL(referer).host.trim().toLowerCase();
      return refererHost === expectedHost;
    } catch {
      return false;
    }
  }

  // Allow non-browser / server-to-server requests that neither claim cross-site nor carry Origin/Referer
  return true;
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

  // Public compliance notices & sanitized document verification lookup
  if (
    path === '/privacy' ||
    path === '/terms' ||
    path === '/verify' ||
    path.startsWith('/verify/')
  ) {
    return NextResponse.next();
  }

  const token = request.cookies.get(COOKIE_NAME)?.value;

  const session = token ? await verifyToken(token) : null;

  // 1. If trying to access login or registration page while authenticated
  if (path === '/login' || path === '/register') {
    if (session) {
      return NextResponse.redirect(new URL(getHomeForSession(session), request.url));
    }
    return NextResponse.next();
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

      return applyNoStore(
        NextResponse.redirect(new URL(`/login${targetPortal}`, request.url))
      );
    }

    // Direct /dashboard root redirect to role home
    if (path === '/dashboard' || path === '/dashboard/') {
      return applyNoStore(
        NextResponse.redirect(new URL(getHomeForSession(session), request.url))
      );
    }

    // Super Admin-only Command Center route protection at proxy edge
    if (path.startsWith('/dashboard/admin/super-admin') && !session.isSuperAdmin) {
      return applyNoStore(
        NextResponse.redirect(new URL('/dashboard/admin', request.url))
      );
    }

    // School Super Admin has unrestricted visibility across ALL school dashboards
    if (session.isSuperAdmin && session.role === 'ADMIN') {
      return applyNoStore(NextResponse.next());
    }

    // Standard role-specific section guards
    if (path.startsWith('/dashboard/admin') && session.role !== 'ADMIN') {
      return applyNoStore(
        NextResponse.redirect(new URL(ROLE_DASHBOARDS[session.role], request.url))
      );
    }
    if (path.startsWith('/dashboard/teacher') && session.role !== 'TEACHER') {
      return applyNoStore(
        NextResponse.redirect(new URL(ROLE_DASHBOARDS[session.role], request.url))
      );
    }
    if (path.startsWith('/dashboard/boarding') && session.role !== 'BOARDING_STAFF') {
      return applyNoStore(
        NextResponse.redirect(new URL(ROLE_DASHBOARDS[session.role], request.url))
      );
    }
    if (path.startsWith('/dashboard/medical') && session.role !== 'MEDICAL_STAFF') {
      return applyNoStore(
        NextResponse.redirect(new URL(ROLE_DASHBOARDS[session.role], request.url))
      );
    }
    if (path.startsWith('/dashboard/parent') && session.role !== 'PARENT') {
      return applyNoStore(
        NextResponse.redirect(new URL(ROLE_DASHBOARDS[session.role], request.url))
      );
    }
    if (path.startsWith('/dashboard/verify-id') && session.role === 'PARENT') {
      return applyNoStore(
        NextResponse.redirect(new URL('/dashboard/parent', request.url))
      );
    }
    if (path.startsWith('/dashboard/gate-pass') && session.role === 'PARENT') {
      return applyNoStore(
        NextResponse.redirect(new URL('/dashboard/parent', request.url))
      );
    }

    return applyNoStore(NextResponse.next());
  }

  // Root path redirect
  if (path === '/') {
    if (session) {
      return NextResponse.redirect(new URL(getHomeForSession(session), request.url));
    }
    return NextResponse.redirect(new URL('/login', request.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    '/',
    '/login',
    '/register',
    '/privacy',
    '/terms',
    '/verify',
    '/verify/:path*',
    '/dashboard/:path*',
    '/api/:path*',
  ],
};
