import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiAuth } from '@/lib/session';
import { hasPermission } from '@/lib/governance';
import { getRequestIp, recordAuditLog } from '@/lib/audit';
import { getTeacherClassArmIds } from '@/lib/teacher-guard';

export async function GET() {
  const { session, error } = await requireApiAuth(
    ['ADMIN', 'TEACHER', 'BOARDING_STAFF', 'MEDICAL_STAFF', 'PARENT'],
    { moduleKey: 'COMMUNICATIONS' }
  );
  if (error) return error;

  if (session.role === 'ADMIN') {
    const [announcements, classArms, hostelHouses] = await Promise.all([
      prisma.announcement.findMany({
        where: {
          OR: [
            { schoolId: session.schoolId },
            { schoolId: null, classArmId: null, hostelHouseId: null },
            { classArm: { schoolId: session.schoolId } },
            { hostelHouse: { schoolId: session.schoolId } },
          ],
        },
        include: {
          classArm: { select: { id: true, label: true } },
          hostelHouse: { select: { id: true, name: true } },
        },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.classArm.findMany({
        where: { schoolId: session.schoolId },
        select: { id: true, label: true },
        orderBy: { label: 'asc' },
      }),
      prisma.hostelHouse.findMany({
        where: { schoolId: session.schoolId },
        select: { id: true, name: true },
        orderBy: { name: 'asc' },
      }),
    ]);
    return NextResponse.json({ announcements, classArms, hostelHouses });
  }

  if (session.role === 'TEACHER') {
    const armIds = await getTeacherClassArmIds(session.userId, session.schoolId);
    const [announcements, classArms] = await Promise.all([
      prisma.announcement.findMany({
        where: {
          OR: [
            {
              classArmId: null,
              hostelHouseId: null,
              OR: [{ schoolId: session.schoolId }, { schoolId: null }],
            },
            ...(armIds.length > 0 ? [{ classArmId: { in: armIds } }] : []),
          ],
        },
        include: {
          classArm: { select: { id: true, label: true } },
          hostelHouse: { select: { id: true, name: true } },
        },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.classArm.findMany({
        where: { id: { in: armIds }, schoolId: session.schoolId },
        select: { id: true, label: true },
      }),
    ]);
    return NextResponse.json({ announcements, classArms, hostelHouses: [] });
  }

  if (session.role === 'BOARDING_STAFF') {
    const announcements = await prisma.announcement.findMany({
      where: {
        OR: [
          {
            classArmId: null,
            hostelHouseId: null,
            OR: [{ schoolId: session.schoolId }, { schoolId: null }],
          },
          ...(session.hostelHouseId
            ? [{ hostelHouseId: session.hostelHouseId }]
            : []),
        ],
      },
      include: {
        classArm: { select: { id: true, label: true } },
        hostelHouse: { select: { id: true, name: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
    return NextResponse.json({ announcements, classArms: [], hostelHouses: [] });
  }

  if (session.role === 'MEDICAL_STAFF') {
    const announcements = await prisma.announcement.findMany({
      where: {
        classArmId: null,
        hostelHouseId: null,
        OR: [{ schoolId: session.schoolId }, { schoolId: null }],
      },
      include: {
        classArm: { select: { id: true, label: true } },
        hostelHouse: { select: { id: true, name: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
    return NextResponse.json({ announcements, classArms: [], hostelHouses: [] });
  }

  // PARENT
  const links = await prisma.studentGuardian.findMany({
    where: { guardianId: session.userId },
    select: {
      student: {
        select: {
          classArmId: true,
          hostelAssignment: { select: { houseId: true } },
        },
      },
    },
  });
  const classArmIds = Array.from(new Set(links.map((l) => l.student.classArmId)));
  const houseIds = Array.from(
    new Set(
      links
        .map((l) => l.student.hostelAssignment?.houseId)
        .filter((id): id is string => Boolean(id))
    )
  );

  const announcements = await prisma.announcement.findMany({
    where: {
      OR: [
        {
          classArmId: null,
          hostelHouseId: null,
          OR: [{ schoolId: session.schoolId }, { schoolId: null }],
        },
        ...(classArmIds.length > 0 ? [{ classArmId: { in: classArmIds } }] : []),
        ...(houseIds.length > 0 ? [{ hostelHouseId: { in: houseIds } }] : []),
      ],
    },
    include: {
      classArm: { select: { id: true, label: true } },
      hostelHouse: { select: { id: true, name: true } },
    },
    orderBy: { createdAt: 'desc' },
  });

  return NextResponse.json({ announcements, classArms: [], hostelHouses: [] });
}

export async function POST(request: NextRequest) {
  const { session, error } = await requireApiAuth(['ADMIN', 'TEACHER'], {
    moduleKey: 'COMMUNICATIONS',
  });
  if (error) return error;

  if (session.role === 'ADMIN' && !hasPermission(session, 'MANAGE_COMMUNICATIONS')) {
    return NextResponse.json(
      { error: 'You do not have permission to manage school notices.' },
      { status: 403 }
    );
  }

  try {
    const body = await request.json();
    const title = typeof body?.title === 'string' ? body.title.trim() : '';
    const content = typeof body?.body === 'string' ? body.body.trim() : '';
    const classArmId =
      typeof body?.classArmId === 'string' && body.classArmId.trim()
        ? body.classArmId.trim()
        : null;
    const hostelHouseId =
      typeof body?.hostelHouseId === 'string' && body.hostelHouseId.trim()
        ? body.hostelHouseId.trim()
        : null;

    if (!title || !content) {
      return NextResponse.json(
        { error: 'Announcement title and body are required' },
        { status: 400 }
      );
    }

    if (session.role === 'TEACHER') {
      if (!classArmId || hostelHouseId) {
        return NextResponse.json(
          { error: 'Form teachers may only post announcements scoped to an assigned class arm.' },
          { status: 403 }
        );
      }
      const allowedArmIds = await getTeacherClassArmIds(
        session.userId,
        session.schoolId
      );
      if (!allowedArmIds.includes(classArmId)) {
        return NextResponse.json(
          { error: 'You are not assigned to this class arm.' },
          { status: 403 }
        );
      }
    }

    if (classArmId) {
      const arm = await prisma.classArm.findFirst({
        where: { id: classArmId, schoolId: session.schoolId },
        select: { id: true },
      });
      if (!arm) {
        return NextResponse.json(
          { error: 'Selected class arm does not belong to your school.' },
          { status: 404 }
        );
      }
    }

    if (session.role === 'ADMIN' && hostelHouseId) {
      const house = await prisma.hostelHouse.findFirst({
        where: { id: hostelHouseId, schoolId: session.schoolId },
        select: { id: true },
      });
      if (!house) {
        return NextResponse.json(
          { error: 'Selected boarding house does not belong to your school.' },
          { status: 404 }
        );
      }
    }

    const announcement = await prisma.announcement.create({
      data: {
        schoolId: session.schoolId,
        title,
        body: content,
        classArmId,
        hostelHouseId: session.role === 'ADMIN' ? hostelHouseId : null,
        authorName: session.name,
      },
      include: {
        classArm: { select: { id: true, label: true } },
        hostelHouse: { select: { id: true, name: true } },
      },
    });

    await recordAuditLog({
      schoolId: session.schoolId,
      actorId: session.userId,
      actorName: session.name,
      actorRole: session.role,
      action: 'ANNOUNCEMENT_CREATE',
      targetType: 'Announcement',
      targetId: announcement.id,
      summary: `Posted announcement "${announcement.title}"`,
      metadata: { classArmId, hostelHouseId },
      ipAddress: getRequestIp(request),
    });

    return NextResponse.json({ announcement }, { status: 201 });
  } catch (err) {
    console.error('Create announcement error:', err);
    return NextResponse.json({ error: 'Failed to create announcement' }, { status: 500 });
  }
}
