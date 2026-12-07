import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiAuth } from '@/lib/session';
import { getRequestIp, recordAuditLog } from '@/lib/audit';
import {
  getInventoryPermissionFlags,
  LOCKER_CONDITIONS,
  parseInventorySettings,
} from '@/lib/inventory';

const CONDITION_SET = new Set<string>(LOCKER_CONDITIONS);

class LockerConflictError extends Error {
  status: number;
  constructor(message: string, status = 409) {
    super(message);
    this.status = status;
  }
}

export async function POST(request: NextRequest) {
  const { session, error } = await requireApiAuth(['ADMIN'], {
    permission: 'ASSIGN_LOCKERS',
    moduleKey: 'INVENTORY',
  });
  if (error) return error;

  try {
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
    }

    const lockerId = typeof body.lockerId === 'string' ? body.lockerId.trim() : '';
    const studentId = typeof body.studentId === 'string' ? body.studentId.trim() : '';
    const sessionId =
      typeof body.sessionId === 'string' && body.sessionId.trim() ? body.sessionId.trim() : null;
    const termId =
      typeof body.termId === 'string' && body.termId.trim() ? body.termId.trim() : null;
    const keyTag =
      typeof body.keyTag === 'string' && body.keyTag.trim() ? body.keyTag.trim().slice(0, 60) : null;
    const assignmentReason =
      typeof body.assignmentReason === 'string' && body.assignmentReason.trim()
        ? body.assignmentReason.trim().slice(0, 300)
        : null;
    const notes =
      typeof body.notes === 'string' && body.notes.trim() ? body.notes.trim().slice(0, 500) : null;
    const expectedEndDate = body.expectedEndDate ? new Date(body.expectedEndDate) : null;

    if (!lockerId || !studentId) {
      return NextResponse.json(
        { error: 'Locker and student are required.' },
        { status: 400 }
      );
    }
    if (expectedEndDate && Number.isNaN(expectedEndDate.getTime())) {
      return NextResponse.json({ error: 'Please enter a valid expected end date.' }, { status: 400 });
    }

    const [school, student] = await Promise.all([
      prisma.school.findUnique({
        where: { id: session.schoolId },
        select: { inventorySettingsJson: true },
      }),
      prisma.student.findFirst({
        where: { id: studentId, schoolId: session.schoolId },
        include: {
          classArm: { select: { label: true } },
          hostelAssignment: { include: { house: { select: { name: true } } } },
        },
      }),
    ]);

    if (!student || student.status !== 'ACTIVE') {
      return NextResponse.json(
        { error: 'Active student not found in this school.' },
        { status: 404 }
      );
    }

    const settings = parseInventorySettings(school?.inventorySettingsJson);

    const assignment = await prisma.$transaction(
      async (tx) => {
        const locker = await tx.studentLocker.findFirst({
          where: { id: lockerId, schoolId: session.schoolId },
        });
        if (!locker) {
          throw new LockerConflictError('Locker not found.', 404);
        }
        if (
          locker.status === 'MAINTENANCE' ||
          locker.status === 'DAMAGED' ||
          locker.status === 'DECOMMISSIONED'
        ) {
          throw new LockerConflictError(
            `Locker ${locker.lockerNumber} is currently ${locker.status} and cannot be assigned.`,
            409
          );
        }

        if (!settings.allowMultipleLockersPerStudent) {
          const studentActiveCount = await tx.lockerAssignment.count({
            where: {
              schoolId: session.schoolId,
              studentId: student.id,
              status: 'ACTIVE',
            },
          });
          if (studentActiveCount > 0) {
            throw new LockerConflictError(
              `${student.firstName} ${student.lastName} already has an active locker assignment. Transfer or end their current locker first.`,
              409
            );
          }
        }

        if (!settings.allowSharedLockers) {
          // Atomic compare-and-set to prevent race conditions under concurrent requests
          const claimed = await tx.studentLocker.updateMany({
            where: {
              id: locker.id,
              schoolId: session.schoolId,
              status: 'AVAILABLE',
            },
            data: { status: 'ASSIGNED' },
          });
          if (claimed.count === 0) {
            throw new LockerConflictError(
              `Locker ${locker.lockerNumber} is already assigned to another student.`,
              409
            );
          }
        } else {
          await tx.studentLocker.update({
            where: { id: locker.id },
            data: { status: 'ASSIGNED' },
          });
        }

        return tx.lockerAssignment.create({
          data: {
            schoolId: session.schoolId,
            lockerId: locker.id,
            studentId: student.id,
            classArmLabel: student.classArm.label,
            hostelHouseLabel: student.hostelAssignment?.house.name ?? null,
            sessionId,
            termId,
            keyTag,
            expectedEndDate,
            status: 'ACTIVE',
            assignmentReason,
            notes,
            assignedById: session.userId,
            assignedByName: session.name,
          },
          include: {
            locker: true,
            student: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                regNumber: true,
                classArm: { select: { label: true } },
              },
            },
          },
        });
      },
      { maxWait: 10000, timeout: 20000 }
    );

    await recordAuditLog({
      schoolId: session.schoolId,
      actorId: session.userId,
      actorName: session.name,
      actorRole: session.role,
      action: 'LOCKER_ASSIGNED',
      targetType: 'LockerAssignment',
      targetId: assignment.id,
      summary: `Assigned locker ${assignment.locker.lockerNumber} to ${student.firstName} ${student.lastName} (${student.regNumber})`,
      ipAddress: getRequestIp(request),
    });

    return NextResponse.json({ assignment }, { status: 201 });
  } catch (err) {
    if (err instanceof LockerConflictError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error('[POST /api/inventory/locker-assignments]', err);
    return NextResponse.json({ error: 'Failed to assign locker.' }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest) {
  const { session, error } = await requireApiAuth(['ADMIN'], {
    moduleKey: 'INVENTORY',
  });
  if (error) return error;

  const perms = getInventoryPermissionFlags(session);

  try {
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
    }

    const action = typeof body.action === 'string' ? body.action.trim().toUpperCase() : 'END';
    const assignmentId = typeof body.assignmentId === 'string' ? body.assignmentId.trim() : '';
    if (!assignmentId) {
      return NextResponse.json({ error: 'Locker assignment is required.' }, { status: 400 });
    }

    if (action === 'TRANSFER' && !perms.canTransferLockers) {
      return NextResponse.json(
        { error: 'You do not have permission to transfer lockers.' },
        { status: 403 }
      );
    }
    if (action !== 'TRANSFER' && !perms.canAssignLockers) {
      return NextResponse.json(
        { error: 'You do not have permission to assign lockers.' },
        { status: 403 }
      );
    }

    const school = await prisma.school.findUnique({
      where: { id: session.schoolId },
      select: { inventorySettingsJson: true },
    });
    const settings = parseInventorySettings(school?.inventorySettingsJson);

    if (action === 'TRANSFER') {
      const targetLockerId =
        typeof body.targetLockerId === 'string' ? body.targetLockerId.trim() : '';
      const transferReason =
        typeof body.transferReason === 'string' && body.transferReason.trim()
          ? body.transferReason.trim().slice(0, 300)
          : 'Transferred to another locker';
      const keyTag =
        typeof body.keyTag === 'string' && body.keyTag.trim()
          ? body.keyTag.trim().slice(0, 60)
          : null;

      if (!targetLockerId) {
        return NextResponse.json({ error: 'Please select a target locker.' }, { status: 400 });
      }

      const result = await prisma.$transaction(
        async (tx) => {
          const existing = await tx.lockerAssignment.findFirst({
            where: { id: assignmentId, schoolId: session.schoolId },
            include: {
              locker: true,
              student: {
                include: {
                  classArm: { select: { label: true } },
                  hostelAssignment: { include: { house: { select: { name: true } } } },
                },
              },
            },
          });
          if (!existing || existing.status !== 'ACTIVE') {
            throw new LockerConflictError('Active locker assignment not found.', 404);
          }
          if (existing.lockerId === targetLockerId) {
            throw new LockerConflictError(
              'Student is already assigned to that locker.',
              400
            );
          }

          const targetLocker = await tx.studentLocker.findFirst({
            where: { id: targetLockerId, schoolId: session.schoolId },
          });
          if (!targetLocker) {
            throw new LockerConflictError('Target locker not found.', 404);
          }
          if (
            targetLocker.status === 'MAINTENANCE' ||
            targetLocker.status === 'DAMAGED' ||
            targetLocker.status === 'DECOMMISSIONED'
          ) {
            throw new LockerConflictError(
              `Target locker ${targetLocker.lockerNumber} is ${targetLocker.status}.`,
              409
            );
          }

          // Atomically claim target locker before releasing old one
          if (!settings.allowSharedLockers) {
            const claimed = await tx.studentLocker.updateMany({
              where: {
                id: targetLocker.id,
                schoolId: session.schoolId,
                status: 'AVAILABLE',
              },
              data: { status: 'ASSIGNED' },
            });
            if (claimed.count === 0) {
              throw new LockerConflictError(
                `Target locker ${targetLocker.lockerNumber} is no longer available.`,
                409
              );
            }
          } else {
            await tx.studentLocker.update({
              where: { id: targetLocker.id },
              data: { status: 'ASSIGNED' },
            });
          }

          const now = new Date();
          // Preserve historical row as TRANSFERRED (never deleted)
          await tx.lockerAssignment.update({
            where: { id: existing.id },
            data: {
              status: 'TRANSFERRED',
              actualEndDate: now,
              endedById: session.userId,
              endedByName: session.name,
              endReason: transferReason,
              transferredToLockerId: targetLocker.id,
            },
          });

          // Release old locker only if no other active assignments remain on it
          const remainingOld = await tx.lockerAssignment.count({
            where: { lockerId: existing.lockerId, status: 'ACTIVE' },
          });
          if (remainingOld === 0 && existing.locker.status === 'ASSIGNED') {
            await tx.studentLocker.update({
              where: { id: existing.lockerId },
              data: { status: 'AVAILABLE' },
            });
          }

          const newAssignment = await tx.lockerAssignment.create({
            data: {
              schoolId: session.schoolId,
              lockerId: targetLocker.id,
              studentId: existing.studentId,
              classArmLabel: existing.student.classArm.label,
              hostelHouseLabel: existing.student.hostelAssignment?.house.name ?? null,
              sessionId: existing.sessionId,
              termId: existing.termId,
              keyTag: keyTag ?? existing.keyTag,
              expectedEndDate: existing.expectedEndDate,
              status: 'ACTIVE',
              assignmentReason: transferReason,
              notes: existing.notes,
              assignedById: session.userId,
              assignedByName: session.name,
            },
            include: {
              locker: true,
              student: {
                select: {
                  id: true,
                  firstName: true,
                  lastName: true,
                  regNumber: true,
                  classArm: { select: { label: true } },
                },
              },
            },
          });

          return {
            newAssignment,
            fromNumber: existing.locker.lockerNumber,
            toNumber: targetLocker.lockerNumber,
          };
        },
        { maxWait: 10000, timeout: 20000 }
      );

      await recordAuditLog({
        schoolId: session.schoolId,
        actorId: session.userId,
        actorName: session.name,
        actorRole: session.role,
        action: 'LOCKER_TRANSFERRED',
        targetType: 'LockerAssignment',
        targetId: result.newAssignment.id,
        summary: `Transferred ${result.newAssignment.student.firstName} ${result.newAssignment.student.lastName} from locker ${result.fromNumber} to ${result.toNumber}`,
        ipAddress: getRequestIp(request),
      });

      return NextResponse.json({ assignment: result.newAssignment });
    }

    // END assignment cleanly while preserving history
    const endReason =
      typeof body.endReason === 'string' && body.endReason.trim()
        ? body.endReason.trim().slice(0, 300)
        : 'Assignment ended';
    const returnCondition =
      typeof body.returnCondition === 'string' &&
      CONDITION_SET.has(body.returnCondition.trim().toUpperCase())
        ? body.returnCondition.trim().toUpperCase()
        : null;

    const ended = await prisma.$transaction(
      async (tx) => {
        const existing = await tx.lockerAssignment.findFirst({
          where: { id: assignmentId, schoolId: session.schoolId },
          include: {
            locker: true,
            student: { select: { firstName: true, lastName: true, regNumber: true } },
          },
        });
        if (!existing || existing.status !== 'ACTIVE') {
          throw new LockerConflictError('Active locker assignment not found.', 404);
        }

        const updated = await tx.lockerAssignment.update({
          where: { id: existing.id },
          data: {
            status: 'ENDED',
            actualEndDate: new Date(),
            endedById: session.userId,
            endedByName: session.name,
            endReason,
          },
        });

        const remainingActive = await tx.lockerAssignment.count({
          where: { lockerId: existing.lockerId, status: 'ACTIVE' },
        });
        if (remainingActive === 0) {
          const nextLockerStatus =
            returnCondition === 'DAMAGED'
              ? 'DAMAGED'
              : returnCondition === 'NEEDS_REPAIR'
                ? 'MAINTENANCE'
                : existing.locker.status === 'ASSIGNED'
                  ? 'AVAILABLE'
                  : existing.locker.status;

          await tx.studentLocker.update({
            where: { id: existing.lockerId },
            data: {
              status: nextLockerStatus,
              ...(returnCondition ? { physicalCondition: returnCondition } : {}),
            },
          });
        }

        return { updated, lockerNumber: existing.locker.lockerNumber, student: existing.student };
      },
      { maxWait: 10000, timeout: 20000 }
    );

    await recordAuditLog({
      schoolId: session.schoolId,
      actorId: session.userId,
      actorName: session.name,
      actorRole: session.role,
      action: 'LOCKER_ASSIGNMENT_ENDED',
      targetType: 'LockerAssignment',
      targetId: ended.updated.id,
      summary: `Ended locker ${ended.lockerNumber} assignment for ${ended.student.firstName} ${ended.student.lastName}: ${endReason}`,
      ipAddress: getRequestIp(request),
    });

    return NextResponse.json({ assignment: ended.updated });
  } catch (err) {
    if (err instanceof LockerConflictError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error('[PATCH /api/inventory/locker-assignments]', err);
    return NextResponse.json(
      { error: 'Failed to update locker assignment.' },
      { status: 500 }
    );
  }
}
