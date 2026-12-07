import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiAuth } from '@/lib/session';
import { generateParentInviteCode } from '@/lib/password-utils';
import { getRequestIp, recordAuditLog } from '@/lib/audit';

export async function GET(request: NextRequest) {
  const { session, error } = await requireApiAuth(['ADMIN'], {
    permission: 'MANAGE_PARENTS',
    moduleKey: 'ADMISSIONS',
  });
  if (error) return error;

  const { searchParams } = new URL(request.url);
  const studentId = searchParams.get('studentId') || undefined;

  const invites = await prisma.parentInvite.findMany({
    where: {
      schoolId: session.schoolId,
      ...(studentId ? { studentId } : {}),
    },
    select: {
      id: true,
      studentId: true,
      codeHint: true,
      expiresAt: true,
      redeemedAt: true,
      revokedAt: true,
      createdAt: true,
      student: {
        select: {
          id: true,
          firstName: true,
          lastName: true,
          regNumber: true,
          classArm: { select: { label: true } },
        },
      },
      createdBy: { select: { name: true } },
      redeemedByGuardian: { select: { id: true, name: true, email: true } },
    },
    orderBy: { createdAt: 'desc' },
    take: 100,
  });

  return NextResponse.json({ invites });
}

export async function POST(request: NextRequest) {
  const { session, error } = await requireApiAuth(['ADMIN'], {
    permission: 'MANAGE_PARENTS',
    moduleKey: 'ADMISSIONS',
  });
  if (error) return error;

  try {
    const body = await request.json().catch(() => null);
    const studentId =
      typeof body?.studentId === 'string' ? body.studentId.trim() : '';
    const rawDays = Number(body?.expiresInDays ?? 14);
    const expiresInDays = Number.isFinite(rawDays)
      ? Math.min(Math.max(Math.round(rawDays), 1), 60)
      : 14;

    if (!studentId) {
      return NextResponse.json(
        { error: 'studentId is required.' },
        { status: 400 }
      );
    }

    const student = await prisma.student.findUnique({
      where: { id: studentId },
      select: {
        id: true,
        schoolId: true,
        firstName: true,
        lastName: true,
        regNumber: true,
      },
    });

    if (!student || student.schoolId !== session.schoolId) {
      return NextResponse.json(
        { error: 'Student not found in your school.' },
        { status: 404 }
      );
    }

    const { code, codeHash, codeHint } = generateParentInviteCode();
    const expiresAt = new Date(
      Date.now() + expiresInDays * 24 * 60 * 60 * 1000
    );

    const invite = await prisma.parentInvite.create({
      data: {
        schoolId: session.schoolId,
        studentId: student.id,
        codeHash,
        codeHint,
        createdById: session.userId,
        expiresAt,
      },
      select: {
        id: true,
        studentId: true,
        codeHint: true,
        expiresAt: true,
        redeemedAt: true,
        revokedAt: true,
        createdAt: true,
        student: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            regNumber: true,
          },
        },
      },
    });

    await recordAuditLog({
      schoolId: session.schoolId,
      actorId: session.userId,
      actorName: session.name,
      actorRole: session.role,
      action: 'PARENT_INVITE_CREATE',
      targetType: 'ParentInvite',
      targetId: invite.id,
      summary: `Issued parent invite code (${invite.codeHint}) for ${student.firstName} ${student.lastName} (${student.regNumber})`,
      metadata: { studentId: student.id, expiresInDays },
      ipAddress: getRequestIp(request),
    });

    return NextResponse.json(
      {
        invite,
        inviteCode: code,
      },
      { status: 201 }
    );
  } catch (err) {
    console.error('Create parent invite error:', err);
    return NextResponse.json(
      { error: 'Failed to generate parent invite code.' },
      { status: 500 }
    );
  }
}

export async function DELETE(request: NextRequest) {
  const { session, error } = await requireApiAuth(['ADMIN'], {
    permission: 'MANAGE_PARENTS',
    moduleKey: 'ADMISSIONS',
  });
  if (error) return error;

  try {
    const { searchParams } = new URL(request.url);
    const body = await request.json().catch(() => null);
    const inviteId =
      (typeof body?.inviteId === 'string' && body.inviteId.trim()) ||
      searchParams.get('inviteId') ||
      '';

    if (!inviteId) {
      return NextResponse.json(
        { error: 'inviteId is required.' },
        { status: 400 }
      );
    }

    const invite = await prisma.parentInvite.findUnique({
      where: { id: inviteId },
      select: { id: true, schoolId: true, redeemedAt: true, revokedAt: true },
    });

    if (!invite || invite.schoolId !== session.schoolId) {
      return NextResponse.json({ error: 'Invite not found.' }, { status: 404 });
    }

    if (invite.redeemedAt) {
      return NextResponse.json(
        { error: 'Cannot revoke an invite that has already been redeemed.' },
        { status: 400 }
      );
    }

    const updated = await prisma.parentInvite.update({
      where: { id: invite.id },
      data: { revokedAt: invite.revokedAt ?? new Date() },
      select: { id: true, revokedAt: true },
    });

    await recordAuditLog({
      schoolId: session.schoolId,
      actorId: session.userId,
      actorName: session.name,
      actorRole: session.role,
      action: 'PARENT_INVITE_REVOKE',
      targetType: 'ParentInvite',
      targetId: updated.id,
      summary: `Revoked parent invite ${updated.id}`,
      ipAddress: getRequestIp(request),
    });

    return NextResponse.json({ invite: updated });
  } catch (err) {
    console.error('Revoke parent invite error:', err);
    return NextResponse.json(
      { error: 'Failed to revoke invite code.' },
      { status: 500 }
    );
  }
}
