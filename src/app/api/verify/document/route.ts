import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getVerifiedSession, type VerifiedSession } from '@/lib/session';
import { hasPermission } from '@/lib/governance';
import { getRequestIp } from '@/lib/audit';
import { checkEndpointRateLimit, getClientIp } from '@/lib/rate-limit';
import { logServerError } from '@/lib/logger';
import { verifyAuthorityDocumentLookup } from '@/lib/authority-stamps';

async function isAuthorisedVerificationStaff(
  session: VerifiedSession | null
): Promise<boolean> {
  if (!session) return false;
  if (session.isSuperAdmin) return true;
  if (session.role === 'PARENT') return false;
  if (
    session.role === 'ADMIN' &&
    (hasPermission(session, 'MANAGE_AUTHORITY_STAMPS') ||
      hasPermission(session, 'ISSUE_OFFICIAL_DOCUMENTS') ||
      hasPermission(session, 'REVIEW_OFFICIAL_DOCUMENTS') ||
      hasPermission(session, 'APPROVE_OFFICIAL_DOCUMENTS') ||
      hasPermission(session, 'VIEW_STAMP_HISTORY'))
  ) {
    return true;
  }
  const signatory = await prisma.authoritySignatory.findFirst({
    where: { schoolId: session.schoolId, staffId: session.userId, status: 'ACTIVE' },
    select: { id: true },
  });
  return Boolean(signatory);
}

export async function GET(request: NextRequest) {
  try {
    const clientIp = getClientIp(request);
    const rate = checkEndpointRateLimit('verify-document', clientIp, 25, 5 * 60 * 1000);
    if (!rate.allowed) {
      return NextResponse.json(
        {
          error: `Too many verification lookups. Please try again in ${rate.retryAfterSeconds} seconds.`,
        },
        {
          status: 429,
          headers: { 'Retry-After': String(rate.retryAfterSeconds) },
        }
      );
    }

    const { searchParams } = new URL(request.url);
    const token = searchParams.get('token');
    const documentRef = searchParams.get('ref');
    const verificationCode = searchParams.get('code');

    const session = await getVerifiedSession().catch(() => null);
    const isAuthorisedStaff = await isAuthorisedVerificationStaff(session);

    if (!token && (!documentRef || !verificationCode)) {
      if (!session || !documentRef) {
        return NextResponse.json(
          {
            error:
              'Provide either a scanned verification token or both Document Reference and Verification Code.',
          },
          { status: 400 }
        );
      }
      if (!isAuthorisedStaff) {
        return NextResponse.json(
          {
            error:
              'Forbidden: verification code is required unless signed in as authorised school staff.',
          },
          { status: 403 }
        );
      }
      const staffResult = await verifyAuthorityDocumentLookup({
        documentRef,
        ipAddress: getRequestIp(request),
        actor: {
          id: session.userId,
          name: session.name,
          role: session.role,
          schoolId: session.schoolId,
          isAuthorisedStaff: true,
        },
      });
      return NextResponse.json(staffResult);
    }

    const result = await verifyAuthorityDocumentLookup({
      token,
      documentRef,
      verificationCode,
      ipAddress: getRequestIp(request),
      actor: session
        ? {
            id: session.userId,
            name: session.name,
            role: session.role,
            schoolId: session.schoolId,
            isAuthorisedStaff,
          }
        : null,
    });

    return NextResponse.json(result);
  } catch (err) {
    logServerError('[GET /api/verify/document]', err);
    return NextResponse.json(
      { error: 'Unable to complete document verification lookup.' },
      { status: 500 }
    );
  }
}
