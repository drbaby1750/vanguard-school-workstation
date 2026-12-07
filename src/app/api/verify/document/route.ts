import { NextRequest, NextResponse } from 'next/server';
import { getVerifiedSession } from '@/lib/session';
import { getRequestIp } from '@/lib/audit';
import { logServerError } from '@/lib/logger';
import { verifyAuthorityDocumentLookup } from '@/lib/authority-stamps';

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const token = searchParams.get('token');
    const documentRef = searchParams.get('ref');
    const verificationCode = searchParams.get('code');

    if (!token && (!documentRef || !verificationCode)) {
      const session = await getVerifiedSession();
      if (!session || !documentRef) {
        return NextResponse.json(
          {
            error:
              'Provide either a scanned verification token or both Document Reference and Verification Code.',
          },
          { status: 400 }
        );
      }
      const staffResult = await verifyAuthorityDocumentLookup({
        documentRef,
        ipAddress: getRequestIp(request),
        actor: { id: session.userId, name: session.name, role: session.role },
      });
      return NextResponse.json(staffResult);
    }

    const session = await getVerifiedSession().catch(() => null);
    const result = await verifyAuthorityDocumentLookup({
      token,
      documentRef,
      verificationCode,
      ipAddress: getRequestIp(request),
      actor: session
        ? { id: session.userId, name: session.name, role: session.role }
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
