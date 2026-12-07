import { prisma } from '@/lib/prisma';
import { VerifiedSession } from '@/lib/session';

/**
 * Resolves and verifies the HostelHouse scope for BOARDING_STAFF or ADMIN.
 */
export async function resolveAuthorizedHostelHouse(
  session: VerifiedSession,
  requestedHouseId?: string | null
) {
  if (session.role === 'ADMIN') {
    if (!requestedHouseId) {
      return { allowed: true as const, houseId: null };
    }
    const house = await prisma.hostelHouse.findUnique({
      where: { id: requestedHouseId },
      select: { id: true, schoolId: true },
    });
    if (!house || house.schoolId !== session.schoolId) {
      return { allowed: false as const, status: 403 as const, houseId: null };
    }
    return { allowed: true as const, houseId: house.id };
  }

  if (session.role !== 'BOARDING_STAFF' || !session.hostelHouseId) {
    return { allowed: false as const, status: 403 as const, houseId: null };
  }

  if (requestedHouseId && requestedHouseId !== session.hostelHouseId) {
    return { allowed: false as const, status: 403 as const, houseId: null };
  }

  return { allowed: true as const, houseId: session.hostelHouseId };
}

/**
 * Verifies a student is a boarder within the caller's authorized school and hostel house.
 */
export async function verifyBoardingStudentAccess(
  session: VerifiedSession,
  studentId: string
) {
  const student = await prisma.student.findUnique({
    where: { id: studentId },
    select: {
      id: true,
      schoolId: true,
      firstName: true,
      lastName: true,
      regNumber: true,
      isBoarder: true,
      medicalNotes: true,
      hostelAssignment: {
        select: { id: true, houseId: true, roomLabel: true, bedLabel: true },
      },
    },
  });

  if (!student || student.schoolId !== session.schoolId) {
    return { allowed: false as const, status: 404 as const, student: null };
  }

  if (!student.isBoarder) {
    return { allowed: false as const, status: 400 as const, student: null };
  }

  if (session.role === 'ADMIN') {
    return { allowed: true as const, status: 200 as const, student };
  }

  if (
    session.role === 'BOARDING_STAFF' &&
    session.hostelHouseId &&
    student.hostelAssignment?.houseId === session.hostelHouseId
  ) {
    return { allowed: true as const, status: 200 as const, student };
  }

  return { allowed: false as const, status: 403 as const, student: null };
}
