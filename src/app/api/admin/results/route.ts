import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiAuth } from '@/lib/session';
import { buildResultSnapshot, validateScores, type ReportCardAuthorityMeta } from '@/lib/grading';
import { getRequestIp, recordAuditLog } from '@/lib/audit';
import { logServerError } from '@/lib/logger';
import {
  allocateDocumentReference,
  applyStampToDocumentVersion,
  computeDocumentContentHash,
  ensureSchoolAuthoritySetup,
  getConfiguredOfficialSchoolName,
  verifySignatoryAuthority,
} from '@/lib/authority-stamps';
import type { StampPlacementType } from '@/lib/stamp-svg';

export async function GET(request: NextRequest) {
  const { session, error } = await requireApiAuth(['ADMIN'], {
    permission: 'MANAGE_RESULTS',
    moduleKey: 'RESULTS',
  });
  if (error) return error;

  const { searchParams } = new URL(request.url);
  const termId = searchParams.get('termId') || undefined;
  const classArmId = searchParams.get('classArmId') || undefined;

  const results = await prisma.result.findMany({
    where: {
      student: {
        schoolId: session.schoolId,
        ...(classArmId ? { classArmId } : {}),
      },
      ...(termId ? { termId } : {}),
    },
    include: {
      student: {
        select: {
          id: true,
          firstName: true,
          lastName: true,
          regNumber: true,
          isBoarder: true,
          classArm: { select: { id: true, label: true } },
        },
      },
      classArmSubject: {
        include: {
          subject: { select: { id: true, name: true, code: true } },
          classArm: { select: { id: true, label: true } },
        },
      },
      term: {
        include: {
          session: { select: { id: true, label: true } },
        },
      },
    },
    orderBy: [{ publishedAt: 'desc' }],
  });

  return NextResponse.json({ results });
}

export async function POST(request: NextRequest) {
  const { session, error } = await requireApiAuth(['ADMIN'], {
    permission: 'MANAGE_RESULTS',
    moduleKey: 'RESULTS',
  });
  if (error) return error;

  try {
    const body = await request.json();
    const action = typeof body?.action === 'string' ? body.action.trim().toUpperCase() : 'PUBLISH';
    const resultIds: string[] = Array.isArray(body?.resultIds)
      ? body.resultIds.filter((id: unknown): id is string => typeof id === 'string')
      : [];
    const termId = typeof body?.termId === 'string' ? body.termId : undefined;
    const classArmId = typeof body?.classArmId === 'string' ? body.classArmId : undefined;

    if (action === 'UNPUBLISH') {
      const targetToUnpublish = await prisma.result.findMany({
        where: {
          student: {
            schoolId: session.schoolId,
            ...(classArmId ? { classArmId } : {}),
          },
          ...(resultIds.length > 0 ? { id: { in: resultIds } } : {}),
          ...(termId ? { termId } : {}),
          publishedAt: { not: null },
        },
        select: { id: true, studentId: true, termId: true },
      });

      const updated = await prisma.result.updateMany({
        where: {
          id: { in: targetToUnpublish.map((r) => r.id) },
        },
        data: {
          publishedAt: null,
          snapshotJson: null,
        },
      });

      const entityKeys = Array.from(
        new Set(targetToUnpublish.map((r) => `${r.studentId}:${r.termId}`))
      );
      if (entityKeys.length > 0) {
        const linkedDocs = await prisma.authorityDocument.findMany({
          where: {
            schoolId: session.schoolId,
            sourceModule: 'RESULT',
            sourceEntityId: { in: entityKeys },
            status: { in: ['STAMPED', 'APPROVED'] },
          },
          select: { id: true },
        });
        if (linkedDocs.length > 0) {
          const docIds = linkedDocs.map((d) => d.id);
          await prisma.authorityDocumentVersion.updateMany({
            where: { documentId: { in: docIds }, status: { in: ['STAMPED', 'APPROVED'] } },
            data: {
              status: 'REVOKED',
              revokedById: session.userId,
              revokedByName: session.name,
              revokedAt: new Date(),
              revocationReason: 'Report card unpublished back to draft by administration',
            },
          });
          await prisma.authorityDocument.updateMany({
            where: { id: { in: docIds } },
            data: { status: 'REVOKED' },
          });
        }
      }

      await recordAuditLog({
        schoolId: session.schoolId,
        actorId: session.userId,
        actorName: session.name,
        actorRole: session.role,
        action: 'RESULTS_UNPUBLISH',
        targetType: 'Result',
        targetId: termId ?? classArmId ?? null,
        summary: `Unpublished ${updated.count} report card result entries back to draft`,
        metadata: { count: updated.count, termId, classArmId },
        ipAddress: getRequestIp(request),
      });
      return NextResponse.json({ unpublishedCount: updated.count });
    }

    const school = await prisma.school.findUnique({
      where: { id: session.schoolId },
      select: { caWeight: true, examWeight: true },
    });

    const caWeight = school?.caWeight ?? 40;
    const examWeight = school?.examWeight ?? 60;

    const targetResults = await prisma.result.findMany({
      where: {
        student: {
          schoolId: session.schoolId,
          ...(classArmId ? { classArmId } : {}),
        },
        ...(resultIds.length > 0 ? { id: { in: resultIds } } : {}),
        ...(termId ? { termId } : {}),
      },
      include: {
        student: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            regNumber: true,
          },
        },
        classArmSubject: {
          include: {
            subject: { select: { id: true, name: true, code: true } },
            classArm: { select: { label: true } },
          },
        },
        term: {
          select: {
            id: true,
            label: true,
            startDate: true,
            endDate: true,
            session: { select: { label: true } },
          },
        },
      },
    });

    if (targetResults.length === 0) {
      return NextResponse.json(
        { error: 'No matching result records found to publish.' },
        { status: 404 }
      );
    }

    // Re-validate every score against current school CA/Exam weights before freezing snapshots
    for (const row of targetResults) {
      const scoreErr = validateScores(
        row.continuousScore,
        row.examScore,
        caWeight,
        examWeight
      );
      if (scoreErr) {
        return NextResponse.json(
          {
            error: `Cannot publish ${row.student.firstName} ${row.student.lastName} (${row.classArmSubject.subject.name}): ${scoreErr}. Update or adjust scores before publishing.`,
          },
          { status: 400 }
        );
      }
    }

    // Aggregate classroom attendance per (termId, studentId) in SQL so hostel roll calls never pollute classroom counts
    const termWindows = new Map<string, { startDate: Date; endDate: Date }>();
    const studentIdsByTerm = new Map<string, Set<string>>();
    for (const row of targetResults) {
      termWindows.set(row.term.id, {
        startDate: row.term.startDate,
        endDate: row.term.endDate,
      });
      const set = studentIdsByTerm.get(row.term.id) ?? new Set<string>();
      set.add(row.student.id);
      studentIdsByTerm.set(row.term.id, set);
    }

    const termAttendanceMap = new Map<
      string,
      { present: number; absent: number; late: number; totalSessions: number }
    >();

    await Promise.all(
      Array.from(termWindows.entries()).map(async ([tId, windowDates]) => {
        const sIds = Array.from(studentIdsByTerm.get(tId) ?? []);
        if (sIds.length === 0) return;

        const grouped = await prisma.attendance.groupBy({
          by: ['studentId', 'status'],
          where: {
            studentId: { in: sIds },
            classArmSubjectId: { not: null },
            date: { gte: windowDates.startDate, lte: windowDates.endDate },
          },
          _count: { _all: true },
        });

        for (const item of grouped) {
          const mapKey = `${tId}:${item.studentId}`;
          const cur = termAttendanceMap.get(mapKey) ?? {
            present: 0,
            absent: 0,
            late: 0,
            totalSessions: 0,
          };
          const count = item._count._all;
          if (item.status === 'PRESENT') cur.present += count;
          else if (item.status === 'ABSENT') cur.absent += count;
          else if (item.status === 'LATE') cur.late += count;
          cur.totalSessions += count;
          termAttendanceMap.set(mapKey, cur);
        }
      })
    );

    await ensureSchoolAuthoritySetup(session.schoolId, {
      id: session.userId,
      name: session.name,
      role: session.role,
    });

    const [schoolInfo, reportCategory] = await Promise.all([
      getConfiguredOfficialSchoolName(session.schoolId),
      prisma.documentAuthorityCategory.findUnique({
        where: { schoolId_code: { schoolId: session.schoolId, code: 'REPORT_CARD' } },
      }),
    ]);

    let signatoryInfo: {
      id: string;
      staffId: string;
      designationTitle: string;
      canStamp: boolean;
    } | null = null;

    if (!reportCategory || reportCategory.requireApproval) {
      const sigCheck = await verifySignatoryAuthority({
        schoolId: session.schoolId,
        staffId: session.userId,
        action: 'APPROVE',
        categoryCode: 'REPORT_CARD',
        stampId: reportCategory?.defaultStampId ?? null,
      });
      if (!sigCheck.allowed || !sigCheck.signatory) {
        return NextResponse.json(
          {
            error:
              sigCheck.reason ||
              'Forbidden: Authorised signatory permission is required to publish and stamp official report cards.',
          },
          { status: 403 }
        );
      }
      signatoryInfo = {
        id: sigCheck.signatory.id,
        staffId: sigCheck.signatory.staffId,
        designationTitle: sigCheck.signatory.designationTitle,
        canStamp: sigCheck.signatory.canStamp,
      };
    }

    const publishedAt = new Date();
    const ipAddress = getRequestIp(request);

    // Group results by (studentId, termId) to issue/supersede one stamped Report Card AuthorityDocument per ward per term
    const resultsByStudentTerm = new Map<string, typeof targetResults>();
    for (const row of targetResults) {
      const k = `${row.student.id}:${row.term.id}`;
      const list = resultsByStudentTerm.get(k) ?? [];
      list.push(row);
      resultsByStudentTerm.set(k, list);
    }

    const authorityMetaByKey = new Map<string, ReportCardAuthorityMeta | null>();

    for (const [studentTermKey, rows] of Array.from(resultsByStudentTerm.entries())) {
      const firstRow = rows[0];
      if (!firstRow) continue;

      const summaryPayload = JSON.stringify({
        studentId: firstRow.student.id,
        regNumber: firstRow.student.regNumber,
        termId: firstRow.term.id,
        termLabel: firstRow.term.label,
        sessionLabel: firstRow.term.session.label,
        subjects: rows
          .map((r) => ({
            subjectId: r.classArmSubject.subject.id,
            ca: r.continuousScore,
            exam: r.examScore,
          }))
          .sort((a, b) => a.subjectId.localeCompare(b.subjectId)),
        publishedAt: publishedAt.toISOString(),
      });

      const title = `Academic Report Card — ${firstRow.student.firstName} ${firstRow.student.lastName} (${firstRow.term.label} ${firstRow.term.session.label})`;
      const recipientLabel = `${firstRow.student.firstName} ${firstRow.student.lastName} (${firstRow.student.regNumber})`;
      const deptLabel =
        reportCategory?.defaultDepartmentLabel || 'Academic Records Office';

      const existingDoc = await prisma.authorityDocument.findFirst({
        where: {
          schoolId: session.schoolId,
          sourceModule: 'RESULT',
          sourceEntityId: studentTermKey,
        },
        include: {
          versions: { orderBy: { versionNumber: 'desc' }, take: 1 },
        },
      });

      let docId: string;
      let docRef: string;
      let versionId: string;
      let versionNum: number;

      if (!existingDoc) {
        docRef = await allocateDocumentReference(session.schoolId, schoolInfo.schoolCode);
        versionNum = 1;
        const contentHash = computeDocumentContentHash({
          schoolId: session.schoolId,
          documentRef: docRef,
          categoryCode: 'REPORT_CARD',
          issuingDepartment: deptLabel,
          versionNumber: 1,
          title,
          recipientLabel,
          officialSchoolNameSnapshot: schoolInfo.officialSchoolName,
          payloadJson: summaryPayload,
        });

        const createdDoc = await prisma.authorityDocument.create({
          data: {
            schoolId: session.schoolId,
            documentRef: docRef,
            categoryCode: 'REPORT_CARD',
            issuingDepartment: deptLabel,
            sourceModule: 'RESULT',
            sourceEntityId: studentTermKey,
            title,
            recipientLabel,
            isConfidential: false,
            currentVersionNumber: 1,
            status: 'APPROVED',
            createdById: session.userId,
            createdByName: session.name,
            versions: {
              create: {
                versionNumber: 1,
                status: 'APPROVED',
                officialSchoolNameSnapshot: schoolInfo.officialSchoolName,
                payloadJson: summaryPayload,
                contentHash,
                stampId: reportCategory?.defaultStampId ?? null,
                stampPlacement: reportCategory?.defaultPlacement ?? 'SIGNATURE_AREA',
                generatedById: session.userId,
                generatedByName: session.name,
                approvedById: session.userId,
                approvedByName: session.name,
                approvedAt: publishedAt,
                signatoryId: signatoryInfo?.id ?? null,
                signatoryNameSnapshot: session.name,
                signatoryTitleSnapshot:
                  signatoryInfo?.designationTitle || 'Authorised Academic Signatory',
              },
            },
          },
          include: { versions: { take: 1 } },
        });
        docId = createdDoc.id;
        versionId = createdDoc.versions[0].id;
      } else {
        docId = existingDoc.id;
        docRef = existingDoc.documentRef;
        const prevLatest = existingDoc.versions[0];
        versionNum = (prevLatest?.versionNumber ?? existingDoc.currentVersionNumber) + 1;
        const contentHash = computeDocumentContentHash({
          schoolId: session.schoolId,
          documentRef: docRef,
          categoryCode: 'REPORT_CARD',
          issuingDepartment: deptLabel,
          versionNumber: versionNum,
          title,
          recipientLabel,
          officialSchoolNameSnapshot: schoolInfo.officialSchoolName,
          payloadJson: summaryPayload,
        });

        const newVer = await prisma.authorityDocumentVersion.create({
          data: {
            documentId: docId,
            versionNumber: versionNum,
            status: 'APPROVED',
            supersedesVersionId: prevLatest?.id ?? null,
            officialSchoolNameSnapshot: schoolInfo.officialSchoolName,
            payloadJson: summaryPayload,
            contentHash,
            stampId: reportCategory?.defaultStampId ?? null,
            stampPlacement: reportCategory?.defaultPlacement ?? 'SIGNATURE_AREA',
            generatedById: session.userId,
            generatedByName: session.name,
            approvedById: session.userId,
            approvedByName: session.name,
            approvedAt: publishedAt,
            signatoryId: signatoryInfo?.id ?? null,
            signatoryNameSnapshot: session.name,
            signatoryTitleSnapshot:
              signatoryInfo?.designationTitle || 'Authorised Academic Signatory',
          },
        });
        versionId = newVer.id;
      }

      if (
        signatoryInfo &&
        signatoryInfo.canStamp &&
        reportCategory?.requiresStamp !== false &&
        reportCategory?.autoStampOnApprove !== false
      ) {
        const stamped = await applyStampToDocumentVersion({
          schoolId: session.schoolId,
          documentId: docId,
          versionId,
          stampId: reportCategory?.defaultStampId ?? null,
          placement: (reportCategory?.defaultPlacement as StampPlacementType) || 'SIGNATURE_AREA',
          signatory: {
            id: signatoryInfo.id,
            staffId: signatoryInfo.staffId,
            staffName: session.name,
            designationTitle: signatoryInfo.designationTitle,
          },
          actor: { id: session.userId, name: session.name, role: session.role },
          markApprovedAlso: true,
          ipAddress,
        });

        authorityMetaByKey.set(studentTermKey, {
          documentRef: stamped.documentRef,
          versionNumber: versionNum,
          verificationCode: stamped.verificationCode,
          qrSvg: stamped.qrSvg,
          officialSchoolName: schoolInfo.officialSchoolName,
          signatoryName: session.name,
          signatoryTitle: signatoryInfo.designationTitle,
          signatoryId: signatoryInfo.id,
          approvedAt: publishedAt.toISOString(),
          stampSnapshot: stamped.renderedStamp as unknown as Record<string, unknown>,
        });
      } else {
        authorityMetaByKey.set(studentTermKey, {
          documentRef: docRef,
          versionNumber: versionNum,
          verificationCode: '',
          qrSvg: null,
          officialSchoolName: schoolInfo.officialSchoolName,
          signatoryName: session.name,
          signatoryTitle:
            signatoryInfo?.designationTitle || 'Authorised Academic Signatory',
          signatoryId: signatoryInfo?.id ?? null,
          approvedAt: publishedAt.toISOString(),
          stampSnapshot: null,
        });
      }
    }

    const updates = targetResults.map((row) => {
      const studentTermKey = `${row.student.id}:${row.term.id}`;
      const attSummary = termAttendanceMap.get(`${row.term.id}:${row.student.id}`) ?? {
        present: 0,
        absent: 0,
        late: 0,
        totalSessions: 0,
      };

      const snapshot = buildResultSnapshot({
        subjectId: row.classArmSubject.subject.id,
        subjectName: row.classArmSubject.subject.name,
        subjectCode: row.classArmSubject.subject.code,
        classArmLabel: row.classArmSubject.classArm.label,
        termLabel: row.term.label,
        sessionLabel: row.term.session.label,
        continuousScore: row.continuousScore,
        examScore: row.examScore,
        caWeight,
        examWeight,
        teacherComment: row.teacherComment,
        attendanceSummary: attSummary,
        publishedAt,
        authorityStamp: authorityMetaByKey.get(studentTermKey) ?? null,
      });

      return prisma.result.update({
        where: { id: row.id },
        data: {
          publishedAt,
          snapshotJson: JSON.stringify(snapshot),
        },
      });
    });

    await prisma.$transaction(updates);

    await recordAuditLog({
      schoolId: session.schoolId,
      actorId: session.userId,
      actorName: session.name,
      actorRole: session.role,
      action: 'RESULTS_PUBLISH',
      targetType: 'Result',
      targetId: termId ?? classArmId ?? null,
      summary: `Published ${updates.length} frozen report card snapshot(s)`,
      metadata: { count: updates.length, termId, classArmId },
      ipAddress: getRequestIp(request),
    });

    return NextResponse.json({
      publishedCount: updates.length,
      publishedAt: publishedAt.toISOString(),
    });
  } catch (err) {
    logServerError('POST /api/admin/results', err);
    return NextResponse.json({ error: 'Failed to publish results' }, { status: 500 });
  }
}
