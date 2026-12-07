import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiAuth } from '@/lib/session';
import { hasPermission } from '@/lib/governance';
import { getRequestIp, recordAuditLog } from '@/lib/audit';
import { verifyBoardingStudentAccess } from '@/lib/boarding-guard';

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { session, error } = await requireApiAuth(['BOARDING_STAFF', 'ADMIN'], {
    moduleKey: 'BOARDING',
  });
  if (error) return error;

  if (session.role === 'ADMIN' && !hasPermission(session, 'MANAGE_BOARDING')) {
    return NextResponse.json(
      { error: 'You do not have permission to manage boarding records.' },
      { status: 403 }
    );
  }

  const { id } = await context.params;

  const exeat = await prisma.exeat.findUnique({
    where: { id },
    select: { id: true, studentId: true, returnedAt: true },
  });

  if (!exeat) {
    return NextResponse.json({ error: 'Exeat record not found.' }, { status: 404 });
  }

  const guard = await verifyBoardingStudentAccess(session, exeat.studentId);
  if (!guard.allowed) {
    return NextResponse.json(
      { error: 'You can only update exeats for students in your boarding house.' },
      { status: guard.status }
    );
  }

  const updated = await prisma.exeat.update({
    where: { id },
    data: { returnedAt: new Date() },
    include: {
      student: {
        select: {
          id: true,
          firstName: true,
          lastName: true,
          regNumber: true,
        },
      },
      approvingStaff: { select: { id: true, name: true } },
    },
  });

  await recordAuditLog({
    schoolId: session.schoolId,
    actorId: session.userId,
    actorName: session.name,
    actorRole: session.role,
    action: 'EXEAT_RETURN',
    targetType: 'Exeat',
    targetId: updated.id,
    summary: `Marked boarder ${updated.student.firstName} ${updated.student.lastName} (${updated.student.regNumber}) returned from exeat`,
    ipAddress: getRequestIp(request),
  });

  return NextResponse.json({ exeat: updated });
}

export const PATCH = POST;
