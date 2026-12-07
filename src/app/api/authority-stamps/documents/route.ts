import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiAuth } from '@/lib/session';
import { hasPermission } from '@/lib/governance';
import { getRequestIp } from '@/lib/audit';
import { logServerError } from '@/lib/logger';
import {
  allocateDocumentReference,
  computeDocumentContentHash,
  ensureSchoolAuthoritySetup,
  getConfiguredOfficialSchoolName,
  recordAuthorityEvent,
} from '@/lib/authority-stamps';
import { STAMP_PLACEMENT_LABELS } from '@/lib/stamp-svg';

export async function GET(request: NextRequest) {
  const { session, error } = await requireApiAuth(['ADMIN'], {
    moduleKey: 'AUTHORITY_STAMPS',
  });
  if (error) return error;

  const canRead =
    session.isSuperAdmin ||
    hasPermission(session, 'MANAGE_AUTHORITY_STAMPS') ||
    hasPermission(session, 'ISSUE_OFFICIAL_DOCUMENTS') ||
    hasPermission(session, 'REVIEW_OFFICIAL_DOCUMENTS') ||
    hasPermission(session, 'APPROVE_OFFICIAL_DOCUMENTS') ||
    hasPermission(session, 'VIEW_STAMP_HISTORY');
  if (!canRead) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const status = searchParams.get('status')?.trim().toUpperCase() || undefined;
  const categoryCode = searchParams.get('categoryCode')?.trim().toUpperCase() || undefined;
  const canManageExams =
    session.isSuperAdmin || hasPermission(session, 'MANAGE_EXAMS');

  const documents = await prisma.authorityDocument.findMany({
    where: {
      schoolId: session.schoolId,
      ...(status ? { status } : {}),
      ...(categoryCode ? { categoryCode } : {}),
    },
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
  });

  return NextResponse.json({
    documents: documents.map((d) => ({
      ...d,
      versions: d.versions.map((v) => ({
        ...v,
        payloadJson: d.isConfidential && !canManageExams ? '{}' : v.payloadJson,
      })),
    })),
  });
}

export async function POST(request: NextRequest) {
  const { session, error } = await requireApiAuth(['ADMIN'], {
    moduleKey: 'AUTHORITY_STAMPS',
  });
  if (error) return error;

  const canIssue =
    session.isSuperAdmin ||
    hasPermission(session, 'ISSUE_OFFICIAL_DOCUMENTS') ||
    hasPermission(session, 'MANAGE_AUTHORITY_STAMPS');
  if (!canIssue) {
    return NextResponse.json(
      { error: 'Forbidden: ISSUE_OFFICIAL_DOCUMENTS permission required to draft documents.' },
      { status: 403 }
    );
  }

  try {
    await ensureSchoolAuthoritySetup(session.schoolId, {
      id: session.userId,
      name: session.name,
      role: session.role,
    });

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'Invalid document payload.' }, { status: 400 });
    }

    const categoryCode =
      typeof body.categoryCode === 'string' && body.categoryCode.trim()
        ? body.categoryCode.trim().toUpperCase()
        : 'OFFICIAL_LETTER';
    const title = typeof body.title === 'string' ? body.title.trim().slice(0, 160) : '';
    const recipientLabel =
      typeof body.recipientLabel === 'string'
        ? body.recipientLabel.trim().slice(0, 140) || null
        : null;
    const issuingDepartment =
      typeof body.issuingDepartment === 'string' && body.issuingDepartment.trim()
        ? body.issuingDepartment.trim().slice(0, 100)
        : '';
    const sourceModule =
      typeof body.sourceModule === 'string' && body.sourceModule.trim()
        ? body.sourceModule.trim().toUpperCase()
        : categoryCode === 'CERTIFICATE'
          ? 'CERTIFICATE'
          : 'OFFICIAL_LETTER';
    const submitImmediately = body.submitImmediately === true;
    const payloadObj =
      body.payload && typeof body.payload === 'object' && !Array.isArray(body.payload)
        ? body.payload
        : {
            bodyText: typeof body.bodyText === 'string' ? body.bodyText.trim().slice(0, 4000) : '',
            referenceNote:
              typeof body.referenceNote === 'string' ? body.referenceNote.trim().slice(0, 240) : '',
          };

    if (!title) {
      return NextResponse.json({ error: 'Document title is required.' }, { status: 400 });
    }

    const [schoolInfo, category] = await Promise.all([
      getConfiguredOfficialSchoolName(session.schoolId),
      prisma.documentAuthorityCategory.findUnique({
        where: { schoolId_code: { schoolId: session.schoolId, code: categoryCode } },
      }),
    ]);

    if (!category || !category.active) {
      return NextResponse.json(
        { error: `Document category "${categoryCode}" is not configured or active.` },
        { status: 400 }
      );
    }

    const requestedStampId =
      typeof body.stampId === 'string' && body.stampId.trim()
        ? body.stampId.trim()
        : category.defaultStampId;

    const requestedPlacement =
      typeof body.stampPlacement === 'string' &&
      body.stampPlacement in STAMP_PLACEMENT_LABELS
        ? body.stampPlacement
        : category.defaultPlacement;

    const initialStatus = submitImmediately
      ? category.requireReview
        ? 'PENDING_REVIEW'
        : 'PENDING_APPROVAL'
      : 'DRAFT';

    const documentRef = await allocateDocumentReference(
      session.schoolId,
      schoolInfo.schoolCode
    );
    const payloadJson = JSON.stringify(payloadObj);
    const deptLabel = issuingDepartment || category.defaultDepartmentLabel;

    const contentHash = computeDocumentContentHash({
      schoolId: session.schoolId,
      documentRef,
      categoryCode: category.code,
      issuingDepartment: deptLabel,
      versionNumber: 1,
      title,
      recipientLabel,
      officialSchoolNameSnapshot: schoolInfo.officialSchoolName,
      payloadJson,
    });

    const created = await prisma.$transaction(async (tx) => {
      const doc = await tx.authorityDocument.create({
        data: {
          schoolId: session.schoolId,
          documentRef,
          categoryCode: category.code,
          issuingDepartment: deptLabel,
          sourceModule,
          sourceEntityId:
            typeof body.sourceEntityId === 'string' ? body.sourceEntityId.trim() || null : null,
          title,
          recipientLabel,
          isConfidential: category.isConfidential,
          currentVersionNumber: 1,
          status: initialStatus,
          createdById: session.userId,
          createdByName: session.name,
        },
      });

      const ver = await tx.authorityDocumentVersion.create({
        data: {
          documentId: doc.id,
          versionNumber: 1,
          status: initialStatus,
          officialSchoolNameSnapshot: schoolInfo.officialSchoolName,
          payloadJson,
          contentHash,
          stampId: requestedStampId ?? null,
          stampPlacement: requestedPlacement,
          generatedById: session.userId,
          generatedByName: session.name,
        },
      });

      return { doc, ver };
    });

    await recordAuthorityEvent({
      schoolId: session.schoolId,
      documentId: created.doc.id,
      versionId: created.ver.id,
      stampId: requestedStampId ?? null,
      eventType: submitImmediately ? 'DOCUMENT_SUBMITTED' : 'DOCUMENT_DRAFT_CREATED',
      documentRef,
      categoryCode: category.code,
      previousStatus: null,
      newStatus: initialStatus,
      actorId: session.userId,
      actorName: session.name,
      actorRole: session.role,
      metadata: {
        title,
        versionNumber: 1,
        officialSchoolNameSnapshot: schoolInfo.officialSchoolName,
      },
      ipAddress: getRequestIp(request),
    });

    return NextResponse.json(
      {
        ok: true,
        document: created.doc,
        version: created.ver,
      },
      { status: 201 }
    );
  } catch (err) {
    logServerError('[POST /api/authority-stamps/documents]', err);
    return NextResponse.json({ error: 'Failed to create official document.' }, { status: 500 });
  }
}
