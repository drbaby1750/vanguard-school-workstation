import { Prisma } from '@prisma/client';
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiAuth } from '@/lib/session';
import { getRequestIp, recordAuditLog } from '@/lib/audit';
import {
  LOCKER_CONDITIONS,
  LOCKER_STATUSES,
  LOCKER_TYPES,
  normalizeLockerLocationKey,
} from '@/lib/inventory';

const TYPE_SET = new Set<string>(LOCKER_TYPES);
const CONDITION_SET = new Set<string>(LOCKER_CONDITIONS);
const STATUS_SET = new Set<string>(LOCKER_STATUSES);

export async function POST(request: NextRequest) {
  const { session, error } = await requireApiAuth(['ADMIN'], {
    permission: 'REGISTER_LOCKERS',
    moduleKey: 'INVENTORY',
  });
  if (error) return error;

  try {
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
    }

    const lockerNumber =
      typeof body.lockerNumber === 'string' ? body.lockerNumber.trim().slice(0, 60) : '';
    const lockerName =
      typeof body.lockerName === 'string' && body.lockerName.trim()
        ? body.lockerName.trim().slice(0, 120)
        : null;
    const building = typeof body.building === 'string' ? body.building.trim().slice(0, 120) : '';
    const block =
      typeof body.block === 'string' && body.block.trim() ? body.block.trim().slice(0, 60) : null;
    const floor =
      typeof body.floor === 'string' && body.floor.trim() ? body.floor.trim().slice(0, 60) : null;
    const roomOrLocation =
      typeof body.roomOrLocation === 'string' && body.roomOrLocation.trim()
        ? body.roomOrLocation.trim().slice(0, 120)
        : null;
    const hostelHouseId =
      typeof body.hostelHouseId === 'string' && body.hostelHouseId.trim()
        ? body.hostelHouseId.trim()
        : null;
    const lockerType =
      typeof body.lockerType === 'string' && TYPE_SET.has(body.lockerType.trim().toUpperCase())
        ? body.lockerType.trim().toUpperCase()
        : hostelHouseId
          ? 'BOARDING_LOCKER'
          : 'GENERAL';
    const physicalCondition =
      typeof body.physicalCondition === 'string' &&
      CONDITION_SET.has(body.physicalCondition.trim().toUpperCase())
        ? body.physicalCondition.trim().toUpperCase()
        : 'GOOD';
    const statusRaw =
      typeof body.status === 'string' && STATUS_SET.has(body.status.trim().toUpperCase())
        ? body.status.trim().toUpperCase()
        : 'AVAILABLE';
    const status = statusRaw === 'ASSIGNED' ? 'AVAILABLE' : statusRaw;
    const maintenanceNotes =
      typeof body.maintenanceNotes === 'string' && body.maintenanceNotes.trim()
        ? body.maintenanceNotes.trim().slice(0, 600)
        : null;
    const dateRegistered = body.dateRegistered ? new Date(body.dateRegistered) : new Date();

    if (!lockerNumber || !building) {
      return NextResponse.json(
        { error: 'Locker number and building are required.' },
        { status: 400 }
      );
    }
    if (Number.isNaN(dateRegistered.getTime())) {
      return NextResponse.json({ error: 'Please enter a valid registration date.' }, { status: 400 });
    }

    if (hostelHouseId) {
      const house = await prisma.hostelHouse.findFirst({
        where: { id: hostelHouseId, schoolId: session.schoolId },
        select: { id: true },
      });
      if (!house) {
        return NextResponse.json({ error: 'Boarding house not found.' }, { status: 404 });
      }
    }

    const locationKey = normalizeLockerLocationKey({
      building,
      block,
      floor,
      roomOrLocation,
      hostelHouseId,
    });

    // Check case-insensitive duplicate lockerNumber within same location or school building
    const duplicate = await prisma.studentLocker.findFirst({
      where: {
        schoolId: session.schoolId,
        locationKey,
        lockerNumber: { equals: lockerNumber, mode: 'insensitive' },
      },
      select: { id: true },
    });
    if (duplicate) {
      return NextResponse.json(
        {
          error: `Locker number "${lockerNumber}" is already registered in this school location.`,
        },
        { status: 409 }
      );
    }

    let created;
    try {
      created = await prisma.studentLocker.create({
        data: {
          schoolId: session.schoolId,
          lockerNumber,
          lockerName,
          building,
          block,
          floor,
          roomOrLocation,
          locationKey,
          hostelHouseId,
          lockerType,
          physicalCondition,
          status,
          maintenanceNotes,
          dateRegistered,
          createdById: session.userId,
        },
        include: { hostelHouse: { select: { id: true, name: true } } },
      });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        return NextResponse.json(
          { error: `Duplicate locker number "${lockerNumber}" in this location.` },
          { status: 409 }
        );
      }
      throw err;
    }

    await recordAuditLog({
      schoolId: session.schoolId,
      actorId: session.userId,
      actorName: session.name,
      actorRole: session.role,
      action: 'LOCKER_REGISTERED',
      targetType: 'StudentLocker',
      targetId: created.id,
      summary: `Registered locker ${created.lockerNumber} in ${created.building} (${created.status})`,
      ipAddress: getRequestIp(request),
    });

    return NextResponse.json({ locker: created }, { status: 201 });
  } catch (err) {
    console.error('[POST /api/inventory/lockers]', err);
    return NextResponse.json({ error: 'Failed to register locker.' }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest) {
  const { session, error } = await requireApiAuth(['ADMIN'], {
    permission: 'EDIT_LOCKERS',
    moduleKey: 'INVENTORY',
  });
  if (error) return error;

  try {
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
    }

    const id = typeof body.id === 'string' ? body.id.trim() : '';
    if (!id) {
      return NextResponse.json({ error: 'Locker id is required.' }, { status: 400 });
    }

    const existing = await prisma.studentLocker.findFirst({
      where: { id, schoolId: session.schoolId },
      include: { assignments: { where: { status: 'ACTIVE' }, select: { id: true } } },
    });
    if (!existing) {
      return NextResponse.json({ error: 'Locker not found.' }, { status: 404 });
    }

    const nextLockerNumber =
      typeof body.lockerNumber === 'string' && body.lockerNumber.trim()
        ? body.lockerNumber.trim().slice(0, 60)
        : existing.lockerNumber;
    const nextBuilding =
      typeof body.building === 'string' && body.building.trim()
        ? body.building.trim().slice(0, 120)
        : existing.building;
    const nextBlock =
      body.block !== undefined
        ? typeof body.block === 'string' && body.block.trim()
          ? body.block.trim().slice(0, 60)
          : null
        : existing.block;
    const nextFloor =
      body.floor !== undefined
        ? typeof body.floor === 'string' && body.floor.trim()
          ? body.floor.trim().slice(0, 60)
          : null
        : existing.floor;
    const nextRoom =
      body.roomOrLocation !== undefined
        ? typeof body.roomOrLocation === 'string' && body.roomOrLocation.trim()
          ? body.roomOrLocation.trim().slice(0, 120)
          : null
        : existing.roomOrLocation;
    const nextHouseId =
      body.hostelHouseId !== undefined
        ? typeof body.hostelHouseId === 'string' && body.hostelHouseId.trim()
          ? body.hostelHouseId.trim()
          : null
        : existing.hostelHouseId;

    if (nextHouseId) {
      const house = await prisma.hostelHouse.findFirst({
        where: { id: nextHouseId, schoolId: session.schoolId },
        select: { id: true },
      });
      if (!house) {
        return NextResponse.json({ error: 'Boarding house not found.' }, { status: 404 });
      }
    }

    const nextStatus =
      typeof body.status === 'string' && STATUS_SET.has(body.status.trim().toUpperCase())
        ? body.status.trim().toUpperCase()
        : existing.status;

    if (
      existing.assignments.length > 0 &&
      (nextStatus === 'AVAILABLE' || nextStatus === 'DECOMMISSIONED')
    ) {
      return NextResponse.json(
        {
          error:
            'This locker currently has an active student assignment. Transfer or end the assignment before changing status to AVAILABLE or DECOMMISSIONED.',
        },
        { status: 400 }
      );
    }

    const nextLocationKey = normalizeLockerLocationKey({
      building: nextBuilding,
      block: nextBlock,
      floor: nextFloor,
      roomOrLocation: nextRoom,
      hostelHouseId: nextHouseId,
    });

    const dup = await prisma.studentLocker.findFirst({
      where: {
        schoolId: session.schoolId,
        id: { not: existing.id },
        locationKey: nextLocationKey,
        lockerNumber: { equals: nextLockerNumber, mode: 'insensitive' },
      },
      select: { id: true },
    });
    if (dup) {
      return NextResponse.json(
        { error: `Another locker with number "${nextLockerNumber}" already exists in that location.` },
        { status: 409 }
      );
    }

    const updated = await prisma.studentLocker.update({
      where: { id: existing.id },
      data: {
        lockerNumber: nextLockerNumber,
        lockerName:
          body.lockerName !== undefined
            ? typeof body.lockerName === 'string' && body.lockerName.trim()
              ? body.lockerName.trim().slice(0, 120)
              : null
            : existing.lockerName,
        building: nextBuilding,
        block: nextBlock,
        floor: nextFloor,
        roomOrLocation: nextRoom,
        locationKey: nextLocationKey,
        hostelHouseId: nextHouseId,
        lockerType:
          typeof body.lockerType === 'string' && TYPE_SET.has(body.lockerType.trim().toUpperCase())
            ? body.lockerType.trim().toUpperCase()
            : existing.lockerType,
        physicalCondition:
          typeof body.physicalCondition === 'string' &&
          CONDITION_SET.has(body.physicalCondition.trim().toUpperCase())
            ? body.physicalCondition.trim().toUpperCase()
            : existing.physicalCondition,
        status: nextStatus,
        maintenanceNotes:
          body.maintenanceNotes !== undefined
            ? typeof body.maintenanceNotes === 'string' && body.maintenanceNotes.trim()
              ? body.maintenanceNotes.trim().slice(0, 600)
              : null
            : existing.maintenanceNotes,
      },
      include: { hostelHouse: { select: { id: true, name: true } } },
    });

    await recordAuditLog({
      schoolId: session.schoolId,
      actorId: session.userId,
      actorName: session.name,
      actorRole: session.role,
      action: 'LOCKER_UPDATED',
      targetType: 'StudentLocker',
      targetId: updated.id,
      summary: `Updated locker ${updated.lockerNumber} (${existing.status} -> ${updated.status})`,
      ipAddress: getRequestIp(request),
    });

    return NextResponse.json({ locker: updated });
  } catch (err) {
    console.error('[PATCH /api/inventory/lockers]', err);
    return NextResponse.json({ error: 'Failed to update locker.' }, { status: 500 });
  }
}
