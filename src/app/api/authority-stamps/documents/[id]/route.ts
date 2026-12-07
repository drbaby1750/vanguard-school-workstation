import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiAuth } from '@/lib/session';
import { hasPermission } from '@/lib/governance';
import { getRequestIp } from '@/lib/audit';
import { logServerError } from '@/lib/logger';
import {
  applyStampToDocumentVersion,
  computeDocumentContentHash,
  getConfiguredOfficialSchoolName,
  recordAuthorityEvent,
  verifySignatoryAuthority,
} from '@/lib/authority-stamps';
import { STAMP_PLACEMENT_LABELS, type StampPlacementType } from '@/lib/stamp-svg';

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { session, error } = await requireApiAuth(['ADMIN'], {
    moduleKey: 'AUTHORITY_STAMPS',
  });
  if (error) return error;

  try {
    const { id } = await context.params;
    const body = await request.json().catch(() => null);
    const action =
      typeof body?.action === 'string' ? body.action.trim().toUpperCase() : '';
    const requestedVersionId =
      typeof body?.versionId === 'string' ? body.versionId.trim() : undefined;
    const reason =
      typeof body?.reason === 'string' ? body.reason.trim().slice(0, 300) : '';

    if (!action) {
      return NextResponse.json({ error: 'Workflow action is required.' }, { status: 400 });
    }

    const doc = await prisma.authorityDocument.findFirst({
      where: { id, schoolId: session.schoolId },
      include: {
        versions: { orderBy: { versionNumber: 'desc' } },
      },
    });
    if (!doc) {
      return NextResponse.json({ error: 'Authority document not found.' }, { status: 404 });
    }

    const targetVersion =
      (requestedVersionId
        ? doc.versions.find((v) => v.id === requestedVersionId)
        : doc.versions[0]) ?? null;
    if (!targetVersion) {
      return NextResponse.json({ error: 'Document version not found.' }, { status: 404 });
    }

    const category = await prisma.documentAuthorityCategory.findUnique({
      where: { schoolId_code: { schoolId: session.schoolId, code: doc.categoryCode } },
    });

    const ipAddress = getRequestIp(request);

    if (action === 'SUBMIT') {
      const canSubmit =
        session.isSuperAdmin ||
        hasPermission(session, 'ISSUE_OFFICIAL_DOCUMENTS') ||
        hasPermission(session, 'MANAGE_AUTHORITY_STAMPS') ||
        targetVersion.generatedById === session.userId;

      if (!canSubmit) {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
      }
      if (!['DRAFT', 'REJECTED'].includes(targetVersion.status)) {
        return NextResponse.json(
          { error: `Cannot submit version in status ${targetVersion.status}.` },
          { status: 409 }
        );
      }

      const nextStatus = category?.requireReview ? 'PENDING_REVIEW' : 'PENDING_APPROVAL';
      const prevStatus = targetVersion.status;

      await prisma.$transaction([
        prisma.authorityDocumentVersion.update({
          where: { id: targetVersion.id },
          data: { status: nextStatus },
        }),
        prisma.authorityDocument.update({
          where: { id: doc.id },
          data: { status: nextStatus },
        }),
      ]);

      await recordAuthorityEvent({
        schoolId: session.schoolId,
        documentId: doc.id,
        versionId: targetVersion.id,
        eventType: 'DOCUMENT_SUBMITTED',
        documentRef: doc.documentRef,
        categoryCode: doc.categoryCode,
        previousStatus: prevStatus,
        newStatus: nextStatus,
        actorId: session.userId,
        actorName: session.name,
        actorRole: session.role,
        ipAddress,
      });

      return NextResponse.json({ ok: true, status: nextStatus });
    }

    if (action === 'REVIEW') {
      const sigCheck = await verifySignatoryAuthority({
        schoolId: session.schoolId,
        staffId: session.userId,
        action: 'REVIEW',
        categoryCode: doc.categoryCode,
      });
      if (!sigCheck.allowed || !sigCheck.signatory) {
        return NextResponse.json(
          { error: sigCheck.reason || 'Forbidden: Not authorised to review this document.' },
          { status: 403 }
        );
      }
      if (targetVersion.status !== 'PENDING_REVIEW') {
        return NextResponse.json(
          { error: `Document version must be PENDING_REVIEW to review (currently ${targetVersion.status}).` },
          { status: 409 }
        );
      }

      const now = new Date();
      await prisma.$transaction([
        prisma.authorityDocumentVersion.update({
          where: { id: targetVersion.id },
          data: {
            status: 'PENDING_APPROVAL',
            reviewedById: session.userId,
            reviewedByName: session.name,
            reviewedAt: now,
            reviewNotes: reason || null,
          },
        }),
        prisma.authorityDocument.update({
          where: { id: doc.id },
          data: { status: 'PENDING_APPROVAL' },
        }),
      ]);

      await recordAuthorityEvent({
        schoolId: session.schoolId,
        documentId: doc.id,
        versionId: targetVersion.id,
        signatoryId: sigCheck.signatory.id,
        eventType: 'REVIEWED',
        documentRef: doc.documentRef,
        categoryCode: doc.categoryCode,
        previousStatus: 'PENDING_REVIEW',
        newStatus: 'PENDING_APPROVAL',
        actorId: session.userId,
        actorName: session.name,
        actorRole: session.role,
        reason: reason || null,
        ipAddress,
      });

      return NextResponse.json({ ok: true, status: 'PENDING_APPROVAL' });
    }

    if (action === 'REJECT') {
      const approveCheck = await verifySignatoryAuthority({
        schoolId: session.schoolId,
        staffId: session.userId,
        action: 'APPROVE',
        categoryCode: doc.categoryCode,
      });
      const reviewCheck = await verifySignatoryAuthority({
        schoolId: session.schoolId,
        staffId: session.userId,
        action: 'REVIEW',
        categoryCode: doc.categoryCode,
      });
      if (!approveCheck.allowed && !reviewCheck.allowed) {
        return NextResponse.json(
          { error: approveCheck.reason || 'Forbidden: Not authorised to reject this document.' },
          { status: 403 }
        );
      }
      if (!['PENDING_REVIEW', 'PENDING_APPROVAL'].includes(targetVersion.status)) {
        return NextResponse.json(
          { error: `Only pending versions can be rejected (currently ${targetVersion.status}).` },
          { status: 409 }
        );
      }
      if (!reason) {
        return NextResponse.json(
          { error: 'Please provide a rejection reason.' },
          { status: 400 }
        );
      }

      const prevStatus = targetVersion.status;
      const now = new Date();
      await prisma.$transaction([
        prisma.authorityDocumentVersion.update({
          where: { id: targetVersion.id },
          data: {
            status: 'REJECTED',
            rejectedById: session.userId,
            rejectedByName: session.name,
            rejectedAt: now,
            rejectionReason: reason,
          },
        }),
        prisma.authorityDocument.update({
          where: { id: doc.id },
          data: { status: 'REJECTED' },
        }),
      ]);

      await recordAuthorityEvent({
        schoolId: session.schoolId,
        documentId: doc.id,
        versionId: targetVersion.id,
        signatoryId: approveCheck.signatory?.id ?? reviewCheck.signatory?.id ?? null,
        eventType: 'REJECTED',
        documentRef: doc.documentRef,
        categoryCode: doc.categoryCode,
        previousStatus: prevStatus,
        newStatus: 'REJECTED',
        actorId: session.userId,
        actorName: session.name,
        actorRole: session.role,
        reason,
        ipAddress,
      });

      return NextResponse.json({ ok: true, status: 'REJECTED' });
    }

    if (action === 'APPROVE') {
      const requestedStampId =
        typeof body?.stampId === 'string' && body.stampId.trim()
          ? body.stampId.trim()
          : targetVersion.stampId || category?.defaultStampId || null;

      const sigCheck = await verifySignatoryAuthority({
        schoolId: session.schoolId,
        staffId: session.userId,
        action: 'APPROVE',
        categoryCode: doc.categoryCode,
        stampId: requestedStampId,
      });
      if (!sigCheck.allowed || !sigCheck.signatory) {
        return NextResponse.json(
          { error: sigCheck.reason || 'Forbidden: Not authorised to approve this document.' },
          { status: 403 }
        );
      }

      if (
        category?.requireReview &&
        targetVersion.status === 'PENDING_REVIEW'
      ) {
        return NextResponse.json(
          { error: 'Document must complete the review step before signatory approval.' },
          { status: 400 }
        );
      }
      if (!['PENDING_APPROVAL', 'PENDING_REVIEW'].includes(targetVersion.status)) {
        return NextResponse.json(
          { error: 'This document version cannot be approved in its current state.' },
          { status: 409 }
        );
      }

      // Enforce separation of duties: generator cannot self-approve unless category policy explicitly allows
      if (
        category &&
        !category.allowGeneratorSelfApprove &&
        targetVersion.generatedById === session.userId
      ) {
        return NextResponse.json(
          {
            error:
              'Forbidden: Separation of duties prevents approving a document you generated yourself.',
          },
          { status: 403 }
        );
      }

      const shouldAutoStamp =
        category?.autoStampOnApprove !== false &&
        category?.requiresStamp !== false &&
        sigCheck.signatory.canStamp;

      if (shouldAutoStamp) {
        const placement =
          typeof body?.stampPlacement === 'string' &&
          body.stampPlacement in STAMP_PLACEMENT_LABELS
            ? (body.stampPlacement as StampPlacementType)
            : (targetVersion.stampPlacement as StampPlacementType);

        const stamped = await applyStampToDocumentVersion({
          schoolId: session.schoolId,
          documentId: doc.id,
          versionId: targetVersion.id,
          stampId: requestedStampId,
          placement,
          signatory: {
            id: sigCheck.signatory.id,
            staffId: sigCheck.signatory.staffId,
            staffName: session.name,
            designationTitle: sigCheck.signatory.designationTitle,
          },
          actor: { id: session.userId, name: session.name, role: session.role },
          markApprovedAlso: true,
          ipAddress,
        });

        return NextResponse.json({
          ok: true,
          status: 'STAMPED',
          verificationCode: stamped.verificationCode,
          documentRef: stamped.documentRef,
        });
      }

      const now = new Date();
      const prevStatus = targetVersion.status;
      await prisma.$transaction([
        prisma.authorityDocumentVersion.update({
          where: { id: targetVersion.id },
          data: {
            status: 'APPROVED',
            signatoryId: sigCheck.signatory!.id,
            signatoryNameSnapshot: session.name,
            signatoryTitleSnapshot: sigCheck.signatory!.designationTitle,
            approvedById: session.userId,
            approvedByName: session.name,
            approvedAt: now,
          },
        }),
        prisma.authorityDocument.update({
          where: { id: doc.id },
          data: { status: 'APPROVED' },
        }),
      ]);

      await recordAuthorityEvent({
        schoolId: session.schoolId,
        documentId: doc.id,
        versionId: targetVersion.id,
        signatoryId: sigCheck.signatory.id,
        eventType: 'APPROVED',
        documentRef: doc.documentRef,
        categoryCode: doc.categoryCode,
        previousStatus: prevStatus,
        newStatus: 'APPROVED',
        actorId: session.userId,
        actorName: session.name,
        actorRole: session.role,
        ipAddress,
      });

      return NextResponse.json({ ok: true, status: 'APPROVED' });
    }

    if (action === 'APPLY_STAMP') {
      if (targetVersion.status !== 'APPROVED') {
        return NextResponse.json(
          { error: 'Only an APPROVED document version can be formally stamped.' },
          { status: 409 }
        );
      }
      const requestedStampId =
        typeof body?.stampId === 'string' && body.stampId.trim()
          ? body.stampId.trim()
          : targetVersion.stampId || category?.defaultStampId || null;

      const sigCheck = await verifySignatoryAuthority({
        schoolId: session.schoolId,
        staffId: session.userId,
        action: 'STAMP',
        categoryCode: doc.categoryCode,
        stampId: requestedStampId,
      });
      if (!sigCheck.allowed || !sigCheck.signatory) {
        return NextResponse.json(
          { error: sigCheck.reason || 'Forbidden: Not authorised to apply this stamp.' },
          { status: 403 }
        );
      }

      const placement =
        typeof body?.stampPlacement === 'string' &&
        body.stampPlacement in STAMP_PLACEMENT_LABELS
          ? (body.stampPlacement as StampPlacementType)
          : (targetVersion.stampPlacement as StampPlacementType);

      const stamped = await applyStampToDocumentVersion({
        schoolId: session.schoolId,
        documentId: doc.id,
        versionId: targetVersion.id,
        stampId: requestedStampId,
        placement,
        signatory: {
          id: sigCheck.signatory.id,
          staffId: sigCheck.signatory.staffId,
          staffName: targetVersion.signatoryNameSnapshot || session.name,
          designationTitle:
            targetVersion.signatoryTitleSnapshot || sigCheck.signatory.designationTitle,
        },
        actor: { id: session.userId, name: session.name, role: session.role },
        ipAddress,
      });

      return NextResponse.json({
        ok: true,
        status: 'STAMPED',
        verificationCode: stamped.verificationCode,
      });
    }

    if (action === 'CREATE_NEW_VERSION') {
      const canEdit =
        session.isSuperAdmin ||
        hasPermission(session, 'ISSUE_OFFICIAL_DOCUMENTS') ||
        hasPermission(session, 'MANAGE_AUTHORITY_STAMPS');
      if (!canEdit) {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
      }

      const schoolInfo = await getConfiguredOfficialSchoolName(session.schoolId);
      const nextVersionNum =
        Math.max(...doc.versions.map((v) => v.versionNumber), doc.currentVersionNumber) + 1;
      const nextTitle =
        typeof body?.title === 'string' && body.title.trim()
          ? body.title.trim().slice(0, 160)
          : doc.title;
      const nextPayloadJson =
        body?.payload && typeof body.payload === 'object'
          ? JSON.stringify(body.payload)
          : targetVersion.payloadJson;

      const contentHash = computeDocumentContentHash({
        schoolId: session.schoolId,
        documentRef: doc.documentRef,
        categoryCode: doc.categoryCode,
        issuingDepartment: doc.issuingDepartment,
        versionNumber: nextVersionNum,
        title: nextTitle,
        recipientLabel: doc.recipientLabel,
        officialSchoolNameSnapshot: schoolInfo.officialSchoolName,
        payloadJson: nextPayloadJson,
      });

      const nextStatus = category?.requireReview ? 'PENDING_REVIEW' : 'PENDING_APPROVAL';

      const nextVerStatus = body?.saveAsDraft === true ? 'DRAFT' : nextStatus;
      const [newVer] = await prisma.$transaction([
        prisma.authorityDocumentVersion.create({
          data: {
            documentId: doc.id,
            versionNumber: nextVersionNum,
            status: nextVerStatus,
            supersedesVersionId: targetVersion.id,
            officialSchoolNameSnapshot: schoolInfo.officialSchoolName,
            payloadJson: nextPayloadJson,
            contentHash,
            stampId: targetVersion.stampId || category?.defaultStampId || null,
            stampPlacement: targetVersion.stampPlacement,
            generatedById: session.userId,
            generatedByName: session.name,
          },
        }),
        prisma.authorityDocument.update({
          where: { id: doc.id },
          data: {
            title: nextTitle,
            currentVersionNumber: nextVersionNum,
            status: nextVerStatus,
          },
        }),
      ]);

      await recordAuthorityEvent({
        schoolId: session.schoolId,
        documentId: doc.id,
        versionId: newVer.id,
        eventType: 'VERSION_CREATED',
        documentRef: doc.documentRef,
        categoryCode: doc.categoryCode,
        previousStatus: targetVersion.status,
        newStatus: newVer.status,
        actorId: session.userId,
        actorName: session.name,
        actorRole: session.role,
        reason: reason || `Created revised v${nextVersionNum} superseding v${targetVersion.versionNumber}`,
        metadata: { versionNumber: nextVersionNum, supersedesVersionId: targetVersion.id },
        ipAddress,
      });

      return NextResponse.json({ ok: true, version: newVer });
    }

    if (action === 'REVOKE') {
      const sigCheck = await verifySignatoryAuthority({
        schoolId: session.schoolId,
        staffId: session.userId,
        action: 'APPROVE',
        categoryCode: doc.categoryCode,
      });
      if (!session.isSuperAdmin && !sigCheck.allowed) {
        return NextResponse.json(
          { error: 'Forbidden: Authorised signatory or Super Admin required to revoke.' },
          { status: 403 }
        );
      }
      if (!reason) {
        return NextResponse.json(
          { error: 'A revocation reason is mandatory.' },
          { status: 400 }
        );
      }
      if (targetVersion.status === 'REVOKED') {
        return NextResponse.json({ error: 'Version is already revoked.' }, { status: 409 });
      }

      const prevStatus = targetVersion.status;
      const now = new Date();
      await prisma.$transaction([
        prisma.authorityDocumentVersion.update({
          where: { id: targetVersion.id },
          data: {
            status: 'REVOKED',
            revokedById: session.userId,
            revokedByName: session.name,
            revokedAt: now,
            revocationReason: reason,
          },
        }),
        prisma.authorityDocument.update({
          where: { id: doc.id },
          data: { status: 'REVOKED' },
        }),
      ]);

      await recordAuthorityEvent({
        schoolId: session.schoolId,
        documentId: doc.id,
        versionId: targetVersion.id,
        stampId: targetVersion.stampId,
        eventType: 'REVOKED',
        documentRef: doc.documentRef,
        categoryCode: doc.categoryCode,
        previousStatus: prevStatus,
        newStatus: 'REVOKED',
        actorId: session.userId,
        actorName: session.name,
        actorRole: session.role,
        reason,
        ipAddress,
      });

      return NextResponse.json({ ok: true, status: 'REVOKED' });
    }

    return NextResponse.json({ error: `Unsupported workflow action "${action}".` }, { status: 400 });
  } catch (err) {
    logServerError('[PATCH /api/authority-stamps/documents/[id]]', err);
    return NextResponse.json(
      { error: 'Failed to process authority document action.' },
      { status: 500 }
    );
  }
}
