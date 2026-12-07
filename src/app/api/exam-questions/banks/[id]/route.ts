import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiAuth } from '@/lib/session';
import { hasPermission } from '@/lib/governance';
import { getRequestIp, recordAuditLog } from '@/lib/audit';
import { verifyTeacherSubjectAccess } from '@/lib/teacher-guard';
import {
  allocateDocumentReference,
  applyStampToDocumentVersion,
  computeDocumentContentHash,
  ensureSchoolAuthoritySetup,
  getConfiguredOfficialSchoolName,
  getExamBankAuthorityMap,
  verifySignatoryAuthority,
} from '@/lib/authority-stamps';
import type { StampPlacementType } from '@/lib/stamp-svg';

const ALLOWED_STATUSES = new Set([
  'DRAFT',
  'PENDING_REVIEW',
  'APPROVED',
  'REVISION_REQUESTED',
]);

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { session, error } = await requireApiAuth(['TEACHER', 'ADMIN']);
  if (error) return error;

  const { id } = await context.params;

  const bank = await prisma.examQuestionBank.findUnique({
    where: { id },
    include: {
      term: { select: { id: true, label: true } },
      createdBy: { select: { id: true, name: true, role: true } },
      classArmSubject: {
        include: {
          classArm: { select: { id: true, label: true, schoolId: true } },
          subject: { select: { id: true, name: true, code: true } },
        },
      },
      questions: { orderBy: { order: 'asc' } },
      comments: { orderBy: { createdAt: 'asc' } },
    },
  });

  if (!bank || bank.classArmSubject.classArm.schoolId !== session.schoolId) {
    return NextResponse.json({ error: 'Question bank not found' }, { status: 404 });
  }

  const guard = await verifyTeacherSubjectAccess(session, bank.classArmSubjectId);
  if (!guard.allowed) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const authorityMap = await getExamBankAuthorityMap(session.schoolId, [
    bank.authorityDocumentId,
  ]);
  const authorityMeta =
    bank.status === 'APPROVED' && bank.authorityDocumentId
      ? authorityMap.get(bank.authorityDocumentId) ?? null
      : null;

  return NextResponse.json({ bank: { ...bank, authorityMeta } });
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { session, error } = await requireApiAuth(['TEACHER', 'ADMIN'], {
    moduleKey: 'EXAMINATIONS',
  });
  if (error) return error;

  if (session.role === 'ADMIN' && !hasPermission(session, 'MANAGE_EXAMS')) {
    return NextResponse.json(
      { error: 'Exam management permission is required for this action.' },
      { status: 403 }
    );
  }

  const { id } = await context.params;

  const existing = await prisma.examQuestionBank.findUnique({
    where: { id },
    include: {
      term: { select: { id: true, label: true } },
      classArmSubject: {
        include: {
          classArm: { select: { label: true } },
          subject: { select: { name: true, code: true } },
        },
      },
      questions: { select: { id: true, questionText: true, marks: true, order: true } },
    },
  });

  if (!existing) {
    return NextResponse.json({ error: 'Question bank not found' }, { status: 404 });
  }

  const guard = await verifyTeacherSubjectAccess(session, existing.classArmSubjectId);
  if (!guard.allowed) {
    return NextResponse.json({ error: 'Forbidden' }, { status: guard.status });
  }

  const body = await request.json();
  const status =
    typeof body?.status === 'string' && ALLOWED_STATUSES.has(body.status)
      ? body.status
      : undefined;
  const title = typeof body?.title === 'string' ? body.title.trim() : undefined;

  if (
    session.role === 'TEACHER' &&
    status &&
    (status === 'APPROVED' || status === 'REVISION_REQUESTED')
  ) {
    return NextResponse.json(
      { error: 'Only school administration can approve or request revisions on question banks.' },
      { status: 403 }
    );
  }

  let linkedAuthorityDocumentId = existing.authorityDocumentId ?? null;

  if (status === 'APPROVED') {
    await ensureSchoolAuthoritySetup(session.schoolId, {
      id: session.userId,
      name: session.name,
      role: session.role,
    });

    const examCategory = await prisma.documentAuthorityCategory.findUnique({
      where: { schoolId_code: { schoolId: session.schoolId, code: 'EXAM_PAPER' } },
    });

    const sigCheck = await verifySignatoryAuthority({
      schoolId: session.schoolId,
      staffId: session.userId,
      action: 'APPROVE',
      categoryCode: 'EXAM_PAPER',
      stampId: examCategory?.defaultStampId ?? null,
    });
    if (!sigCheck.allowed || !sigCheck.signatory) {
      return NextResponse.json(
        {
          error:
            sigCheck.reason ||
            'Forbidden: Authorised Examination signatory rights are required to approve & stamp examination papers.',
        },
        { status: 403 }
      );
    }

    if (
      examCategory &&
      !examCategory.allowGeneratorSelfApprove &&
      existing.createdById === session.userId
    ) {
      return NextResponse.json(
        {
          error:
            'Forbidden: Separation of duties prevents approving an examination sheet you generated yourself.',
        },
        { status: 403 }
      );
    }

    const schoolInfo = await getConfiguredOfficialSchoolName(session.schoolId);
    const deptLabel = examCategory?.defaultDepartmentLabel || 'Examination Office';
    const paperTitle = `${title || existing.title} — ${existing.classArmSubject.classArm.label} ${existing.classArmSubject.subject.name}`;
    const examPayloadJson = JSON.stringify({
      questionBankId: existing.id,
      subject: existing.classArmSubject.subject.name,
      classArm: existing.classArmSubject.classArm.label,
      term: existing.term.label,
      totalMarks: existing.totalMarks,
      durationMinutes: existing.durationMinutes,
      questionCount: existing.questions.length,
    });

    const existingDoc = linkedAuthorityDocumentId
      ? await prisma.authorityDocument.findFirst({
          where: { id: linkedAuthorityDocumentId, schoolId: session.schoolId },
          include: { versions: { orderBy: { versionNumber: 'desc' }, take: 1 } },
        })
      : await prisma.authorityDocument.findFirst({
          where: {
            schoolId: session.schoolId,
            sourceModule: 'EXAM_BANK',
            sourceEntityId: existing.id,
          },
          include: { versions: { orderBy: { versionNumber: 'desc' }, take: 1 } },
        });

    let docId: string;
    let versionId: string;
    const now = new Date();

    if (!existingDoc) {
      const docRef = await allocateDocumentReference(session.schoolId, schoolInfo.schoolCode);
      const contentHash = computeDocumentContentHash({
        schoolId: session.schoolId,
        documentRef: docRef,
        categoryCode: 'EXAM_PAPER',
        issuingDepartment: deptLabel,
        versionNumber: 1,
        title: paperTitle,
        recipientLabel: `${existing.classArmSubject.classArm.label} Examination Candidates`,
        officialSchoolNameSnapshot: schoolInfo.officialSchoolName,
        payloadJson: examPayloadJson,
      });

      const createdDoc = await prisma.authorityDocument.create({
        data: {
          schoolId: session.schoolId,
          documentRef: docRef,
          categoryCode: 'EXAM_PAPER',
          issuingDepartment: deptLabel,
          sourceModule: 'EXAM_BANK',
          sourceEntityId: existing.id,
          title: paperTitle,
          recipientLabel: `${existing.classArmSubject.classArm.label} Examination Candidates`,
          isConfidential: true,
          currentVersionNumber: 1,
          status: 'APPROVED',
          createdById: existing.createdById,
          createdByName: session.name,
          versions: {
            create: {
              versionNumber: 1,
              status: 'APPROVED',
              officialSchoolNameSnapshot: schoolInfo.officialSchoolName,
              payloadJson: examPayloadJson,
              contentHash,
              stampId: examCategory?.defaultStampId ?? null,
              stampPlacement: examCategory?.defaultPlacement ?? 'TOP_RIGHT',
              generatedById: existing.createdById,
              generatedByName: 'Subject Teacher',
              approvedById: session.userId,
              approvedByName: session.name,
              approvedAt: now,
              signatoryId: sigCheck.signatory.id,
              signatoryNameSnapshot: session.name,
              signatoryTitleSnapshot: sigCheck.signatory.designationTitle,
            },
          },
        },
        include: { versions: { take: 1 } },
      });
      docId = createdDoc.id;
      versionId = createdDoc.versions[0].id;
    } else {
      docId = existingDoc.id;
      const prevVer = existingDoc.versions[0];
      const nextNum = (prevVer?.versionNumber ?? existingDoc.currentVersionNumber) + 1;
      const contentHash = computeDocumentContentHash({
        schoolId: session.schoolId,
        documentRef: existingDoc.documentRef,
        categoryCode: 'EXAM_PAPER',
        issuingDepartment: deptLabel,
        versionNumber: nextNum,
        title: paperTitle,
        recipientLabel: `${existing.classArmSubject.classArm.label} Examination Candidates`,
        officialSchoolNameSnapshot: schoolInfo.officialSchoolName,
        payloadJson: examPayloadJson,
      });

      const createdVer = await prisma.authorityDocumentVersion.create({
        data: {
          documentId: docId,
          versionNumber: nextNum,
          status: 'APPROVED',
          supersedesVersionId: prevVer?.id ?? null,
          officialSchoolNameSnapshot: schoolInfo.officialSchoolName,
          payloadJson: examPayloadJson,
          contentHash,
          stampId: examCategory?.defaultStampId ?? null,
          stampPlacement: examCategory?.defaultPlacement ?? 'TOP_RIGHT',
          generatedById: existing.createdById,
          generatedByName: 'Subject Teacher',
          approvedById: session.userId,
          approvedByName: session.name,
          approvedAt: now,
          signatoryId: sigCheck.signatory.id,
          signatoryNameSnapshot: session.name,
          signatoryTitleSnapshot: sigCheck.signatory.designationTitle,
        },
      });
      versionId = createdVer.id;
    }

    linkedAuthorityDocumentId = docId;

    if (
      sigCheck.signatory.canStamp &&
      examCategory?.requiresStamp !== false &&
      examCategory?.autoStampOnApprove !== false
    ) {
      await applyStampToDocumentVersion({
        schoolId: session.schoolId,
        documentId: docId,
        versionId,
        stampId: examCategory?.defaultStampId ?? null,
        placement: (examCategory?.defaultPlacement as StampPlacementType) || 'TOP_RIGHT',
        signatory: {
          id: sigCheck.signatory.id,
          staffId: sigCheck.signatory.staffId,
          staffName: session.name,
          designationTitle: sigCheck.signatory.designationTitle,
        },
        actor: { id: session.userId, name: session.name, role: session.role },
        markApprovedAlso: true,
        ipAddress: getRequestIp(request),
      });
    }
  } else if (status === 'REVISION_REQUESTED' && linkedAuthorityDocumentId) {
    // Returning an exam paper for revision revokes any prior stamped version until re-approved
    await prisma.authorityDocumentVersion.updateMany({
      where: {
        documentId: linkedAuthorityDocumentId,
        status: { in: ['STAMPED', 'APPROVED'] },
      },
      data: {
        status: 'REVOKED',
        revokedById: session.userId,
        revokedByName: session.name,
        revokedAt: new Date(),
        revocationReason: 'Exam paper returned for revision',
      },
    });
    await prisma.authorityDocument.update({
      where: { id: linkedAuthorityDocumentId },
      data: { status: 'REVOKED' },
    });
  }

  const updated = await prisma.examQuestionBank.update({
    where: { id },
    data: {
      ...(status ? { status } : {}),
      ...(title ? { title } : {}),
      ...(linkedAuthorityDocumentId !== existing.authorityDocumentId
        ? { authorityDocumentId: linkedAuthorityDocumentId }
        : {}),
    },
    include: {
      term: { select: { id: true, label: true } },
      createdBy: { select: { id: true, name: true, role: true } },
      classArmSubject: {
        include: {
          classArm: { select: { id: true, label: true } },
          subject: { select: { id: true, name: true, code: true } },
        },
      },
      questions: { orderBy: { order: 'asc' } },
      comments: { orderBy: { createdAt: 'asc' } },
    },
  });

  if (status && status !== existing.status) {
    await recordAuditLog({
      schoolId: session.schoolId,
      actorId: session.userId,
      actorName: session.name,
      actorRole: session.role,
      action:
        status === 'APPROVED'
          ? 'EXAM_BANK_APPROVE'
          : status === 'REVISION_REQUESTED'
            ? 'EXAM_BANK_REVISION'
            : 'EXAM_BANK_STATUS_UPDATE',
      targetType: 'ExamQuestionBank',
      targetId: updated.id,
      summary: `Set exam bank "${updated.title}" status to ${status}`,
      ipAddress: getRequestIp(request),
    });
  }

  const authorityMap = await getExamBankAuthorityMap(session.schoolId, [
    updated.authorityDocumentId,
  ]);
  const authorityMeta =
    updated.status === 'APPROVED' && updated.authorityDocumentId
      ? authorityMap.get(updated.authorityDocumentId) ?? null
      : null;

  return NextResponse.json({ bank: { ...updated, authorityMeta } });
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { session, error } = await requireApiAuth(['TEACHER', 'ADMIN'], {
    moduleKey: 'EXAMINATIONS',
  });
  if (error) return error;

  if (session.role === 'ADMIN' && !hasPermission(session, 'MANAGE_EXAMS')) {
    return NextResponse.json(
      { error: 'Exam management permission is required for this action.' },
      { status: 403 }
    );
  }

  const { id } = await context.params;

  const existing = await prisma.examQuestionBank.findUnique({
    where: { id },
    select: { id: true, title: true, classArmSubjectId: true },
  });

  if (!existing) {
    return NextResponse.json({ error: 'Question bank not found' }, { status: 404 });
  }

  const guard = await verifyTeacherSubjectAccess(session, existing.classArmSubjectId);
  if (!guard.allowed) {
    return NextResponse.json({ error: 'Forbidden' }, { status: guard.status });
  }

  await prisma.examQuestionBank.delete({ where: { id } });
  await recordAuditLog({
    schoolId: session.schoolId,
    actorId: session.userId,
    actorName: session.name,
    actorRole: session.role,
    action: 'EXAM_BANK_DELETE',
    targetType: 'ExamQuestionBank',
    targetId: existing.id,
    summary: `Deleted exam question bank "${existing.title}"`,
    ipAddress: getRequestIp(request),
  });
  return NextResponse.json({ ok: true });
}
