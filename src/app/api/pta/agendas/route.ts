import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiAuth } from '@/lib/session';
import { getRequestIp, recordAuditLog } from '@/lib/audit';
import { getPtaPermissionFlags } from '@/lib/pta';

const AGENDA_STATUS_SET = new Set(['PENDING', 'DISCUSSED', 'COMPLETED', 'DEFERRED']);

export async function POST(request: NextRequest) {
  const { session, error } = await requireApiAuth(['ADMIN'], {
    moduleKey: 'PTA',
  });
  if (error) return error;

  const perms = getPtaPermissionFlags(session);
  if (!perms.canCreateMinutes && !perms.canEditMeetings) {
    return NextResponse.json(
      { error: 'You do not have permission to manage PTA agendas.' },
      { status: 403 }
    );
  }

  try {
    const body = await request.json().catch(() => null);
    const meetingId = typeof body?.meetingId === 'string' ? body.meetingId.trim() : '';
    if (!meetingId) {
      return NextResponse.json({ error: 'Please select a PTA meeting.' }, { status: 400 });
    }

    const meeting = await prisma.ptaMeeting.findFirst({
      where: { id: meetingId, schoolId: session.schoolId },
      include: { agendaItems: { orderBy: { sortOrder: 'asc' } } },
    });
    if (!meeting) {
      return NextResponse.json({ error: 'PTA meeting not found.' }, { status: 404 });
    }

    if (body?.action === 'PUBLISH_AGENDA') {
      const nextVer = Math.max(meeting.publishedVersion + 1, 1);
      await prisma.$transaction(
        async (tx) => {
          await tx.ptaAgendaItem.updateMany({
            where: { meetingId: meeting.id },
            data: { publishedVersion: nextVer },
          });
          await tx.ptaMeeting.update({
            where: { id: meeting.id },
            data: { publishedVersion: nextVer },
          });
          await tx.ptaMeetingRevision.create({
            data: {
              schoolId: session.schoolId,
              meetingId: meeting.id,
              versionNumber: nextVer,
              changeType: 'AGENDA_PUBLISHED',
              changeSummary: `Published meeting agenda v${nextVer} (${meeting.agendaItems.length} item(s))`,
              newSnapshotJson: JSON.stringify(
                meeting.agendaItems.map((i) => ({
                  sortOrder: i.sortOrder,
                  title: i.title,
                  presenterName: i.presenterName,
                  durationMinutes: i.durationMinutes,
                  status: i.status,
                }))
              ),
              changedById: session.userId,
              changedByName: session.name,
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
        action: 'PTA_AGENDA_PUBLISHED',
        targetType: 'PtaMeeting',
        targetId: meeting.id,
        summary: `Published agenda v${nextVer} for ${meeting.meetingCode}`,
        ipAddress: getRequestIp(request),
      });

      return NextResponse.json({ ok: true, publishedVersion: nextVer });
    }

    const title = typeof body?.title === 'string' ? body.title.trim().slice(0, 180) : '';
    if (!title) {
      return NextResponse.json({ error: 'Agenda item title is required.' }, { status: 400 });
    }

    const maxOrder = meeting.agendaItems.reduce((m, i) => Math.max(m, i.sortOrder), 0);
    const presenterStaffId =
      typeof body.presenterStaffId === 'string' && body.presenterStaffId.trim()
        ? body.presenterStaffId.trim()
        : null;
    let presenterName =
      typeof body.presenterName === 'string' && body.presenterName.trim()
        ? body.presenterName.trim().slice(0, 100)
        : null;

    if (presenterStaffId && !presenterName) {
      const st = await prisma.staff.findFirst({
        where: { id: presenterStaffId, schoolId: session.schoolId },
        select: { name: true },
      });
      presenterName = st?.name ?? null;
    }

    const created = await prisma.ptaAgendaItem.create({
      data: {
        schoolId: session.schoolId,
        meetingId: meeting.id,
        sortOrder: maxOrder + 1,
        title,
        description:
          typeof body.description === 'string' && body.description.trim()
            ? body.description.trim().slice(0, 1000)
            : null,
        presenterStaffId,
        presenterName,
        durationMinutes:
          Number.isFinite(Number(body.durationMinutes)) && Number(body.durationMinutes) > 0
            ? Math.round(Number(body.durationMinutes))
            : null,
      },
    });

    return NextResponse.json({ agendaItem: created }, { status: 201 });
  } catch (err) {
    console.error('[POST /api/pta/agendas]', err);
    return NextResponse.json({ error: 'Failed to manage PTA agenda.' }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest) {
  const { session, error } = await requireApiAuth(['ADMIN'], {
    moduleKey: 'PTA',
  });
  if (error) return error;

  const perms = getPtaPermissionFlags(session);
  if (!perms.canCreateMinutes && !perms.canEditMeetings) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  try {
    const body = await request.json().catch(() => null);
    const id = typeof body?.id === 'string' ? body.id.trim() : '';
    if (!id) {
      return NextResponse.json({ error: 'Agenda item id is required.' }, { status: 400 });
    }

    const existing = await prisma.ptaAgendaItem.findFirst({
      where: { id, schoolId: session.schoolId },
    });
    if (!existing) {
      return NextResponse.json({ error: 'Agenda item not found.' }, { status: 404 });
    }

    if (body.direction === 'UP' || body.direction === 'DOWN') {
      const siblings = await prisma.ptaAgendaItem.findMany({
        where: { meetingId: existing.meetingId },
        orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
      });
      const idx = siblings.findIndex((s) => s.id === existing.id);
      const swapIdx = body.direction === 'UP' ? idx - 1 : idx + 1;
      if (idx >= 0 && swapIdx >= 0 && swapIdx < siblings.length) {
        const other = siblings[swapIdx];
        await prisma.$transaction(
          [
            prisma.ptaAgendaItem.update({
              where: { id: existing.id },
              data: { sortOrder: other.sortOrder },
            }),
            prisma.ptaAgendaItem.update({
              where: { id: other.id },
              data: { sortOrder: existing.sortOrder },
            }),
          ]
        );
      }
      return NextResponse.json({ ok: true });
    }

    const updated = await prisma.ptaAgendaItem.update({
      where: { id: existing.id },
      data: {
        ...(typeof body.title === 'string' && body.title.trim()
          ? { title: body.title.trim().slice(0, 180) }
          : {}),
        ...(body.description !== undefined
          ? {
              description:
                typeof body.description === 'string' && body.description.trim()
                  ? body.description.trim().slice(0, 1000)
                  : null,
            }
          : {}),
        ...(typeof body.status === 'string' && AGENDA_STATUS_SET.has(body.status.trim().toUpperCase())
          ? { status: body.status.trim().toUpperCase() }
          : {}),
        ...(body.presenterName !== undefined
          ? {
              presenterName:
                typeof body.presenterName === 'string' && body.presenterName.trim()
                  ? body.presenterName.trim().slice(0, 100)
                  : null,
            }
          : {}),
      },
    });

    return NextResponse.json({ agendaItem: updated });
  } catch (err) {
    console.error('[PATCH /api/pta/agendas]', err);
    return NextResponse.json({ error: 'Failed to update agenda item.' }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  const { session, error } = await requireApiAuth(['ADMIN'], {
    moduleKey: 'PTA',
  });
  if (error) return error;

  const perms = getPtaPermissionFlags(session);
  if (!perms.canCreateMinutes && !perms.canEditMeetings) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const id = searchParams.get('id')?.trim() || '';
  if (!id) return NextResponse.json({ error: 'id required' }, { status: 400 });

  const existing = await prisma.ptaAgendaItem.findFirst({
    where: { id, schoolId: session.schoolId },
  });
  if (!existing) return NextResponse.json({ error: 'Not found' }, { status: 404 });

  await prisma.ptaAgendaItem.delete({ where: { id: existing.id } });
  return NextResponse.json({ ok: true });
}
