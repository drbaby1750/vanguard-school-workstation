import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiAuth } from '@/lib/session';
import { getRequestIp, recordAuditLog } from '@/lib/audit';
import { getPtaPermissionFlags } from '@/lib/pta';

export async function POST(request: NextRequest) {
  const { session, error } = await requireApiAuth(['ADMIN'], {
    moduleKey: 'PTA',
  });
  if (error) return error;

  const perms = getPtaPermissionFlags(session);

  try {
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
    }

    const meetingId = typeof body.meetingId === 'string' ? body.meetingId.trim() : '';
    const action = typeof body.action === 'string' ? body.action.trim().toUpperCase() : 'DRAFT_SAVE';
    if (!meetingId) {
      return NextResponse.json({ error: 'Please select a PTA meeting.' }, { status: 400 });
    }

    const meeting = await prisma.ptaMeeting.findFirst({
      where: { id: meetingId, schoolId: session.schoolId },
      include: { minutes: true },
    });
    if (!meeting) {
      return NextResponse.json({ error: 'PTA meeting not found.' }, { status: 404 });
    }

    const existing = meeting.minutes;

    if (action === 'DRAFT_SAVE' || action === 'SUBMIT_FOR_REVIEW') {
      if (!perms.canCreateMinutes) {
        return NextResponse.json(
          { error: 'You do not have permission to create or edit PTA minutes.' },
          { status: 403 }
        );
      }
      if (existing && (existing.status === 'APPROVED' || existing.status === 'PUBLISHED')) {
        return NextResponse.json(
          {
            error:
              'Approved or published meeting minutes are locked. Record an audited formal amendment instead.',
          },
          { status: 403 }
        );
      }

      const fields = {
        presidingOfficerName:
          typeof body.presidingOfficerName === 'string'
            ? body.presidingOfficerName.trim().slice(0, 120)
            : existing?.presidingOfficerName ?? meeting.organizerName,
        minuteTakerName:
          typeof body.minuteTakerName === 'string'
            ? body.minuteTakerName.trim().slice(0, 120)
            : existing?.minuteTakerName ?? session.name,
        attendeesSummary:
          typeof body.attendeesSummary === 'string'
            ? body.attendeesSummary.trim()
            : existing?.attendeesSummary ?? null,
        openingRemarks:
          typeof body.openingRemarks === 'string'
            ? body.openingRemarks.trim()
            : existing?.openingRemarks ?? null,
        agendaDiscussions:
          typeof body.agendaDiscussions === 'string'
            ? body.agendaDiscussions.trim()
            : existing?.agendaDiscussions ?? null,
        keyObservations:
          typeof body.keyObservations === 'string'
            ? body.keyObservations.trim()
            : existing?.keyObservations ?? null,
        parentContributions:
          typeof body.parentContributions === 'string'
            ? body.parentContributions.trim()
            : existing?.parentContributions ?? null,
        decisionsSummary:
          typeof body.decisionsSummary === 'string'
            ? body.decisionsSummary.trim()
            : existing?.decisionsSummary ?? null,
        resolutionsSummary:
          typeof body.resolutionsSummary === 'string'
            ? body.resolutionsSummary.trim()
            : existing?.resolutionsSummary ?? null,
        closingRemarks:
          typeof body.closingRemarks === 'string'
            ? body.closingRemarks.trim()
            : existing?.closingRemarks ?? null,
        nextMeetingDate: body.nextMeetingDate
          ? new Date(body.nextMeetingDate)
          : existing?.nextMeetingDate ?? null,
      };

      const nextStatus = action === 'SUBMIT_FOR_REVIEW' ? 'UNDER_REVIEW' : 'DRAFT';
      const nextVersion = existing ? existing.version + 1 : 1;

      const saved = await prisma.$transaction(
        async (tx) => {
          const min = existing
            ? await tx.ptaMinutes.update({
                where: { id: existing.id },
                data: {
                  ...fields,
                  status: nextStatus,
                  version: nextVersion,
                  ...(action === 'SUBMIT_FOR_REVIEW' ? { submittedAt: new Date() } : {}),
                },
              })
            : await tx.ptaMinutes.create({
                data: {
                  schoolId: session.schoolId,
                  meetingId: meeting.id,
                  minuteTakerId: session.userId,
                  createdById: session.userId,
                  ...fields,
                  status: nextStatus,
                  version: 1,
                  ...(action === 'SUBMIT_FOR_REVIEW' ? { submittedAt: new Date() } : {}),
                },
              });

          await tx.ptaMinutesRevision.create({
            data: {
              schoolId: session.schoolId,
              minutesId: min.id,
              version: nextVersion,
              revisionType: action === 'SUBMIT_FOR_REVIEW' ? 'SUBMITTED' : 'DRAFT_SAVE',
              snapshotJson: JSON.stringify(fields),
              authorId: session.userId,
              authorName: session.name,
            },
          });

          return min;
        },
        { maxWait: 10000, timeout: 20000 }
      );

      await recordAuditLog({
        schoolId: session.schoolId,
        actorId: session.userId,
        actorName: session.name,
        actorRole: session.role,
        action: action === 'SUBMIT_FOR_REVIEW' ? 'PTA_MINUTES_SUBMITTED' : 'PTA_MINUTES_SAVED',
        targetType: 'PtaMinutes',
        targetId: saved.id,
        summary: `${action === 'SUBMIT_FOR_REVIEW' ? 'Submitted' : 'Saved draft'} PTA minutes v${saved.version} for ${meeting.meetingCode}`,
        ipAddress: getRequestIp(request),
      });

      return NextResponse.json({ minutes: saved }, { status: existing ? 200 : 201 });
    }

    if (!existing) {
      return NextResponse.json(
        { error: 'Draft minutes must be created before approval or publication.' },
        { status: 400 }
      );
    }

    if (action === 'APPROVE') {
      if (!perms.canApproveMinutes) {
        return NextResponse.json(
          { error: 'You do not have permission to approve PTA minutes.' },
          { status: 403 }
        );
      }
      if (existing.status === 'PUBLISHED') {
        return NextResponse.json({ error: 'Minutes are already published.' }, { status: 400 });
      }

      const nextVersion = existing.version + 1;
      const updated = await prisma.$transaction(
        async (tx) => {
          const min = await tx.ptaMinutes.update({
            where: { id: existing.id },
            data: {
              status: 'APPROVED',
              version: nextVersion,
              approvedById: session.userId,
              approvedByName: session.name,
              approvedAt: new Date(),
            },
          });
          await tx.ptaMinutesRevision.create({
            data: {
              schoolId: session.schoolId,
              minutesId: min.id,
              version: nextVersion,
              revisionType: 'APPROVED',
              snapshotJson: JSON.stringify({
                openingRemarks: min.openingRemarks,
                agendaDiscussions: min.agendaDiscussions,
                decisionsSummary: min.decisionsSummary,
                resolutionsSummary: min.resolutionsSummary,
              }),
              authorId: session.userId,
              authorName: session.name,
            },
          });
          return min;
        },
        { maxWait: 10000, timeout: 20000 }
      );

      await recordAuditLog({
        schoolId: session.schoolId,
        actorId: session.userId,
        actorName: session.name,
        actorRole: session.role,
        action: 'PTA_MINUTES_APPROVED',
        targetType: 'PtaMinutes',
        targetId: existing.id,
        summary: `Approved PTA minutes for ${meeting.meetingCode} (v${nextVersion})`,
        ipAddress: getRequestIp(request),
      });

      return NextResponse.json({ minutes: updated });
    }

    if (action === 'PUBLISH') {
      if (!perms.canPublishMinutes) {
        return NextResponse.json(
          { error: 'You do not have permission to publish PTA minutes.' },
          { status: 403 }
        );
      }
      if (existing.status !== 'APPROVED' && existing.status !== 'PUBLISHED') {
        return NextResponse.json(
          { error: 'PTA minutes must be approved before publishing.' },
          { status: 400 }
        );
      }

      const nextVersion = existing.version + 1;
      const updated = await prisma.$transaction(
        async (tx) => {
          const min = await tx.ptaMinutes.update({
            where: { id: existing.id },
            data: {
              status: 'PUBLISHED',
              version: nextVersion,
              publishedById: session.userId,
              publishedAt: new Date(),
            },
          });
          await tx.ptaMinutesRevision.create({
            data: {
              schoolId: session.schoolId,
              minutesId: min.id,
              version: nextVersion,
              revisionType: 'PUBLISHED',
              snapshotJson: JSON.stringify({
                openingRemarks: min.openingRemarks,
                agendaDiscussions: min.agendaDiscussions,
                decisionsSummary: min.decisionsSummary,
                resolutionsSummary: min.resolutionsSummary,
              }),
              authorId: session.userId,
              authorName: session.name,
            },
          });
          return min;
        },
        { maxWait: 10000, timeout: 20000 }
      );

      await recordAuditLog({
        schoolId: session.schoolId,
        actorId: session.userId,
        actorName: session.name,
        actorRole: session.role,
        action: 'PTA_MINUTES_PUBLISHED',
        targetType: 'PtaMinutes',
        targetId: existing.id,
        summary: `Published PTA minutes for ${meeting.meetingCode} (v${nextVersion})`,
        ipAddress: getRequestIp(request),
      });

      return NextResponse.json({ minutes: updated });
    }

    if (action === 'ADD_AMENDMENT') {
      if (!perms.canPublishMinutes && !perms.canApproveMinutes) {
        return NextResponse.json(
          {
            error:
              'Forbidden: PUBLISH_PTA_MINUTES or APPROVE_PTA_MINUTES permission required to amend approved minutes.',
          },
          { status: 403 }
        );
      }
      if (existing.status !== 'APPROVED' && existing.status !== 'PUBLISHED') {
        return NextResponse.json(
          { error: 'Formal amendments only apply to APPROVED or PUBLISHED minutes.' },
          { status: 400 }
        );
      }

      const amendmentReason =
        typeof body.amendmentReason === 'string' ? body.amendmentReason.trim().slice(0, 400) : '';
      if (!amendmentReason) {
        return NextResponse.json(
          { error: 'A formal amendment reason is mandatory when amending approved minutes.' },
          { status: 400 }
        );
      }

      const nextVersion = existing.version + 1;
      const fields = {
        openingRemarks:
          typeof body.openingRemarks === 'string' ? body.openingRemarks.trim() : existing.openingRemarks,
        agendaDiscussions:
          typeof body.agendaDiscussions === 'string'
            ? body.agendaDiscussions.trim()
            : existing.agendaDiscussions,
        keyObservations:
          typeof body.keyObservations === 'string'
            ? body.keyObservations.trim()
            : existing.keyObservations,
        parentContributions:
          typeof body.parentContributions === 'string'
            ? body.parentContributions.trim()
            : existing.parentContributions,
        decisionsSummary:
          typeof body.decisionsSummary === 'string'
            ? body.decisionsSummary.trim()
            : existing.decisionsSummary,
        resolutionsSummary:
          typeof body.resolutionsSummary === 'string'
            ? body.resolutionsSummary.trim()
            : existing.resolutionsSummary,
        closingRemarks:
          typeof body.closingRemarks === 'string' ? body.closingRemarks.trim() : existing.closingRemarks,
      };

      const updated = await prisma.$transaction(
        async (tx) => {
          const min = await tx.ptaMinutes.update({
            where: { id: existing.id },
            data: {
              ...fields,
              version: nextVersion,
            },
          });
          await tx.ptaMinutesRevision.create({
            data: {
              schoolId: session.schoolId,
              minutesId: min.id,
              version: nextVersion,
              revisionType: 'AMENDMENT',
              amendmentReason,
              snapshotJson: JSON.stringify(fields),
              authorId: session.userId,
              authorName: session.name,
            },
          });
          return min;
        },
        { maxWait: 10000, timeout: 20000 }
      );

      await recordAuditLog({
        schoolId: session.schoolId,
        actorId: session.userId,
        actorName: session.name,
        actorRole: session.role,
        action: 'PTA_MINUTES_AMENDED',
        targetType: 'PtaMinutes',
        targetId: existing.id,
        summary: `Amended PTA minutes v${nextVersion} for ${meeting.meetingCode}: ${amendmentReason}`,
        ipAddress: getRequestIp(request),
      });

      return NextResponse.json({ minutes: updated });
    }

    return NextResponse.json({ error: 'Unsupported minutes action.' }, { status: 400 });
  } catch (err) {
    console.error('[POST /api/pta/minutes]', err);
    return NextResponse.json({ error: 'Failed to process PTA minutes.' }, { status: 500 });
  }
}
