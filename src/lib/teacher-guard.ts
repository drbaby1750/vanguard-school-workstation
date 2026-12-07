import { prisma } from '@/lib/prisma';
import { VerifiedSession } from '@/lib/session';

/**
 * Verifies that a TEACHER is explicitly assigned to the given ClassArmSubject
 * (or that the caller is an ADMIN within the same school).
 */
export async function verifyTeacherSubjectAccess(
  session: VerifiedSession,
  classArmSubjectId: string
) {
  const assignment = await prisma.classArmSubject.findUnique({
    where: { id: classArmSubjectId },
    include: {
      classArm: {
        select: { id: true, schoolId: true, label: true, formTeacherId: true },
      },
      subject: { select: { id: true, name: true, code: true } },
    },
  });

  if (!assignment || assignment.classArm.schoolId !== session.schoolId) {
    return { allowed: false as const, status: 404 as const, assignment: null };
  }

  if (session.role === 'ADMIN') {
    return { allowed: true as const, status: 200 as const, assignment };
  }

  if (session.role === 'TEACHER' && assignment.teacherId === session.userId) {
    return { allowed: true as const, status: 200 as const, assignment };
  }

  return { allowed: false as const, status: 403 as const, assignment: null };
}

/**
 * Returns all ClassArm IDs a teacher is assigned to via subject teaching or form teacher role.
 */
export async function getTeacherClassArmIds(
  teacherId: string,
  schoolId: string
): Promise<string[]> {
  const [subjectAssignments, formArms] = await Promise.all([
    prisma.classArmSubject.findMany({
      where: {
        teacherId,
        classArm: { schoolId },
      },
      select: { classArmId: true },
    }),
    prisma.classArm.findMany({
      where: {
        formTeacherId: teacherId,
        schoolId,
      },
      select: { id: true },
    }),
  ]);

  const ids = new Set<string>();
  for (const s of subjectAssignments) ids.add(s.classArmId);
  for (const a of formArms) ids.add(a.id);
  return Array.from(ids);
}

/**
 * Verifies a teacher or admin can access a specific student (never leaks medicalNotes).
 */
export async function verifyTeacherStudentAccess(
  session: VerifiedSession,
  studentId: string
): Promise<boolean> {
  const student = await prisma.student.findUnique({
    where: { id: studentId },
    select: { id: true, schoolId: true, classArmId: true },
  });

  if (!student || student.schoolId !== session.schoolId) {
    return false;
  }

  if (session.role === 'ADMIN') {
    return true;
  }

  if (session.role !== 'TEACHER') {
    return false;
  }

  const allowedArmIds = await getTeacherClassArmIds(session.userId, session.schoolId);
  return allowedArmIds.includes(student.classArmId);
}
