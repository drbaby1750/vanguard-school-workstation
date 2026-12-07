import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiAuth } from '@/lib/session';
import { getRequestIp, recordAuditLog } from '@/lib/audit';
import { deactivateHolderIdCards } from '@/lib/id-cards';
import { deleteMedicalMediaObject } from '@/lib/media-storage';
import { logServerError } from '@/lib/logger';

const ALLOWED_STUDENT_STATUSES = new Set([
  'ACTIVE',
  'SUSPENDED',
  'WITHDRAWN',
  'GRADUATED',
]);

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { session, error } = await requireApiAuth(['ADMIN'], {
    permission: 'MANAGE_STUDENTS',
    moduleKey: 'ADMISSIONS',
  });
  if (error) return error;

  const { id } = await context.params;

  const student = await prisma.student.findUnique({
    where: { id },
    include: {
      classArm: { select: { id: true, label: true } },
      hostelAssignment: {
        include: { house: { select: { id: true, name: true } } },
      },
      guardians: {
        include: {
          guardian: { select: { id: true, name: true, email: true, phone: true } },
        },
      },
      attendance: {
        include: {
          classArmSubject: {
            include: {
              subject: { select: { name: true, code: true } },
              classArm: { select: { label: true } },
            },
          },
        },
        orderBy: { date: 'desc' },
        take: 30,
      },
      results: {
        include: {
          term: { select: { id: true, label: true } },
          classArmSubject: {
            include: {
              subject: { select: { id: true, name: true, code: true } },
              classArm: { select: { id: true, label: true } },
            },
          },
        },
        orderBy: { publishedAt: 'desc' },
      },
      invoices: {
        include: {
          term: { select: { id: true, label: true } },
          payments: { orderBy: { recordedAt: 'desc' } },
        },
        orderBy: { createdAt: 'desc' },
      },
      exeats: {
        include: {
          approvingStaff: { select: { id: true, name: true } },
        },
        orderBy: { departedAt: 'desc' },
      },
      behaviorLogs: {
        include: {
          recordedBy: { select: { id: true, name: true, role: true } },
        },
        orderBy: { createdAt: 'desc' },
      },
    },
  });

  if (!student || student.schoolId !== session.schoolId) {
    return NextResponse.json({ error: 'Student not found' }, { status: 404 });
  }

  return NextResponse.json({ student });
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { session, error } = await requireApiAuth(['ADMIN'], {
    permission: 'MANAGE_STUDENTS',
    moduleKey: 'ADMISSIONS',
  });
  if (error) return error;

  const { id } = await context.params;

  try {
    const existing = await prisma.student.findUnique({
      where: { id },
      select: {
        id: true,
        schoolId: true,
        firstName: true,
        lastName: true,
        regNumber: true,
        status: true,
        classArmId: true,
        isBoarder: true,
      },
    });

    if (!existing || existing.schoolId !== session.schoolId) {
      return NextResponse.json({ error: 'Student not found' }, { status: 404 });
    }

    const body = await request.json();
    const firstName =
      typeof body?.firstName === 'string' && body.firstName.trim()
        ? body.firstName.trim()
        : undefined;
    const lastName =
      typeof body?.lastName === 'string' && body.lastName.trim()
        ? body.lastName.trim()
        : undefined;
    const regNumber =
      typeof body?.regNumber === 'string' && body.regNumber.trim()
        ? body.regNumber.trim().toUpperCase()
        : undefined;
    let dateOfBirth: Date | null | undefined;
    if (body?.dateOfBirth !== undefined) {
      if (body.dateOfBirth === null || body.dateOfBirth === '') {
        dateOfBirth = null;
      } else {
        const parsedDob = new Date(body.dateOfBirth);
        if (Number.isNaN(parsedDob.getTime())) {
          return NextResponse.json({ error: 'Enter a valid date of birth.' }, { status: 400 });
        }
        dateOfBirth = parsedDob;
      }
    }
    const status =
      typeof body?.status === 'string' &&
      ALLOWED_STUDENT_STATUSES.has(body.status.trim().toUpperCase())
        ? body.status.trim().toUpperCase()
        : undefined;
    const classArmId = typeof body?.classArmId === 'string' ? body.classArmId : undefined;
    const isBoarder = typeof body?.isBoarder === 'boolean' ? body.isBoarder : undefined;
    const medicalNotes =
      body?.medicalNotes !== undefined
        ? typeof body.medicalNotes === 'string' && body.medicalNotes.trim()
          ? body.medicalNotes.trim()
          : null
        : undefined;

    if (regNumber && regNumber !== existing.regNumber) {
      const dup = await prisma.student.findUnique({
        where: { regNumber },
        select: { id: true },
      });
      if (dup && dup.id !== id) {
        return NextResponse.json(
          { error: 'Another student already uses this registration number.' },
          { status: 409 }
        );
      }
    }

    if (classArmId) {
      const arm = await prisma.classArm.findUnique({
        where: { id: classArmId },
        select: { schoolId: true },
      });
      if (!arm || arm.schoolId !== session.schoolId) {
        return NextResponse.json({ error: 'Invalid class arm' }, { status: 400 });
      }
    }

    // Non-destructive class transfer, status update & bio update (PRD FR5)
    const updated = await prisma.student.update({
      where: { id },
      data: {
        ...(firstName ? { firstName } : {}),
        ...(lastName ? { lastName } : {}),
        ...(regNumber ? { regNumber } : {}),
        ...(dateOfBirth !== undefined ? { dateOfBirth } : {}),
        ...(status ? { status } : {}),
        ...(classArmId ? { classArmId } : {}),
        ...(isBoarder !== undefined ? { isBoarder } : {}),
        ...(medicalNotes !== undefined ? { medicalNotes } : {}),
      },
      include: {
        classArm: { select: { id: true, label: true } },
        hostelAssignment: {
          include: { house: { select: { id: true, name: true } } },
        },
      },
    });

    // If switched from boarder to day student, remove active hostel bed allocation
    if (isBoarder === false) {
      await prisma.hostelAssignment.deleteMany({ where: { studentId: id } });
    }

    // Deactivate student ID cards & revoke open invites when leaving school
    let deactivatedCardCount = 0;
    if (status && status !== 'ACTIVE' && status !== existing.status) {
      const mode = status === 'WITHDRAWN' || status === 'GRADUATED' ? 'REVOKE' : 'SUSPEND';
      deactivatedCardCount = await deactivateHolderIdCards(prisma, {
        schoolId: session.schoolId,
        holderType: 'STUDENT',
        holderId: updated.id,
        mode,
        reason: `Automatic deactivation: student status changed to ${status}`,
        actorId: session.userId,
        actorName: session.name,
      });
      if (mode === 'REVOKE') {
        await prisma.parentInvite.updateMany({
          where: {
            studentId: updated.id,
            redeemedAt: null,
            revokedAt: null,
          },
          data: { revokedAt: new Date() },
        });
      }
    }

    await recordAuditLog({
      schoolId: session.schoolId,
      actorId: session.userId,
      actorName: session.name,
      actorRole: session.role,
      action: status && status !== existing.status ? 'STUDENT_STATUS_UPDATE' : 'STUDENT_UPDATE',
      targetType: 'Student',
      targetId: updated.id,
      summary: `Updated student dossier for ${updated.firstName} ${updated.lastName} (${updated.regNumber}) [${updated.status}]`,
      metadata: {
        classArmId: updated.classArmId,
        status: updated.status,
        isBoarder: updated.isBoarder,
        deactivatedCardCount,
      },
      ipAddress: getRequestIp(request),
    });

    return NextResponse.json({ student: updated });
  } catch (err) {
    logServerError('PATCH /api/admin/students/[id]', err);
    return NextResponse.json({ error: 'Failed to update student record' }, { status: 500 });
  }
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { session, error } = await requireApiAuth(['ADMIN'], {
    permission: 'MANAGE_STUDENTS',
    moduleKey: 'ADMISSIONS',
  });
  if (error) return error;

  const { id } = await context.params;

  try {
    const body = await request.json().catch(() => null);
    const { searchParams } = new URL(request.url);
    const mode =
      (typeof body?.mode === 'string' ? body.mode : searchParams.get('mode') || 'ARCHIVE_PURGE')
        .trim()
        .toUpperCase();

    const student = await prisma.student.findUnique({
      where: { id },
      select: {
        id: true,
        schoolId: true,
        firstName: true,
        lastName: true,
        regNumber: true,
        medicalReports: {
          select: {
            id: true,
            attachments: { select: { id: true, storageKey: true } },
          },
        },
        _count: {
          select: {
            invoices: true,
            results: true,
            attendance: true,
            exeats: true,
          },
        },
      },
    });

    if (!student || student.schoolId !== session.schoolId) {
      return NextResponse.json({ error: 'Student not found' }, { status: 404 });
    }

    // Remove external S3 clinic objects first so no orphaned medical media remain
    const allAttachments = student.medicalReports.flatMap((r) => r.attachments);
    for (const att of allAttachments) {
      await deleteMedicalMediaObject(att.storageKey);
    }

    if (mode === 'HARD_DELETE') {
      const historyCount =
        student._count.invoices +
        student._count.results +
        student._count.attendance +
        student._count.exeats;
      if (historyCount > 0) {
        return NextResponse.json(
          {
            error:
              'Cannot hard-delete a student with academic, attendance, exeat, or fee history. Use ARCHIVE_PURGE to withdraw cleanly and purge medical notes/media instead.',
          },
          { status: 409 }
        );
      }

      await prisma.$transaction(async (tx) => {
        await tx.medicalReport.deleteMany({ where: { studentId: student.id } });
        await tx.conductReport.deleteMany({ where: { studentId: student.id } });
        await tx.behaviorLog.deleteMany({ where: { studentId: student.id } });
        await tx.studentGuardian.deleteMany({ where: { studentId: student.id } });
        await tx.parentInvite.deleteMany({ where: { studentId: student.id } });
        await tx.hostelAssignment.deleteMany({ where: { studentId: student.id } });
        await tx.student.delete({ where: { id: student.id } });
      });

      await recordAuditLog({
        schoolId: session.schoolId,
        actorId: session.userId,
        actorName: session.name,
        actorRole: session.role,
        action: 'STUDENT_DELETE',
        targetType: 'Student',
        targetId: student.id,
        summary: `Deleted un-transacted student ${student.firstName} ${student.lastName} (${student.regNumber}) and purged ${allAttachments.length} medical attachment(s)`,
        ipAddress: getRequestIp(request),
      });

      return NextResponse.json({ deleted: true, purgedMediaCount: allAttachments.length });
    }

    // Default NDPR-safe Archive & Clinic Media Purge (preserves statutory financial & result history)
    await prisma.$transaction(async (tx) => {
      if (allAttachments.length > 0) {
        await tx.medicalReportAttachment.deleteMany({
          where: { id: { in: allAttachments.map((a) => a.id) } },
        });
      }
      await tx.medicalReport.deleteMany({ where: { studentId: student.id } });
      await tx.hostelAssignment.deleteMany({ where: { studentId: student.id } });
      await tx.parentInvite.updateMany({
        where: { studentId: student.id, redeemedAt: null, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      await tx.student.update({
        where: { id: student.id },
        data: {
          status: 'WITHDRAWN',
          isBoarder: false,
          medicalNotes: null,
        },
      });
      await deactivateHolderIdCards(tx, {
        schoolId: session.schoolId,
        holderType: 'STUDENT',
        holderId: student.id,
        mode: 'REVOKE',
        reason: 'NDPR archive and clinic media purge',
        actorId: session.userId,
        actorName: session.name,
      });
    });

    await recordAuditLog({
      schoolId: session.schoolId,
      actorId: session.userId,
      actorName: session.name,
      actorRole: session.role,
      action: 'STUDENT_ARCHIVE_PURGE',
      targetType: 'Student',
      targetId: student.id,
      summary: `Archived ${student.firstName} ${student.lastName} (${student.regNumber}) and purged ${allAttachments.length} clinic file(s) & medical notes`,
      metadata: { purgedMediaCount: allAttachments.length },
      ipAddress: getRequestIp(request),
    });

    return NextResponse.json({
      archived: true,
      purgedMediaCount: allAttachments.length,
    });
  } catch (err) {
    logServerError('DELETE /api/admin/students/[id]', err);
    return NextResponse.json(
      { error: 'Failed to archive student and purge clinic media' },
      { status: 500 }
    );
  }
}
