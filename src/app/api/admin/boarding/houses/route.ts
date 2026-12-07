import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiAuth } from '@/lib/session';

export async function GET() {
  const { session, error } = await requireApiAuth(['ADMIN'], { moduleKey: 'BOARDING' });
  if (error) return error;

  const [houses, boarders, boardingStaff, exeats] = await Promise.all([
    prisma.hostelHouse.findMany({
      where: { schoolId: session.schoolId },
      include: {
        staff: {
          where: { active: true },
          select: { id: true, name: true, email: true },
        },
        assignments: {
          include: {
            student: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                regNumber: true,
                isBoarder: true,
                medicalNotes: true,
                classArm: { select: { id: true, label: true } },
              },
            },
          },
          orderBy: [{ roomLabel: 'asc' }, { bedLabel: 'asc' }],
        },
      },
      orderBy: { name: 'asc' },
    }),
    prisma.student.findMany({
      where: { schoolId: session.schoolId, isBoarder: true },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        regNumber: true,
        isBoarder: true,
        medicalNotes: true,
        classArm: { select: { id: true, label: true } },
        hostelAssignment: {
          include: { house: { select: { id: true, name: true } } },
        },
      },
      orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
    }),
    prisma.staff.findMany({
      where: {
        schoolId: session.schoolId,
        active: true,
        role: { in: ['ADMIN', 'BOARDING_STAFF'] },
      },
      select: { id: true, name: true, role: true, hostelHouseId: true },
      orderBy: { name: 'asc' },
    }),
    prisma.exeat.findMany({
      where: { student: { schoolId: session.schoolId } },
      include: {
        student: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            regNumber: true,
            hostelAssignment: {
              include: { house: { select: { id: true, name: true } } },
            },
          },
        },
        approvingStaff: { select: { id: true, name: true, role: true } },
      },
      orderBy: { departedAt: 'desc' },
      take: 40,
    }),
  ]);

  return NextResponse.json({ houses, boarders, boardingStaff, exeats });
}

export async function POST(request: NextRequest) {
  const { session, error } = await requireApiAuth(['ADMIN'], { moduleKey: 'BOARDING' });
  if (error) return error;

  try {
    const body = await request.json();
    const name = typeof body?.name === 'string' ? body.name.trim() : '';
    if (!name) {
      return NextResponse.json({ error: 'Boarding house name is required.' }, { status: 400 });
    }

    const house = await prisma.hostelHouse.create({
      data: {
        schoolId: session.schoolId,
        name,
      },
    });

    return NextResponse.json({ house }, { status: 201 });
  } catch (err) {
    console.error('Create boarding house error:', err);
    return NextResponse.json({ error: 'Failed to create boarding house.' }, { status: 500 });
  }
}
