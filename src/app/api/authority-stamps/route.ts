import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiAuth } from '@/lib/session';
import { hasPermission } from '@/lib/governance';
import {
  buildRenderedStampSnapshot,
  ensureSchoolAuthoritySetup,
  getConfiguredOfficialSchoolName,
  parseJsonStringArray,
} from '@/lib/authority-stamps';
import { renderQrSvg, unsealQrToken } from '@/lib/qr-tokens';

const AUTHORITY_ANY_PERMS = [
  'MANAGE_AUTHORITY_STAMPS',
  'ISSUE_OFFICIAL_DOCUMENTS',
  'REVIEW_OFFICIAL_DOCUMENTS',
  'APPROVE_OFFICIAL_DOCUMENTS',
  'VIEW_STAMP_HISTORY',
] as const;

export async function GET() {
  const { session, error } = await requireApiAuth(['ADMIN'], {
    moduleKey: 'AUTHORITY_STAMPS',
  });
  if (error) return error;

  const hasAny =
    session.isSuperAdmin ||
    AUTHORITY_ANY_PERMS.some((perm) => hasPermission(session, perm));
  if (!hasAny) {
    return NextResponse.json(
      { error: 'Forbidden: Authority Stamps permission required.' },
      { status: 403 }
    );
  }

  await ensureSchoolAuthoritySetup(session.schoolId, {
    id: session.userId,
    name: session.name,
    role: session.role,
  });

  const schoolInfo = await getConfiguredOfficialSchoolName(session.schoolId);

  const [stamps, signatories, categories, documents, events, staffMembers] =
    await Promise.all([
      prisma.authorityStamp.findMany({
        where: { schoolId: session.schoolId },
        include: {
          versions: {
            orderBy: { versionNumber: 'desc' },
            take: 12,
          },
          _count: { select: { documentVersions: true } },
        },
        orderBy: [{ status: 'asc' }, { createdAt: 'asc' }],
      }),
      prisma.authoritySignatory.findMany({
        where: { schoolId: session.schoolId },
        include: {
          staff: {
            select: {
              id: true,
              name: true,
              email: true,
              role: true,
              jobTitle: true,
              active: true,
              department: { select: { name: true } },
            },
          },
        },
        orderBy: [{ status: 'asc' }, { createdAt: 'asc' }],
      }),
      prisma.documentAuthorityCategory.findMany({
        where: { schoolId: session.schoolId },
        include: {
          defaultStamp: { select: { id: true, code: true, name: true, status: true } },
        },
        orderBy: { name: 'asc' },
      }),
      prisma.authorityDocument.findMany({
        where: { schoolId: session.schoolId },
        include: {
          versions: {
            orderBy: { versionNumber: 'desc' },
            include: {
              stamp: { select: { id: true, code: true, name: true, markType: true } },
            },
          },
        },
        orderBy: { updatedAt: 'desc' },
        take: 100,
      }),
      prisma.authorityDocumentEvent.findMany({
        where: { schoolId: session.schoolId },
        orderBy: { createdAt: 'desc' },
        take: 120,
      }),
      prisma.staff.findMany({
        where: { schoolId: session.schoolId, active: true },
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
          isSuperAdmin: true,
          jobTitle: true,
          department: { select: { name: true } },
        },
        orderBy: [{ isSuperAdmin: 'desc' }, { name: 'asc' }],
      }),
    ]);

  const enrichedStamps = await Promise.all(
    stamps.map(async (st) => {
      const activeVer =
        (st.activeVersionId
          ? st.versions.find((v) => v.id === st.activeVersionId)
          : st.versions.find((v) => v.status === 'ACTIVE')) ?? st.versions[0] ?? null;

      const activeSnapshot = activeVer
        ? await buildRenderedStampSnapshot({
            stamp: st,
            version: activeVer,
            schoolLogoStorageKey: schoolInfo.logoStorageKey,
            schoolLogoMimeType: schoolInfo.logoMimeType,
            idPrefix: `lib_${st.id.slice(-8)}`,
          })
        : null;

      return {
        id: st.id,
        code: st.code,
        name: st.name,
        markType: st.markType,
        sourceMode: st.sourceMode,
        description: st.description,
        status: st.status,
        activeVersionId: st.activeVersionId,
        replacedByStampId: st.replacedByStampId,
        usageCount: st._count.documentVersions,
        activeSnapshot,
        imageUrl: `/api/authority-stamps/stamps/${st.id}/image`,
        versions: st.versions.map((v) => ({
          id: v.id,
          versionNumber: v.versionNumber,
          status: v.status,
          sourceMode: v.sourceMode,
          officialSchoolNameSnapshot: v.officialSchoolNameSnapshot,
          designConfigJson: v.designConfigJson,
          changeReason: v.changeReason,
          effectiveFrom: v.effectiveFrom ? v.effectiveFrom.toISOString() : null,
          supersededAt: v.supersededAt ? v.supersededAt.toISOString() : null,
          createdByName: v.createdByName,
          activatedByName: v.activatedByName,
          activatedAt: v.activatedAt ? v.activatedAt.toISOString() : null,
          createdAt: v.createdAt.toISOString(),
          imageUrl: `/api/authority-stamps/stamps/${st.id}/image?versionId=${v.id}`,
        })),
      };
    })
  );

  const canManageExams =
    session.isSuperAdmin || hasPermission(session, 'MANAGE_EXAMS');

  const enrichedDocuments = await Promise.all(
    documents.map(async (doc) => {
      const redactPayload = doc.isConfidential && !canManageExams;
      const versions = await Promise.all(
        doc.versions.map(async (v) => {
          let qrSvg: string | null = null;
          if (v.tokenCiphertext && v.status === 'STAMPED') {
            try {
              const rawToken = unsealQrToken(v.tokenCiphertext);
              qrSvg = await renderQrSvg(
                `ref=${encodeURIComponent(doc.documentRef)}&token=${encodeURIComponent(rawToken)}`,
                { width: 112 }
              );
            } catch {
              qrSvg = null;
            }
          }
          return {
            id: v.id,
            versionNumber: v.versionNumber,
            status: v.status,
            supersedesVersionId: v.supersedesVersionId,
            officialSchoolNameSnapshot: v.officialSchoolNameSnapshot,
            payloadJson: redactPayload ? '{}' : v.payloadJson,
            contentHash: v.contentHash,
            verificationCode: v.verificationCode,
            qrSvg,
            stampId: v.stampId,
            stampVersionId: v.stampVersionId,
            stampPlacement: v.stampPlacement,
            stampSnapshotJson: v.stampSnapshotJson,
            stamp: v.stamp,
            signatoryId: v.signatoryId,
            signatoryNameSnapshot: v.signatoryNameSnapshot,
            signatoryTitleSnapshot: v.signatoryTitleSnapshot,
            generatedById: v.generatedById,
            generatedByName: v.generatedByName,
            reviewedById: v.reviewedById,
            reviewedByName: v.reviewedByName,
            reviewedAt: v.reviewedAt ? v.reviewedAt.toISOString() : null,
            reviewNotes: v.reviewNotes,
            approvedById: v.approvedById,
            approvedByName: v.approvedByName,
            approvedAt: v.approvedAt ? v.approvedAt.toISOString() : null,
            stampedById: v.stampedById,
            stampedByName: v.stampedByName,
            stampedAt: v.stampedAt ? v.stampedAt.toISOString() : null,
            rejectedByName: v.rejectedByName,
            rejectedAt: v.rejectedAt ? v.rejectedAt.toISOString() : null,
            rejectionReason: v.rejectionReason,
            revokedByName: v.revokedByName,
            revokedAt: v.revokedAt ? v.revokedAt.toISOString() : null,
            revocationReason: v.revocationReason,
            verificationCount: v.verificationCount,
            lastVerifiedAt: v.lastVerifiedAt ? v.lastVerifiedAt.toISOString() : null,
            createdAt: v.createdAt.toISOString(),
          };
        })
      );

      return {
        id: doc.id,
        documentRef: doc.documentRef,
        categoryCode: doc.categoryCode,
        issuingDepartment: doc.issuingDepartment,
        sourceModule: doc.sourceModule,
        sourceEntityId: doc.sourceEntityId,
        title: doc.title,
        recipientLabel: doc.recipientLabel,
        isConfidential: doc.isConfidential,
        currentVersionNumber: doc.currentVersionNumber,
        status: doc.status,
        createdById: doc.createdById,
        createdByName: doc.createdByName,
        createdAt: doc.createdAt.toISOString(),
        updatedAt: doc.updatedAt.toISOString(),
        versions,
      };
    })
  );

  const callerSignatory = signatories.find((s) => s.staffId === session.userId) ?? null;

  return NextResponse.json({
    school: {
      name: schoolInfo.schoolName,
      code: schoolInfo.schoolCode,
      officialSchoolName: schoolInfo.officialSchoolName,
      hasLogo: Boolean(schoolInfo.logoStorageKey),
      logoUrl: schoolInfo.logoStorageKey ? '/api/school/logo' : null,
    },
    settings: schoolInfo.settings,
    caller: {
      userId: session.userId,
      name: session.name,
      isSuperAdmin: session.isSuperAdmin,
      canManageStamps: session.isSuperAdmin,
      canIssueDocuments:
        session.isSuperAdmin || hasPermission(session, 'ISSUE_OFFICIAL_DOCUMENTS'),
      canViewHistory:
        session.isSuperAdmin || hasPermission(session, 'VIEW_STAMP_HISTORY'),
      signatory: callerSignatory
        ? {
            id: callerSignatory.id,
            status: callerSignatory.status,
            designationTitle: callerSignatory.designationTitle,
            canReview: callerSignatory.canReview,
            canApprove: callerSignatory.canApprove,
            canStamp: callerSignatory.canStamp,
            allowedCategoryCodes: parseJsonStringArray(
              callerSignatory.allowedCategoryCodesJson
            ),
            allowedStampIds: parseJsonStringArray(callerSignatory.allowedStampIdsJson),
          }
        : null,
    },
    stamps: enrichedStamps,
    signatories: signatories.map((s) => ({
      id: s.id,
      staffId: s.staffId,
      designationTitle: s.designationTitle,
      departmentLabel: s.departmentLabel,
      hasSignature: Boolean(s.signatureStorageKey),
      signatureUrl: s.signatureStorageKey
        ? `/api/authority-stamps/signatories/${s.id}/signature`
        : null,
      canReview: s.canReview,
      canApprove: s.canApprove,
      canStamp: s.canStamp,
      allowedCategoryCodes: parseJsonStringArray(s.allowedCategoryCodesJson),
      allowedStampIds: parseJsonStringArray(s.allowedStampIdsJson),
      status: s.status,
      revokedAt: s.revokedAt ? s.revokedAt.toISOString() : null,
      revokeReason: s.revokeReason,
      staff: s.staff,
    })),
    categories,
    documents: enrichedDocuments,
    events: events.map((e) => ({
      id: e.id,
      eventType: e.eventType,
      documentRef: e.documentRef,
      categoryCode: e.categoryCode,
      previousStatus: e.previousStatus,
      newStatus: e.newStatus,
      actorName: e.actorName,
      actorRole: e.actorRole,
      reason: e.reason,
      metadataJson: e.metadataJson,
      createdAt: e.createdAt.toISOString(),
    })),
    staffMembers,
  });
}
