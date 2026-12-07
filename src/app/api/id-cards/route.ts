import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiAuth } from '@/lib/session';
import { getRequestIp, recordAuditLog } from '@/lib/audit';
import { generateOpaqueQrToken, renderQrSvg, unsealQrToken } from '@/lib/qr-tokens';
import {
  getConfiguredOfficialSchoolName,
  resolveStampVisualForCategory,
  type RenderedStampSnapshot,
} from '@/lib/authority-stamps';
import {
  allocateCardNumbers,
  deriveStaffIdentifier,
  ensureDefaultIdCardTemplates,
  parseClassFromArmLabel,
  recordIdCardEvent,
  SAFE_ID_CARD_SELECT,
  serializeIdCardTemplate,
} from '@/lib/id-cards';

const VALID_INITIAL_STATUSES = new Set(['DRAFT', 'GENERATED', 'ACTIVE']);

interface BatchItemReport {
  holderId: string;
  holderName: string;
  identifier: string;
  groupLabel: string;
  outcome: 'GENERATED' | 'SKIPPED' | 'MISSING_INFO' | 'ERROR';
  missingPhoto: boolean;
  warnings: string[];
  reason: string;
  cardNumber?: string;
  cardId?: string;
}

export async function GET(request: NextRequest) {
  const { session, error } = await requireApiAuth(['ADMIN'], {
    permission: 'MANAGE_ID_CARDS',
    moduleKey: 'ID_CARDS',
  });
  if (error) return error;

  const { searchParams } = new URL(request.url);
  const holderType = searchParams.get('holderType')?.trim().toUpperCase() || undefined;
  const statusParam = searchParams.get('status')?.trim().toUpperCase() || undefined;
  const classArmId = searchParams.get('classArmId')?.trim() || undefined;
  const departmentId = searchParams.get('departmentId')?.trim() || undefined;
  const sessionId = searchParams.get('sessionId')?.trim() || undefined;
  const search = searchParams.get('search')?.trim() || undefined;
  const withQr = searchParams.get('withQr') !== '0';

  const now = new Date();
  await prisma.idCard.updateMany({
    where: {
      schoolId: session.schoolId,
      status: { in: ['ACTIVE', 'GENERATED'] },
      expiresAt: { lt: now },
    },
    data: { status: 'EXPIRED' },
  });

  const schoolMeta = await prisma.school.findUnique({
    where: { id: session.schoolId },
    select: {
      id: true,
      name: true,
      code: true,
      address: true,
      logoStorageKey: true,
      idCardDefaultValidityDays: true,
      autoDeactivateCardsOnExit: true,
    },
  });
  if (!schoolMeta) {
    return NextResponse.json({ error: 'School not found' }, { status: 404 });
  }

  const schoolInfo = await getConfiguredOfficialSchoolName(session.schoolId);
  await ensureDefaultIdCardTemplates(session.schoolId, schoolInfo.officialSchoolName);

  const [
    cards,
    templates,
    batches,
    historyEvents,
    sessions,
    students,
    staffMembers,
    classArms,
    departments,
    activeAuthorityStamps,
    defaultStudentSeal,
    defaultStaffSeal,
  ] = await Promise.all([
    prisma.idCard.findMany({
      where: {
        schoolId: session.schoolId,
        ...(holderType === 'STUDENT' || holderType === 'STAFF' ? { holderType } : {}),
        ...(statusParam ? { status: statusParam } : {}),
        ...(classArmId ? { student: { classArmId } } : {}),
        ...(departmentId ? { staff: { departmentId } } : {}),
        ...(sessionId ? { sessionId } : {}),
        ...(search
          ? {
              OR: [
                { cardNumber: { contains: search, mode: 'insensitive' } },
                { student: { firstName: { contains: search, mode: 'insensitive' } } },
                { student: { lastName: { contains: search, mode: 'insensitive' } } },
                { student: { regNumber: { contains: search, mode: 'insensitive' } } },
                { staff: { name: { contains: search, mode: 'insensitive' } } },
                { staff: { email: { contains: search, mode: 'insensitive' } } },
                { staff: { staffCode: { contains: search, mode: 'insensitive' } } },
              ],
            }
          : {}),
      },
      include: {
        session: { select: { id: true, label: true } },
        template: { select: { id: true, name: true } },
        replacedFromCard: { select: { id: true, cardNumber: true, status: true } },
        replacementCards: {
          select: { id: true, cardNumber: true, status: true, issuedAt: true },
          orderBy: { issuedAt: 'desc' },
          take: 5,
        },
        events: {
          orderBy: { createdAt: 'desc' },
          take: 15,
          select: {
            id: true,
            eventType: true,
            reason: true,
            actorName: true,
            createdAt: true,
          },
        },
        student: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            regNumber: true,
            isBoarder: true,
            status: true,
            classArmId: true,
            classArm: { select: { id: true, label: true } },
            hostelAssignment: { select: { house: { select: { name: true } } } },
          },
        },
        staff: {
          select: {
            id: true,
            name: true,
            email: true,
            staffCode: true,
            role: true,
            staffType: true,
            jobTitle: true,
            active: true,
            departmentId: true,
            department: { select: { id: true, name: true } },
          },
        },
        issuedBy: { select: { id: true, name: true } },
        revokedBy: { select: { id: true, name: true } },
        suspendedBy: { select: { id: true, name: true } },
      },
      orderBy: [{ createdAt: 'desc' }],
      take: 400,
    }),
    prisma.idCardTemplate.findMany({
      where: { schoolId: session.schoolId },
      orderBy: [{ holderType: 'asc' }, { isDefault: 'desc' }, { updatedAt: 'desc' }],
    }),
    prisma.idCardGenerationBatch.findMany({
      where: { schoolId: session.schoolId },
      include: { createdBy: { select: { id: true, name: true } } },
      orderBy: { createdAt: 'desc' },
      take: 40,
    }),
    prisma.idCardEvent.findMany({
      where: { schoolId: session.schoolId },
      include: {
        card: {
          select: {
            cardNumber: true,
            holderType: true,
            student: { select: { firstName: true, lastName: true, regNumber: true } },
            staff: { select: { name: true } },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    }),
    prisma.academicSession.findMany({
      where: { schoolId: session.schoolId },
      select: { id: true, label: true },
      orderBy: { label: 'desc' },
    }),
    prisma.student.findMany({
      where: { schoolId: session.schoolId },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        regNumber: true,
        status: true,
        isBoarder: true,
        classArmId: true,
        classArm: { select: { id: true, label: true } },
        idCards: {
          orderBy: { issuedAt: 'desc' },
          take: 5,
          select: { id: true, status: true, cardNumber: true, photoStorageKey: true },
        },
      },
      orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
    }),
    prisma.staff.findMany({
      where: { schoolId: session.schoolId },
      select: {
        id: true,
        name: true,
        email: true,
        staffCode: true,
        role: true,
        staffType: true,
        jobTitle: true,
        active: true,
        departmentId: true,
        department: { select: { id: true, name: true } },
        idCards: {
          orderBy: { issuedAt: 'desc' },
          take: 5,
          select: { id: true, status: true, cardNumber: true, photoStorageKey: true },
        },
      },
      orderBy: [{ active: 'desc' }, { name: 'asc' }],
    }),
    prisma.classArm.findMany({
      where: { schoolId: session.schoolId },
      select: { id: true, label: true },
      orderBy: { label: 'asc' },
    }),
    prisma.department.findMany({
      where: { schoolId: session.schoolId },
      select: { id: true, name: true },
      orderBy: { name: 'asc' },
    }),
    prisma.authorityStamp.findMany({
      where: { schoolId: session.schoolId, status: 'ACTIVE' },
      select: { id: true, code: true, name: true, markType: true },
      orderBy: { name: 'asc' },
    }),
    resolveStampVisualForCategory(session.schoolId, 'ID_CARD_STUDENT'),
    resolveStampVisualForCategory(session.schoolId, 'ID_CARD_STAFF'),
  ]);

  const templateSealMap: Record<string, RenderedStampSnapshot | null> = {};
  await Promise.all(
    templates.map(async (tpl) => {
      if (!tpl.showAuthoritySeal) {
        templateSealMap[tpl.id] = null;
        return;
      }
      if (tpl.authorityStampId) {
        const customSeal = await resolveStampVisualForCategory(
          session.schoolId,
          tpl.holderType === 'STAFF' ? 'ID_CARD_STAFF' : 'ID_CARD_STUDENT',
          tpl.authorityStampId
        );
        templateSealMap[tpl.id] = customSeal
          ? {
              ...customSeal,
              placement: (tpl.sealPlacement as RenderedStampSnapshot['placement']) || customSeal.placement,
            }
          : null;
      } else {
        const base = tpl.holderType === 'STAFF' ? defaultStaffSeal : defaultStudentSeal;
        templateSealMap[tpl.id] = base
          ? {
              ...base,
              placement: (tpl.sealPlacement as RenderedStampSnapshot['placement']) || base.placement,
            }
          : null;
      }
    })
  );

  const serializedCards = await Promise.all(
    cards.map(async (card) => {
      let qrSvg: string | null = null;
      if (withQr && (card.status === 'ACTIVE' || card.status === 'GENERATED' || card.status === 'DRAFT')) {
        try {
          const rawToken = unsealQrToken(card.tokenCiphertext);
          qrSvg = await renderQrSvg(rawToken, { width: 132 });
        } catch {
          qrSvg = null;
        }
      }

      let frozenSeal: RenderedStampSnapshot | null = null;
      if (card.authorityStampSnapshotJson) {
        try {
          frozenSeal = JSON.parse(card.authorityStampSnapshotJson) as RenderedStampSnapshot;
        } catch {
          frozenSeal = null;
        }
      }

      return {
        id: card.id,
        holderType: card.holderType,
        cardNumber: card.cardNumber,
        status: card.status,
        sessionId: card.sessionId,
        session: card.session,
        templateId: card.templateId,
        templateName: card.template?.name ?? null,
        authoritySeal: frozenSeal,
        batchId: card.batchId,
        replacedFromCardId: card.replacedFromCardId,
        replacedFromCard: card.replacedFromCard,
        replacementCards: card.replacementCards,
        issuedAt: card.issuedAt.toISOString(),
        expiresAt: card.expiresAt.toISOString(),
        suspendedAt: card.suspendedAt ? card.suspendedAt.toISOString() : null,
        suspendedReason: card.suspendedReason,
        suspendedBy: card.suspendedBy,
        revokedAt: card.revokedAt ? card.revokedAt.toISOString() : null,
        revokedReason: card.revokedReason,
        photoUrl: card.photoStorageKey ? `/api/id-cards/${card.id}/photo` : null,
        verificationCount: card.verificationCount,
        lastVerifiedAt: card.lastVerifiedAt ? card.lastVerifiedAt.toISOString() : null,
        qrSvg,
        issuedBy: card.issuedBy,
        revokedBy: card.revokedBy,
        events: card.events.map((ev) => ({
          id: ev.id,
          eventType: ev.eventType,
          reason: ev.reason,
          actorName: ev.actorName,
          createdAt: ev.createdAt.toISOString(),
        })),
        student: card.student,
        staff: card.staff
          ? {
              ...card.staff,
              staffCode: deriveStaffIdentifier(card.staff, schoolMeta.code),
            }
          : null,
      };
    })
  );

  return NextResponse.json({
    school: {
      id: schoolMeta.id,
      name: schoolMeta.name,
      officialSchoolName: schoolInfo.officialSchoolName,
      code: schoolMeta.code,
      address: schoolMeta.address,
      hasLogo: Boolean(schoolMeta.logoStorageKey),
      logoUrl: schoolMeta.logoStorageKey ? `/api/school/logo` : null,
      idCardDefaultValidityDays: schoolMeta.idCardDefaultValidityDays,
      autoDeactivateCardsOnExit: schoolMeta.autoDeactivateCardsOnExit,
    },
    cards: serializedCards,
    templates: templates.map(serializeIdCardTemplate),
    authoritySeals: {
      availableStamps: activeAuthorityStamps,
      defaultStudentSeal,
      defaultStaffSeal,
      templateSeals: templateSealMap,
    },
    batches: batches.map((b) => {
      let report: BatchItemReport[] = [];
      try {
        report = JSON.parse(b.reportJson);
      } catch {
        report = [];
      }
      return {
        id: b.id,
        holderType: b.holderType,
        sessionId: b.sessionId,
        filterSummary: b.filterSummary,
        totalSelected: b.totalSelected,
        generatedCount: b.generatedCount,
        skippedCount: b.skippedCount,
        missingPhotoCount: b.missingPhotoCount,
        missingInfoCount: b.missingInfoCount,
        errorCount: b.errorCount,
        report,
        createdBy: b.createdBy,
        createdAt: b.createdAt.toISOString(),
      };
    }),
    historyEvents: historyEvents.map((ev) => ({
      id: ev.id,
      cardId: ev.cardId,
      cardNumber: ev.card.cardNumber,
      holderType: ev.card.holderType,
      holderName: ev.card.student
        ? `${ev.card.student.firstName} ${ev.card.student.lastName}`
        : ev.card.staff?.name ?? 'Unknown',
      eventType: ev.eventType,
      reason: ev.reason,
      actorName: ev.actorName,
      createdAt: ev.createdAt.toISOString(),
    })),
    sessions,
    students: students.map((s) => {
      const activeCard = s.idCards.find((c) => c.status === 'ACTIVE');
      const photoCard = s.idCards.find((c) => Boolean(c.photoStorageKey));
      return {
        id: s.id,
        firstName: s.firstName,
        lastName: s.lastName,
        regNumber: s.regNumber,
        status: s.status,
        isBoarder: s.isBoarder,
        classArmId: s.classArmId,
        classArm: s.classArm,
        classPrefix: parseClassFromArmLabel(s.classArm.label),
        hasActiveCard: Boolean(activeCard),
        activeCardNumber: activeCard?.cardNumber ?? null,
        hasPhoto: Boolean(photoCard),
        reusablePhotoUrl: photoCard ? `/api/id-cards/${photoCard.id}/photo` : null,
      };
    }),
    staff: staffMembers.map((st) => {
      const activeCard = st.idCards.find((c) => c.status === 'ACTIVE');
      const photoCard = st.idCards.find((c) => Boolean(c.photoStorageKey));
      return {
        id: st.id,
        name: st.name,
        email: st.email,
        staffCode: deriveStaffIdentifier(st, schoolMeta.code),
        role: st.role,
        staffType: st.staffType,
        jobTitle: st.jobTitle,
        active: st.active,
        departmentId: st.departmentId,
        department: st.department,
        hasActiveCard: Boolean(activeCard),
        activeCardNumber: activeCard?.cardNumber ?? null,
        hasPhoto: Boolean(photoCard),
        reusablePhotoUrl: photoCard ? `/api/id-cards/${photoCard.id}/photo` : null,
      };
    }),
    classArms: classArms.map((a) => ({
      ...a,
      classPrefix: parseClassFromArmLabel(a.label),
    })),
    departments,
  });
}

export async function POST(request: NextRequest) {
  const { session, error } = await requireApiAuth(['ADMIN'], {
    permission: 'MANAGE_ID_CARDS',
    moduleKey: 'ID_CARDS',
  });
  if (error) return error;

  try {
    const body = await request.json().catch(() => null);
    if (!body) {
      return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
    }

    const action = typeof body.action === 'string' ? body.action.trim().toUpperCase() : 'ISSUE_SINGLE';
    const holderTypeRaw = typeof body.holderType === 'string' ? body.holderType.trim().toUpperCase() : '';
    const initialStatus =
      typeof body.initialStatus === 'string' && VALID_INITIAL_STATUSES.has(body.initialStatus.trim().toUpperCase())
        ? (body.initialStatus.trim().toUpperCase() as 'DRAFT' | 'GENERATED' | 'ACTIVE')
        : 'ACTIVE';

    const school = await prisma.school.findUnique({
      where: { id: session.schoolId },
      select: { id: true, name: true, code: true, idCardDefaultValidityDays: true },
    });
    if (!school) {
      return NextResponse.json({ error: 'School record not found' }, { status: 404 });
    }

    await ensureDefaultIdCardTemplates(session.schoolId, school.name);

    const defaultValidityMs = (school.idCardDefaultValidityDays || 365) * 24 * 60 * 60 * 1000;
    const defaultExpiry = new Date(Date.now() + defaultValidityMs);
    const expiresAt = body.expiresAt ? new Date(body.expiresAt) : defaultExpiry;

    if (Number.isNaN(expiresAt.getTime()) || expiresAt.getTime() <= Date.now()) {
      return NextResponse.json(
        { error: 'Expiry date must be a valid future date.' },
        { status: 400 }
      );
    }

    let sessionId: string | null =
      typeof body.sessionId === 'string' && body.sessionId.trim() ? body.sessionId.trim() : null;
    if (sessionId) {
      const validSession = await prisma.academicSession.findFirst({
        where: { id: sessionId, schoolId: session.schoolId },
        select: { id: true },
      });
      if (!validSession) {
        return NextResponse.json({ error: 'Invalid academic session.' }, { status: 400 });
      }
    } else if (holderTypeRaw === 'STUDENT') {
      const latestSession = await prisma.academicSession.findFirst({
        where: { schoolId: session.schoolId },
        orderBy: { label: 'desc' },
        select: { id: true },
      });
      sessionId = latestSession?.id ?? null;
    }

    let templateId: string | null =
      typeof body.templateId === 'string' && body.templateId.trim() ? body.templateId.trim() : null;
    if (templateId) {
      const tpl = await prisma.idCardTemplate.findFirst({
        where: { id: templateId, schoolId: session.schoolId },
        select: { id: true },
      });
      if (!tpl) {
        return NextResponse.json({ error: 'Invalid ID card template.' }, { status: 400 });
      }
    } else if (holderTypeRaw === 'STUDENT' || holderTypeRaw === 'STAFF') {
      const defaultTpl = await prisma.idCardTemplate.findFirst({
        where: { schoolId: session.schoolId, holderType: holderTypeRaw, isDefault: true },
        select: { id: true },
      });
      templateId = defaultTpl?.id ?? null;
    }

    let frozenSealSnapshotJson: string | null = null;
    if (holderTypeRaw === 'STUDENT' || holderTypeRaw === 'STAFF') {
      const targetTpl = templateId
        ? await prisma.idCardTemplate.findUnique({
            where: { id: templateId },
            select: { showAuthoritySeal: true, authorityStampId: true, sealPlacement: true },
          })
        : null;
      if (!targetTpl || targetTpl.showAuthoritySeal) {
        const seal = await resolveStampVisualForCategory(
          session.schoolId,
          holderTypeRaw === 'STAFF' ? 'ID_CARD_STAFF' : 'ID_CARD_STUDENT',
          targetTpl?.authorityStampId
        );
        if (seal) {
          frozenSealSnapshotJson = JSON.stringify({
            ...seal,
            placement: targetTpl?.sealPlacement || seal.placement,
          });
        }
      }
    }

    if (action === 'ISSUE_SINGLE') {
      if (holderTypeRaw !== 'STUDENT' && holderTypeRaw !== 'STAFF') {
        return NextResponse.json(
          { error: 'holderType must be STUDENT or STAFF.' },
          { status: 400 }
        );
      }

      const replaceExisting = body.replaceExisting !== false;

      if (holderTypeRaw === 'STUDENT') {
        const studentId = typeof body.studentId === 'string' ? body.studentId.trim() : '';
        if (!studentId) {
          return NextResponse.json({ error: 'Please select a student.' }, { status: 400 });
        }
        const student = await prisma.student.findFirst({
          where: { id: studentId, schoolId: session.schoolId },
          select: {
            id: true,
            firstName: true,
            lastName: true,
            regNumber: true,
            status: true,
            idCards: {
              orderBy: { issuedAt: 'desc' },
              take: 5,
              select: { id: true, status: true, photoStorageKey: true, photoMimeType: true },
            },
          },
        });
        if (!student) {
          return NextResponse.json({ error: 'Student not found in your school.' }, { status: 404 });
        }
        if (student.status !== 'ACTIVE') {
          return NextResponse.json(
            { error: `Cannot issue ID card for student with status ${student.status}.` },
            { status: 400 }
          );
        }

        const existingActive = student.idCards.find((c) => c.status === 'ACTIVE');
        if (initialStatus === 'ACTIVE' && existingActive && !replaceExisting) {
          return NextResponse.json(
            { error: 'This student already has an active ID card. Use Replace or enable replacement.' },
            { status: 409 }
          );
        }

        const reusablePhoto =
          body.reuseExistingPhoto === false
            ? null
            : student.idCards.find((c) => Boolean(c.photoStorageKey)) ?? null;
        const [cardNumber] = await allocateCardNumbers(session.schoolId, school.code, 'STUDENT', 1);
        const { rawToken, tokenHash, tokenCiphertext } = generateOpaqueQrToken('vsw1id');

        const created = await prisma.$transaction(
          async (tx) => {
            if (initialStatus === 'ACTIVE' && existingActive) {
              await tx.idCard.updateMany({
                where: {
                  schoolId: session.schoolId,
                  studentId: student.id,
                  status: 'ACTIVE',
                },
                data: {
                  status: 'REPLACED',
                  revokedAt: new Date(),
                  revokedById: session.userId,
                  revokedReason: 'Replaced by newly issued ID card',
                },
              });
              await recordIdCardEvent(tx, {
                schoolId: session.schoolId,
                cardId: existingActive.id,
                eventType: 'REPLACED',
                reason: `Replaced by ${cardNumber}`,
                actorId: session.userId,
                actorName: session.name,
              });
            }

            const newCard = await tx.idCard.create({
              data: {
                schoolId: session.schoolId,
                holderType: 'STUDENT',
                studentId: student.id,
                sessionId,
                templateId,
                replacedFromCardId: existingActive?.id ?? null,
                cardNumber,
                tokenHash,
                tokenCiphertext,
                status: initialStatus,
                expiresAt,
                issuedById: session.userId,
                photoStorageKey: reusablePhoto?.photoStorageKey ?? null,
                photoMimeType: reusablePhoto?.photoMimeType ?? null,
                authorityStampSnapshotJson: frozenSealSnapshotJson,
              },
              select: SAFE_ID_CARD_SELECT,
            });

            await recordIdCardEvent(tx, {
              schoolId: session.schoolId,
              cardId: newCard.id,
              eventType:
                initialStatus === 'DRAFT'
                  ? 'CREATED_DRAFT'
                  : initialStatus === 'GENERATED'
                    ? 'GENERATED'
                    : 'ACTIVATED',
              reason: existingActive ? `Replaced ${existingActive.id}` : 'Single card issuance',
              actorId: session.userId,
              actorName: session.name,
            });

            return newCard;
          },
          { maxWait: 10000, timeout: 20000 }
        );

        await recordAuditLog({
          schoolId: session.schoolId,
          actorId: session.userId,
          actorName: session.name,
          actorRole: session.role,
          action: 'ID_CARD_ISSUED',
          targetType: 'IdCard',
          targetId: created.id,
          summary: `Issued ${initialStatus} QR ID card ${created.cardNumber} for student ${student.firstName} ${student.lastName} (${student.regNumber})`,
          metadata: {
            holderType: 'STUDENT',
            studentId: student.id,
            cardNumber: created.cardNumber,
            status: initialStatus,
            sessionId,
          },
          ipAddress: getRequestIp(request),
        });

        const qrSvg = await renderQrSvg(rawToken, { width: 132 });
        return NextResponse.json({ idCard: { ...created, qrSvg } }, { status: 201 });
      }

      // STAFF single issuance
      const staffId = typeof body.staffId === 'string' ? body.staffId.trim() : '';
      if (!staffId) {
        return NextResponse.json({ error: 'Please select a staff member.' }, { status: 400 });
      }
      const targetStaff = await prisma.staff.findFirst({
        where: { id: staffId, schoolId: session.schoolId },
        select: {
          id: true,
          name: true,
          email: true,
          active: true,
          idCards: {
            orderBy: { issuedAt: 'desc' },
            take: 5,
            select: { id: true, status: true, photoStorageKey: true, photoMimeType: true },
          },
        },
      });
      if (!targetStaff) {
        return NextResponse.json({ error: 'Staff member not found in your school.' }, { status: 404 });
      }
      if (!targetStaff.active) {
        return NextResponse.json(
          { error: 'Cannot issue ID card for a suspended staff account.' },
          { status: 400 }
        );
      }

      const existingActive = targetStaff.idCards.find((c) => c.status === 'ACTIVE');
      if (initialStatus === 'ACTIVE' && existingActive && !replaceExisting) {
        return NextResponse.json(
          { error: 'This staff member already has an active ID card.' },
          { status: 409 }
        );
      }

      const reusablePhoto =
        body.reuseExistingPhoto === false
          ? null
          : targetStaff.idCards.find((c) => Boolean(c.photoStorageKey)) ?? null;
      const [cardNumber] = await allocateCardNumbers(session.schoolId, school.code, 'STAFF', 1);
      const { rawToken, tokenHash, tokenCiphertext } = generateOpaqueQrToken('vsw1id');

      const created = await prisma.$transaction(
        async (tx) => {
          if (initialStatus === 'ACTIVE' && existingActive) {
            await tx.idCard.updateMany({
              where: {
                schoolId: session.schoolId,
                staffId: targetStaff.id,
                status: 'ACTIVE',
              },
              data: {
                status: 'REPLACED',
                revokedAt: new Date(),
                revokedById: session.userId,
                revokedReason: 'Replaced by newly issued ID card',
              },
            });
            await recordIdCardEvent(tx, {
              schoolId: session.schoolId,
              cardId: existingActive.id,
              eventType: 'REPLACED',
              reason: `Replaced by ${cardNumber}`,
              actorId: session.userId,
              actorName: session.name,
            });
          }

          const newCard = await tx.idCard.create({
            data: {
              schoolId: session.schoolId,
              holderType: 'STAFF',
              staffId: targetStaff.id,
              templateId,
              replacedFromCardId: existingActive?.id ?? null,
              cardNumber,
              tokenHash,
              tokenCiphertext,
              status: initialStatus,
              expiresAt,
              issuedById: session.userId,
              photoStorageKey: reusablePhoto?.photoStorageKey ?? null,
              photoMimeType: reusablePhoto?.photoMimeType ?? null,
              authorityStampSnapshotJson: frozenSealSnapshotJson,
            },
            select: SAFE_ID_CARD_SELECT,
          });

          await recordIdCardEvent(tx, {
            schoolId: session.schoolId,
            cardId: newCard.id,
            eventType:
              initialStatus === 'DRAFT'
                ? 'CREATED_DRAFT'
                : initialStatus === 'GENERATED'
                  ? 'GENERATED'
                  : 'ACTIVATED',
            reason: existingActive ? `Replaced ${existingActive.id}` : 'Single card issuance',
            actorId: session.userId,
            actorName: session.name,
          });

          return newCard;
        },
        { maxWait: 10000, timeout: 20000 }
      );

      await recordAuditLog({
        schoolId: session.schoolId,
        actorId: session.userId,
        actorName: session.name,
        actorRole: session.role,
        action: 'ID_CARD_ISSUED',
        targetType: 'IdCard',
        targetId: created.id,
        summary: `Issued ${initialStatus} QR ID card ${created.cardNumber} for staff member ${targetStaff.name}`,
        metadata: { holderType: 'STAFF', staffId: targetStaff.id, cardNumber: created.cardNumber, status: initialStatus },
        ipAddress: getRequestIp(request),
      });

      const qrSvg = await renderQrSvg(rawToken, { width: 132 });
      return NextResponse.json({ idCard: { ...created, qrSvg } }, { status: 201 });
    }

    if (action === 'ISSUE_BATCH' || action === 'ISSUE_BULK') {
      if (holderTypeRaw !== 'STUDENT' && holderTypeRaw !== 'STAFF') {
        return NextResponse.json(
          { error: 'holderType must be STUDENT or STAFF for batch issuance.' },
          { status: 400 }
        );
      }

      const selectedIds = Array.isArray(body.selectedIds)
        ? body.selectedIds.filter((x: unknown): x is string => typeof x === 'string' && x.trim().length > 0)
        : null;
      const classArmId =
        typeof body.classArmId === 'string' && body.classArmId.trim()
          ? body.classArmId.trim()
          : undefined;
      const departmentId =
        typeof body.departmentId === 'string' && body.departmentId.trim()
          ? body.departmentId.trim()
          : undefined;
      const skipExistingActive = body.skipExistingActive !== false;
      const now = new Date();

      const reportItems: BatchItemReport[] = [];
      const toCreate: Array<{
        id: string;
        holderId: string;
        holderName: string;
        identifier: string;
        groupLabel: string;
        missingPhoto: boolean;
        warnings: string[];
        existingActiveId: string | null;
        photoStorageKey: string | null;
        photoMimeType: string | null;
      }> = [];

      if (holderTypeRaw === 'STUDENT') {
        const candidates = await prisma.student.findMany({
          where: {
            schoolId: session.schoolId,
            ...(selectedIds && selectedIds.length > 0
              ? { id: { in: selectedIds } }
              : {
                  status: 'ACTIVE',
                  ...(classArmId ? { classArmId } : {}),
                }),
          },
          select: {
            id: true,
            firstName: true,
            lastName: true,
            regNumber: true,
            status: true,
            classArmId: true,
            classArm: { select: { label: true } },
            idCards: {
              orderBy: { issuedAt: 'desc' },
              take: 5,
              select: {
                id: true,
                status: true,
                expiresAt: true,
                photoStorageKey: true,
                photoMimeType: true,
              },
            },
          },
          orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
        });

        for (const stu of candidates) {
          const fullName = `${stu.firstName} ${stu.lastName}`;
          const photoCard = stu.idCards.find((c) => Boolean(c.photoStorageKey));
          const missingPhoto = !photoCard;
          const activeCard = stu.idCards.find(
            (c) => c.status === 'ACTIVE' && c.expiresAt.getTime() > now.getTime()
          );

          if (stu.status !== 'ACTIVE' || !stu.regNumber.trim() || !stu.classArmId) {
            reportItems.push({
              holderId: stu.id,
              holderName: fullName,
              identifier: stu.regNumber || 'N/A',
              groupLabel: stu.classArm?.label || 'Unassigned',
              outcome: 'MISSING_INFO',
              missingPhoto,
              warnings: [],
              reason:
                stu.status !== 'ACTIVE'
                  ? `Student status is ${stu.status} (must be ACTIVE)`
                  : 'Missing registration number or class arm assignment',
            });
            continue;
          }

          if (initialStatus === 'ACTIVE' && activeCard && skipExistingActive) {
            reportItems.push({
              holderId: stu.id,
              holderName: fullName,
              identifier: stu.regNumber,
              groupLabel: stu.classArm.label,
              outcome: 'SKIPPED',
              missingPhoto,
              warnings: [],
              reason: 'Already has an active valid ID card (skipped by policy)',
            });
            continue;
          }

          const warnings: string[] = [];
          if (missingPhoto) {
            warnings.push('No portrait photo uploaded yet — placeholder rendered');
          }

          toCreate.push({
            id: crypto.randomUUID(),
            holderId: stu.id,
            holderName: fullName,
            identifier: stu.regNumber,
            groupLabel: stu.classArm.label,
            missingPhoto,
            warnings,
            existingActiveId: activeCard?.id ?? null,
            photoStorageKey: photoCard?.photoStorageKey ?? null,
            photoMimeType: photoCard?.photoMimeType ?? null,
          });
        }
      } else {
        const candidates = await prisma.staff.findMany({
          where: {
            schoolId: session.schoolId,
            ...(selectedIds && selectedIds.length > 0
              ? { id: { in: selectedIds } }
              : {
                  active: true,
                  ...(departmentId ? { departmentId } : {}),
                }),
          },
          select: {
            id: true,
            name: true,
            staffCode: true,
            role: true,
            staffType: true,
            jobTitle: true,
            active: true,
            department: { select: { name: true } },
            idCards: {
              orderBy: { issuedAt: 'desc' },
              take: 5,
              select: {
                id: true,
                status: true,
                expiresAt: true,
                photoStorageKey: true,
                photoMimeType: true,
              },
            },
          },
          orderBy: { name: 'asc' },
        });

        for (const st of candidates) {
          const staffCode = deriveStaffIdentifier(st, school.code);
          const photoCard = st.idCards.find((c) => Boolean(c.photoStorageKey));
          const missingPhoto = !photoCard;
          const activeCard = st.idCards.find(
            (c) => c.status === 'ACTIVE' && c.expiresAt.getTime() > now.getTime()
          );

          if (!st.active) {
            reportItems.push({
              holderId: st.id,
              holderName: st.name,
              identifier: staffCode,
              groupLabel: st.department?.name || st.role,
              outcome: 'MISSING_INFO',
              missingPhoto,
              warnings: [],
              reason: 'Staff account is inactive/suspended',
            });
            continue;
          }

          if (initialStatus === 'ACTIVE' && activeCard && skipExistingActive) {
            reportItems.push({
              holderId: st.id,
              holderName: st.name,
              identifier: staffCode,
              groupLabel: st.department?.name || st.role,
              outcome: 'SKIPPED',
              missingPhoto,
              warnings: [],
              reason: 'Already has an active valid ID card (skipped by policy)',
            });
            continue;
          }

          const warnings: string[] = [];
          if (missingPhoto) warnings.push('No portrait photo uploaded yet — placeholder rendered');
          if (!st.department) warnings.push('Department unassigned');
          if (!st.jobTitle) warnings.push('Designation not set (uses role)');

          toCreate.push({
            id: crypto.randomUUID(),
            holderId: st.id,
            holderName: st.name,
            identifier: staffCode,
            groupLabel: st.department?.name || st.jobTitle || st.role,
            missingPhoto,
            warnings,
            existingActiveId: activeCard?.id ?? null,
            photoStorageKey: photoCard?.photoStorageKey ?? null,
            photoMimeType: photoCard?.photoMimeType ?? null,
          });
        }
      }

      const batchId = crypto.randomUUID();
      const cardNumbers =
        toCreate.length > 0
          ? await allocateCardNumbers(session.schoolId, school.code, holderTypeRaw, toCreate.length)
          : [];

      const createdIds: string[] = [];
      const createdCardRows: Array<{
        id: string;
        schoolId: string;
        holderType: string;
        studentId: string | null;
        staffId: string | null;
        sessionId: string | null;
        templateId: string | null;
        batchId: string;
        replacedFromCardId: string | null;
        cardNumber: string;
        tokenHash: string;
        tokenCiphertext: string;
        status: string;
        expiresAt: Date;
        issuedById: string;
        photoStorageKey: string | null;
        photoMimeType: string | null;
        authorityStampSnapshotJson: string | null;
      }> = [];
      const createdEventRows: Array<{
        schoolId: string;
        cardId: string;
        eventType: string;
        reason: string;
        actorId: string;
        actorName: string;
      }> = [];

      const replacePriorIds: string[] = [];
      for (let i = 0; i < toCreate.length; i++) {
        const item = toCreate[i];
        const cardNumber = cardNumbers[i];
        const { tokenHash, tokenCiphertext } = generateOpaqueQrToken('vsw1id');
        if (initialStatus === 'ACTIVE' && item.existingActiveId) {
          replacePriorIds.push(item.existingActiveId);
          createdEventRows.push({
            schoolId: session.schoolId,
            cardId: item.existingActiveId,
            eventType: 'REPLACED',
            reason: `Replaced by ${cardNumber} during batch run`,
            actorId: session.userId,
            actorName: session.name,
          });
        }

        createdCardRows.push({
          id: item.id,
          schoolId: session.schoolId,
          holderType: holderTypeRaw,
          studentId: holderTypeRaw === 'STUDENT' ? item.holderId : null,
          staffId: holderTypeRaw === 'STAFF' ? item.holderId : null,
          sessionId: holderTypeRaw === 'STUDENT' ? sessionId : null,
          templateId,
          batchId,
          replacedFromCardId: item.existingActiveId,
          cardNumber,
          tokenHash,
          tokenCiphertext,
          status: initialStatus,
          expiresAt,
          issuedById: session.userId,
          photoStorageKey: item.photoStorageKey,
          photoMimeType: item.photoMimeType,
          authorityStampSnapshotJson: frozenSealSnapshotJson,
        });

        createdEventRows.push({
          schoolId: session.schoolId,
          cardId: item.id,
          eventType:
            initialStatus === 'DRAFT'
              ? 'CREATED_DRAFT'
              : initialStatus === 'GENERATED'
                ? 'GENERATED'
                : 'ACTIVATED',
          reason: `Bulk batch generation (${initialStatus})`,
          actorId: session.userId,
          actorName: session.name,
        });

        createdIds.push(item.id);
        reportItems.push({
          holderId: item.holderId,
          holderName: item.holderName,
          identifier: item.identifier,
          groupLabel: item.groupLabel,
          outcome: 'GENERATED',
          missingPhoto: item.missingPhoto,
          warnings: item.warnings,
          reason: item.existingActiveId ? 'Replaced previous active card' : 'Issued successfully',
          cardNumber,
          cardId: item.id,
        });
      }

      const totalSelected = reportItems.length;
      const generatedCount = createdCardRows.length;
      const skippedCount = reportItems.filter((r) => r.outcome === 'SKIPPED').length;
      const missingInfoCount = reportItems.filter((r) => r.outcome === 'MISSING_INFO').length;
      const missingPhotoCount = reportItems.filter((r) => r.missingPhoto).length;
      const errorCount = reportItems.filter((r) => r.outcome === 'ERROR').length;

      const filterSummary = [
        holderTypeRaw,
        classArmId ? `ClassArm:${classArmId}` : null,
        departmentId ? `Department:${departmentId}` : null,
        selectedIds ? `Selected:${selectedIds.length}` : 'Filtered',
      ]
        .filter(Boolean)
        .join(' • ');

      const batchRecord = await prisma.$transaction(
        async (tx) => {
          const batchRow = await tx.idCardGenerationBatch.create({
            data: {
              id: batchId,
              schoolId: session.schoolId,
              holderType: holderTypeRaw,
              sessionId: holderTypeRaw === 'STUDENT' ? sessionId : null,
              filterSummary,
              totalSelected,
              generatedCount,
              skippedCount,
              missingPhotoCount,
              missingInfoCount,
              errorCount,
              reportJson: JSON.stringify(reportItems).slice(0, 60000),
              createdById: session.userId,
            },
          });

          if (replacePriorIds.length > 0) {
            await tx.idCard.updateMany({
              where: { id: { in: replacePriorIds }, status: 'ACTIVE' },
              data: {
                status: 'REPLACED',
                revokedAt: now,
                revokedById: session.userId,
                revokedReason: 'Replaced during batch ID card issuance',
              },
            });
          }

          if (createdCardRows.length > 0) {
            await tx.idCard.createMany({ data: createdCardRows });
          }

          if (createdEventRows.length > 0) {
            await tx.idCardEvent.createMany({ data: createdEventRows });
          }

          return batchRow;
        },
        { maxWait: 15000, timeout: 45000 }
      );

      await recordAuditLog({
        schoolId: session.schoolId,
        actorId: session.userId,
        actorName: session.name,
        actorRole: session.role,
        action: 'ID_CARD_BATCH_ISSUED',
        targetType: 'IdCardGenerationBatch',
        targetId: batchRecord.id,
        summary: `Batch-generated ${generatedCount} ${holderTypeRaw} ID card(s) (skipped ${skippedCount}, missing info ${missingInfoCount}, missing photos ${missingPhotoCount})`,
        metadata: {
          holderType: holderTypeRaw,
          generatedCount,
          skippedCount,
          missingPhotoCount,
          missingInfoCount,
          initialStatus,
        },
        ipAddress: getRequestIp(request),
      });

      return NextResponse.json(
        {
          issuedCount: generatedCount,
          skippedCount,
          missingPhotoCount,
          missingInfoCount,
          errorCount,
          createdCardIds: createdIds,
          batchReport: {
            id: batchRecord.id,
            totalSelected,
            generatedCount,
            skippedCount,
            missingPhotoCount,
            missingInfoCount,
            errorCount,
            report: reportItems,
          },
          message:
            generatedCount > 0
              ? `Generated ${generatedCount} ${holderTypeRaw.toLowerCase()} ID card(s); ${skippedCount} skipped, ${missingInfoCount} missing info, ${missingPhotoCount} missing portrait.`
              : `No new cards generated (${skippedCount} skipped, ${missingInfoCount} missing info).`,
        },
        { status: generatedCount > 0 ? 201 : 200 }
      );
    }

    return NextResponse.json({ error: 'Unsupported action.' }, { status: 400 });
  } catch (err) {
    console.error('[POST /api/id-cards]', err);
    return NextResponse.json({ error: 'Failed to issue ID card(s).' }, { status: 500 });
  }
}
