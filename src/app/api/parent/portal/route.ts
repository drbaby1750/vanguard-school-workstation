import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiAuth } from '@/lib/session';
import { resolveParentAccessibleStudentIds } from '@/lib/parent-scope';
import { parseSnapshotJson } from '@/lib/grading';

export async function GET(request: NextRequest) {
  const { session, error } = await requireApiAuth(['PARENT']);
  if (error) return error;

  const { searchParams } = new URL(request.url);
  const requestedStudentId = searchParams.get('studentId');
  const scope = await resolveParentAccessibleStudentIds(
    session,
    requestedStudentId
  );
  if (scope.error) return scope.error;

  const rawStudents =
    scope.targetIds.length === 0
      ? []
      : await prisma.student.findMany({
          where: {
            id: { in: scope.targetIds },
            schoolId: session.schoolId,
          },
          select: {
            id: true,
            schoolId: true,
            firstName: true,
            lastName: true,
            regNumber: true,
            dateOfBirth: true,
            isBoarder: true,
            classArmId: true,
            classArm: { select: { id: true, label: true } },
            hostelAssignment: {
              select: {
                id: true,
                houseId: true,
                roomLabel: true,
                bedLabel: true,
                house: { select: { id: true, name: true } },
              },
            },
            attendance: {
              orderBy: { date: 'desc' },
              take: 30,
              select: {
                id: true,
                date: true,
                status: true,
                classArmSubjectId: true,
                recordedOffline: true,
                classArmSubject: {
                  select: {
                    subject: { select: { name: true, code: true } },
                  },
                },
              },
            },
            results: {
              where: { publishedAt: { not: null } },
              orderBy: { publishedAt: 'desc' },
              select: {
                id: true,
                termId: true,
                publishedAt: true,
                snapshotJson: true,
                term: {
                  select: {
                    id: true,
                    label: true,
                    session: { select: { id: true, label: true } },
                  },
                },
              },
            },
            invoices: {
              orderBy: { createdAt: 'desc' },
              select: {
                id: true,
                amountDue: true,
                createdAt: true,
                term: {
                  select: {
                    id: true,
                    label: true,
                    session: { select: { label: true } },
                  },
                },
                payments: {
                  orderBy: { recordedAt: 'desc' },
                  select: {
                    id: true,
                    amountPaid: true,
                    method: true,
                    reference: true,
                    recordedAt: true,
                  },
                },
              },
            },
            exeats: {
              orderBy: { departedAt: 'desc' },
              take: 10,
              select: {
                id: true,
                requestedBy: true,
                departedAt: true,
                expectedReturnAt: true,
                returnedAt: true,
                approvingStaff: { select: { name: true } },
              },
            },
            behaviorLogs: {
              orderBy: { createdAt: 'desc' },
              take: 20,
              select: {
                id: true,
                type: true,
                category: true,
                title: true,
                description: true,
                points: true,
                createdAt: true,
                recordedBy: { select: { name: true, role: true } },
              },
            },
          },
          orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
        });

  const wards = rawStudents.map((student) => ({
    ...student,
    publishedSnapshots: student.results
      .map((r) => ({
        resultId: r.id,
        termId: r.termId,
        termLabel: r.term.label,
        sessionLabel: r.term.session.label,
        publishedAt: r.publishedAt,
        snapshot: parseSnapshotJson(r.snapshotJson),
      }))
      .filter((item) => item.snapshot !== null),
  }));

  const classArmIds = Array.from(new Set(wards.map((w) => w.classArmId)));
  const hostelHouseIds = Array.from(
    new Set(
      wards
        .map((w) => w.hostelAssignment?.houseId)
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
        ...(hostelHouseIds.length > 0
          ? [{ hostelHouseId: { in: hostelHouseIds } }]
          : []),
      ],
    },
    include: {
      classArm: { select: { id: true, label: true } },
      hostelHouse: { select: { id: true, name: true } },
    },
    orderBy: { createdAt: 'desc' },
    take: 20,
  });

  return NextResponse.json({
    guardian: {
      id: session.userId,
      name: session.name,
      email: session.email,
    },
    wards,
    announcements,
  });
}
