import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiAuth } from '@/lib/session';
import { getRequestIp, recordAuditLog } from '@/lib/audit';
import {
  allocatePtaMeetingCode,
  getPtaPermissionFlags,
  PTA_MEETING_CATEGORIES,
  PTA_MEETING_FORMATS,
} from '@/lib/pta';

const CATEGORY_SET = new Set<string>(PTA_MEETING_CATEGORIES);
const FORMAT_SET = new Set<string>(PTA_MEETING_FORMATS);
const AUDIENCE_SET = new Set<string>([
  'ALL_PARENTS',
  'SELECTED_CLASSES',
  'SELECTED_STUDENTS',
  'SELECTED_GUARDIANS',
]);

export async function POST(request: NextRequest) {
  const { session, error } = await requireApiAuth(['ADMIN'], {
    permission: 'CREATE_PTA_MEETINGS',
    moduleKey: 'PTA',
  });
  if (error) return error;

  const perms = getPtaPermissionFlags(session);

  try {
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
    }

    const title = typeof body.title === 'string' ? body.title.trim().slice(0, 180) : '';
    const description =
      typeof body.description === 'string' && body.description.trim()
        ? body.description.trim().slice(0, 2000)
        : null;
    const category =
      typeof body.category === 'string' && CATEGORY_SET.has(body.category.trim().toUpperCase())
        ? body.category.trim().toUpperCase()
        : 'GENERAL_PTA';
    const format =
      typeof body.format === 'string' && FORMAT_SET.has(body.format.trim().toUpperCase())
        ? body.format.trim().toUpperCase()
        : 'IN_PERSON';
    const venue = typeof body.venue === 'string' ? body.venue.trim().slice(0, 200) : '';
    const virtualMeetingLink =
      typeof body.virtualMeetingLink === 'string' && body.virtualMeetingLink.trim()
        ? body.virtualMeetingLink.trim().slice(0, 300)
        : null;
    const additionalInstructions =
      typeof body.additionalInstructions === 'string' && body.additionalInstructions.trim()
        ? body.additionalInstructions.trim().slice(0, 1000)
        : null;
    const audienceType =
      typeof body.audienceType === 'string' && AUDIENCE_SET.has(body.audienceType.trim().toUpperCase())
        ? body.audienceType.trim().toUpperCase()
        : 'ALL_PARENTS';
    const startTime =
      typeof body.startTime === 'string' && /^\d{2}:\d{2}$/.test(body.startTime.trim())
        ? body.startTime.trim()
        : '10:00';
    const endTime =
      typeof body.endTime === 'string' && /^\d{2}:\d{2}$/.test(body.endTime.trim())
        ? body.endTime.trim()
        : '12:00';
    const scheduledDate = body.scheduledDate ? new Date(body.scheduledDate) : null;

    if (!title || !venue || !scheduledDate || Number.isNaN(scheduledDate.getTime())) {
      return NextResponse.json(
        { error: 'Meeting title, valid date and time, and venue are required.' },
        { status: 400 }
      );
    }

    const sessionId =
      typeof body.sessionId === 'string' && body.sessionId.trim() ? body.sessionId.trim() : null;
    const termId =
      typeof body.termId === 'string' && body.termId.trim() ? body.termId.trim() : null;
    const targetClassArmId =
      typeof body.targetClassArmId === 'string' && body.targetClassArmId.trim()
        ? body.targetClassArmId.trim()
        : null;
    const organizerId =
      typeof body.organizerId === 'string' && body.organizerId.trim()
        ? body.organizerId.trim()
        : session.userId;

    if (sessionId) {
      const s = await prisma.academicSession.findFirst({
        where: { id: sessionId, schoolId: session.schoolId },
        select: { id: true },
      });
      if (!s) return NextResponse.json({ error: 'Invalid academic session.' }, { status: 400 });
    }
    if (termId) {
      const t = await prisma.term.findFirst({
        where: { id: termId, session: { schoolId: session.schoolId } },
        select: { id: true },
      });
      if (!t) return NextResponse.json({ error: 'Invalid school term.' }, { status: 400 });
    }
    if (targetClassArmId) {
      const c = await prisma.classArm.findFirst({
        where: { id: targetClassArmId, schoolId: session.schoolId },
        select: { id: true },
      });
      if (!c) return NextResponse.json({ error: 'Invalid class arm.' }, { status: 400 });
    }

    const organizerStaff = await prisma.staff.findFirst({
      where: { id: organizerId, schoolId: session.schoolId },
      select: { id: true, name: true },
    });

    const publishImmediately = body.publishImmediately === true;
    const initialStatus =
      body.saveAsDraft === true
        ? 'DRAFT'
        : publishImmediately
          ? 'PUBLISHED'
          : 'SCHEDULED';

    if (publishImmediately && !perms.canEditMeetings && !perms.canPublishInvitations) {
      return NextResponse.json(
        { error: 'You do not have permission to publish PTA invitations immediately.' },
        { status: 403 }
      );
    }

    const school = await prisma.school.findUnique({
      where: { id: session.schoolId },
      select: { code: true },
    });
    const meetingCode = await allocatePtaMeetingCode(session.schoolId, school?.code ?? 'VSW');

    type DraftAgendaInput = {
      title: string;
      description?: string;
      durationMinutes?: number;
      presenterName?: string;
    };
    const initialAgenda: DraftAgendaInput[] = Array.isArray(body.agendaItems)
      ? body.agendaItems
          .filter(
            (a: unknown): a is DraftAgendaInput =>
              Boolean(a && typeof a === 'object' && typeof (a as { title?: unknown }).title === 'string' && (a as { title: string }).title.trim())
          )
          .slice(0, 25)
      : [];

    const created = await prisma.$transaction(
      async (tx) => {
        const meeting = await tx.ptaMeeting.create({
          data: {
            schoolId: session.schoolId,
            meetingCode,
            title,
            description,
            category,
            format,
            venue,
            virtualMeetingLink,
            additionalInstructions,
            sessionId,
            termId,
            targetClassArmId,
            audienceType,
            scheduledDate,
            startTime,
            endTime,
            status: initialStatus,
            organizerId: organizerStaff?.id ?? session.userId,
            organizerName: organizerStaff?.name ?? session.name,
            publishedAt: publishImmediately ? new Date() : null,
            publishedVersion: publishImmediately ? 1 : 0,
            createdById: session.userId,
          },
        });

        if (initialAgenda.length > 0) {
          await tx.ptaAgendaItem.createMany({
            data: initialAgenda.map((item, idx) => ({
              schoolId: session.schoolId,
              meetingId: meeting.id,
              sortOrder: idx + 1,
              title: item.title.trim().slice(0, 180),
              description:
                typeof item.description === 'string' && item.description.trim()
                  ? item.description.trim().slice(0, 600)
                  : null,
              durationMinutes:
                Number.isFinite(Number(item.durationMinutes)) && Number(item.durationMinutes) > 0
                  ? Math.round(Number(item.durationMinutes))
                  : null,
              presenterName:
                typeof item.presenterName === 'string' && item.presenterName.trim()
                  ? item.presenterName.trim().slice(0, 100)
                  : null,
              publishedVersion: publishImmediately ? 1 : null,
            })),
          });
        }

        await tx.ptaMeetingRevision.create({
          data: {
            schoolId: session.schoolId,
            meetingId: meeting.id,
            versionNumber: 1,
            changeType: publishImmediately ? 'PUBLISHED' : 'CREATED',
            changeSummary: `Meeting ${meeting.meetingCode} created (${initialStatus})`,
            previousSnapshotJson: '{}',
            newSnapshotJson: JSON.stringify({
              title,
              category,
              format,
              venue,
              scheduledDate: scheduledDate.toISOString(),
              startTime,
              endTime,
              status: initialStatus,
            }),
            changedById: session.userId,
            changedByName: session.name,
          },
        });

        return meeting;
      },
      { maxWait: 10000, timeout: 20000 }
    );

    await recordAuditLog({
      schoolId: session.schoolId,
      actorId: session.userId,
      actorName: session.name,
      actorRole: session.role,
      action: 'PTA_MEETING_CREATED',
      targetType: 'PtaMeeting',
      targetId: created.id,
      summary: `Created PTA meeting ${created.meetingCode}: "${created.title}" (${created.status})`,
      metadata: { meetingCode: created.meetingCode, category, format, status: created.status },
      ipAddress: getRequestIp(request),
    });

    return NextResponse.json({ meeting: created }, { status: 201 });
  } catch (err) {
    console.error('[POST /api/pta/meetings]', err);
    return NextResponse.json({ error: 'Failed to create PTA meeting.' }, { status: 500 });
  }
}
