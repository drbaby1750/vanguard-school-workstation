import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiAuth } from '@/lib/session';
import { resolveParentAccessibleStudentIds } from '@/lib/parent-scope';

export async function GET(request: NextRequest) {
  const { session, error } = await requireApiAuth(['PARENT'], { moduleKey: 'CONDUCT' });
  if (error) return error;

  const { searchParams } = new URL(request.url);
  const requestedStudentId = searchParams.get('studentId');

  const scope = await resolveParentAccessibleStudentIds(
    session,
    requestedStudentId
  );
  if (scope.error) return scope.error;
  const targetIds = scope.targetIds;

  const logs = await prisma.behaviorLog.findMany({
    where: { studentId: { in: targetIds } },
    select: {
      id: true,
      studentId: true,
      type: true,
      category: true,
      title: true,
      description: true,
      points: true,
      createdAt: true,
      student: {
        select: {
          id: true,
          firstName: true,
          lastName: true,
          regNumber: true,
          classArm: { select: { label: true } },
        },
      },
      recordedBy: { select: { name: true, role: true } },
    },
    orderBy: { createdAt: 'desc' },
  });

  return NextResponse.json({ logs });
}
