import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiAuth } from '@/lib/session';
import { resolveParentAccessibleStudentIds } from '@/lib/parent-scope';
import { parseSnapshotJson } from '@/lib/grading';

export async function GET(request: NextRequest) {
  const { session, error } = await requireApiAuth(['PARENT'], { moduleKey: 'RESULTS' });
  if (error) return error;

  const { searchParams } = new URL(request.url);
  const requestedStudentId = searchParams.get('studentId');
  const termId = searchParams.get('termId') || undefined;

  const scope = await resolveParentAccessibleStudentIds(
    session,
    requestedStudentId
  );
  if (scope.error) return scope.error;
  const targetIds = scope.targetIds;

  // PRD FR15: Strictly filter publishedAt IS NOT NULL and read from snapshotJson
  const rows = await prisma.result.findMany({
    where: {
      studentId: { in: targetIds },
      publishedAt: { not: null },
      ...(termId ? { termId } : {}),
    },
    select: {
      id: true,
      studentId: true,
      termId: true,
      publishedAt: true,
      snapshotJson: true,
      student: {
        select: {
          id: true,
          firstName: true,
          lastName: true,
          regNumber: true,
          classArm: { select: { label: true } },
        },
      },
      term: {
        select: {
          id: true,
          label: true,
          session: { select: { label: true } },
        },
      },
    },
    orderBy: { publishedAt: 'desc' },
  });

  const results = rows
    .map((r) => ({
      id: r.id,
      studentId: r.studentId,
      student: r.student,
      term: r.term,
      publishedAt: r.publishedAt,
      snapshot: parseSnapshotJson(r.snapshotJson),
    }))
    .filter((r) => r.snapshot !== null);

  return NextResponse.json({ results });
}
