import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiAuth } from '@/lib/session';
import { getMedicalMediaObject, sanitizeFilename } from '@/lib/media-storage';
import { getInventoryPermissionFlags } from '@/lib/inventory';

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ attachmentId: string }> }
) {
  const { session, error } = await requireApiAuth(['ADMIN', 'BOARDING_STAFF'], {
    moduleKey: 'INVENTORY',
  });
  if (error) return error;

  const isBoardingStaff = session.role === 'BOARDING_STAFF' && !session.isSuperAdmin;
  const perms = getInventoryPermissionFlags(session);
  if (!isBoardingStaff && !perms.hasAny) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const { attachmentId } = await context.params;

  const attachment = await prisma.inventoryMediaAttachment.findUnique({
    where: { id: attachmentId },
    include: {
      inspection: {
        select: { locker: { select: { hostelHouseId: true } } },
      },
      damageReport: {
        select: {
          student: {
            select: { hostelAssignment: { select: { houseId: true } } },
          },
        },
      },
    },
  });

  if (!attachment || attachment.schoolId !== session.schoolId) {
    return NextResponse.json({ error: 'Attachment not found.' }, { status: 404 });
  }

  if (isBoardingStaff) {
    if (attachment.scope === 'LOCKER_INSPECTION') {
      if (attachment.inspection?.locker.hostelHouseId !== session.hostelHouseId) {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
      }
    } else if (
      attachment.damageReport?.student.hostelAssignment?.houseId !== session.hostelHouseId
    ) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }
  }

  const data = await getMedicalMediaObject(attachment.storageKey);
  if (!data) {
    return NextResponse.json({ error: 'Stored file not found.' }, { status: 404 });
  }

  const { searchParams } = new URL(request.url);
  const asDownload =
    searchParams.get('download') === '1' ||
    (attachment.mimeType === 'application/pdf' && searchParams.get('inline') !== '1');
  const safeName = sanitizeFilename(attachment.originalName);

  return new NextResponse(new Uint8Array(data), {
    status: 200,
    headers: {
      'Content-Type': attachment.mimeType || 'application/octet-stream',
      'Content-Length': String(data.length),
      'Content-Disposition': `${asDownload ? 'attachment' : 'inline'}; filename="${safeName}"`,
      'Cache-Control': 'private, no-store, max-age=0',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; sandbox",
    },
  });
}
