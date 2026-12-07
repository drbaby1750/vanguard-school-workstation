import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { VerifiedSession } from '@/lib/session';

/**
 * Resolves accessible student IDs for parent-facing API routes.
 * Verified PARENT accounts see only wards linked via StudentGuardian (or 403).
 * Designated School Super Admin accounts may inspect any student within their school.
 */
export async function resolveParentAccessibleStudentIds(
  session: VerifiedSession,
  requestedStudentId: string | null
): Promise<{ targetIds: string[]; error?: NextResponse }> {
  if (session.isSuperAdmin) {
    if (requestedStudentId) {
      const student = await prisma.student.findFirst({
        where: { id: requestedStudentId, schoolId: session.schoolId },
        select: { id: true },
      });
      if (!student) {
        return {
          targetIds: [],
          error: NextResponse.json(
            { error: 'Student not found in your school' },
            { status: 404 }
          ),
        };
      }
      return { targetIds: [student.id] };
    }

    const students = await prisma.student.findMany({
      where: { schoolId: session.schoolId },
      select: { id: true },
      orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
      take: 20,
    });
    return { targetIds: students.map((s) => s.id) };
  }

  const links = await prisma.studentGuardian.findMany({
    where: { guardianId: session.userId },
    select: { studentId: true },
  });
  const allowedStudentIds = new Set(links.map((l) => l.studentId));

  if (requestedStudentId && !allowedStudentIds.has(requestedStudentId)) {
    return {
      targetIds: [],
      error: NextResponse.json(
        { error: 'Forbidden: student is not linked to your guardian account' },
        { status: 403 }
      ),
    };
  }

  return {
    targetIds: requestedStudentId
      ? [requestedStudentId]
      : Array.from(allowedStudentIds),
  };
}

/**
 * Checks which linked wards have a Sponsor-only relationship (non-legal-guardian)
 * without a direct invite or Parent/Mother/Father/Guardian approval, so medical records
 * and clinic media remain strictly protected under NDPA child health privacy rules.
 */
export async function getRestrictedSponsorStudentIdSet(
  guardianId: string,
  studentIds: string[]
): Promise<Set<string>> {
  if (studentIds.length === 0) return new Set();

  const [approvedRequests, redeemedInvites] = await Promise.all([
    prisma.parentRegistrationRequest.findMany({
      where: {
        existingGuardianId: guardianId,
        studentId: { in: studentIds },
        status: 'APPROVED',
      },
      select: { studentId: true, relationship: true },
    }),
    prisma.parentInvite.findMany({
      where: {
        redeemedByGuardianId: guardianId,
        studentId: { in: studentIds },
      },
      select: { studentId: true },
    }),
  ]);

  const trustedInviteStudents = new Set(redeemedInvites.map((i) => i.studentId));
  const restricted = new Set<string>();

  for (const sId of studentIds) {
    if (trustedInviteStudents.has(sId)) continue;
    const reqs = approvedRequests.filter((r) => r.studentId === sId);
    if (reqs.length === 0) continue;
    const hasLegalGuardianRel = reqs.some(
      (r) => r.relationship.trim().toLowerCase() !== 'sponsor'
    );
    if (!hasLegalGuardianRel) {
      restricted.add(sId);
    }
  }

  return restricted;
}

export async function resolveParentMedicalStudentIds(
  session: VerifiedSession,
  requestedStudentId: string | null
): Promise<{ targetIds: string[]; error?: NextResponse }> {
  const scope = await resolveParentAccessibleStudentIds(session, requestedStudentId);
  if (scope.error || session.isSuperAdmin || scope.targetIds.length === 0) {
    return scope;
  }

  const restrictedSet = await getRestrictedSponsorStudentIdSet(
    session.userId,
    scope.targetIds
  );
  const allowedIds = scope.targetIds.filter((id) => !restrictedSet.has(id));

  if (allowedIds.length === 0) {
    return {
      targetIds: [],
      error: NextResponse.json(
        {
          error:
            'Forbidden: Sponsor / Relative accounts are excluded from confidential student medical records under NDPA child-health rules.',
        },
        { status: 403 }
      ),
    };
  }

  return { targetIds: allowedIds };
}
