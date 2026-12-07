import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiAuth } from '@/lib/session';
import { getTeacherClassArmIds, verifyTeacherStudentAccess } from '@/lib/teacher-guard';
import { CONDUCT_SCOPES, CONDUCT_STATUSES } from '@/lib/conduct-consolidation';

export async function GET(request: NextRequest) {
  const { session, error } = await requireApiAuth(['ADMIN', 'TEACHER'], { moduleKey: 'CONDUCT' });
  if (error) return error;

  const { searchParams } = new URL(request.url);
  const action = searchParams.get('action') || '';
  const studentId = searchParams.get('studentId') || undefined;
  const sessionId = searchParams.get('sessionId') || undefined;
  const termId = searchParams.get('termId') || undefined;
  const scopeParam = searchParams.get('scope') || undefined;
  const statusParam = searchParams.get('status') || undefined;

  if (action === 'consolidate-preview') {
    if (!studentId || !sessionId) {
      return NextResponse.json(
        { error: 'Please select both a student and an academic session.' },
        { status: 400 }
      );
    }

    const canAccess = await verifyTeacherStudentAccess(session, studentId);
    if (!canAccess) {
      return NextResponse.json(
        { error: 'Forbidden: student is outside your authorized scope' },
        { status: 403 }
      );
    }

    const [acadSession, selectedTerm, continuousReports, behaviorLogs, attendanceRows] =
      await Promise.all([
        prisma.academicSession.findUnique({
          where: { id: sessionId },
          include: { terms: { orderBy: { startDate: 'asc' } } },
        }),
        termId
          ? prisma.term.findUnique({
              where: { id: termId },
              select: { id: true, label: true, startDate: true, endDate: true },
            })
          : Promise.resolve(null),
        prisma.conductReport.findMany({
          where: {
            schoolId: session.schoolId,
            studentId,
            sessionId,
            ...(termId ? { termId } : {}),
            reportScope: { in: ['CONTINUOUS', 'TERM'] },
          },
          include: { term: { select: { label: true } } },
          orderBy: { reportDate: 'asc' },
        }),
        prisma.behaviorLog.findMany({
          where: { studentId },
          orderBy: { createdAt: 'desc' },
          take: 50,
        }),
        prisma.attendance.findMany({
          where: { studentId },
          select: { status: true, date: true },
        }),
      ]);

    if (!acadSession || acadSession.schoolId !== session.schoolId) {
      return NextResponse.json({ error: 'Session not found' }, { status: 404 });
    }

    const startBound = selectedTerm?.startDate ?? acadSession.terms[0]?.startDate;
    const endBound =
      selectedTerm?.endDate ??
      acadSession.terms[acadSession.terms.length - 1]?.endDate;

    const scopedLogs = behaviorLogs.filter((b) => {
      if (!startBound || !endBound) return true;
      return b.createdAt >= startBound && b.createdAt <= endBound;
    });
    const scopedAtt = attendanceRows.filter((a) => {
      if (!startBound || !endBound) return true;
      return a.date >= startBound && a.date <= endBound;
    });

    const merits = scopedLogs.filter((b) => b.type === 'MERIT');
    const incidents = scopedLogs.filter(
      (b) => b.type === 'INCIDENT' || b.type === 'DEMERIT'
    );
    const presentCount = scopedAtt.filter((a) => a.status === 'PRESENT').length;
    const lateCount = scopedAtt.filter((a) => a.status === 'LATE').length;
    const absentCount = scopedAtt.filter((a) => a.status === 'ABSENT').length;

    const latestContinuous = continuousReports[continuousReports.length - 1];
    const positiveList = [
      ...continuousReports.map((r) => `• ${r.reportingPeriod}: ${r.positiveObservations}`),
      ...merits.map((m) => `• Merit (${m.category}): ${m.title}`),
    ];
    const improvementList = [
      ...continuousReports
        .map((r) => r.areasForImprovement)
        .filter((v): v is string => Boolean(v)),
      ...incidents.map((i) => `• ${i.type} (${i.category}): ${i.title}`),
    ];

    const draft = {
      reportingPeriod: selectedTerm
        ? `${selectedTerm.label} (${acadSession.label})`
        : `${acadSession.label} Consolidated`,
      reportScope: selectedTerm ? 'TERM' : 'SESSION_CONSOLIDATED',
      generalConduct:
        latestContinuous?.generalConduct ??
        (incidents.length === 0 ? 'Good Conduct' : 'Satisfactory (Monitoring Required)'),
      classroomBehaviour:
        latestContinuous?.classroomBehaviour ??
        `Synthesized across ${continuousReports.length} periodic report(s). Attendance: ${presentCount} present, ${lateCount} late, ${absentCount} absent.`,
      peerRelationships:
        latestContinuous?.peerRelationships ??
        'Maintains constructive relationships with classmates.',
      staffRelationships:
        latestContinuous?.staffRelationships ??
        'Respectful and cooperative with teachers and school personnel.',
      disciplineAndRules:
        incidents.length > 0
          ? `${incidents.length} recorded disciplinary incident(s)/demerit(s) during the period. Adherence reviewed with guidance.`
          : 'Zero disciplinary infractions recorded; adheres consistently to school regulations.',
      schoolParticipation:
        latestContinuous?.schoolParticipation ??
        'Participates actively in classroom and school co-curricular activities.',
      positiveObservations:
        positiveList.length > 0
          ? positiveList.join('\n')
          : 'Consistent effort and positive engagement observed.',
      areasForImprovement:
        improvementList.length > 0
          ? improvementList.join('\n')
          : 'Continue sustaining positive study and behavioural habits.',
      teacherRecommendations:
        latestContinuous?.teacherRecommendations ??
        'Encourage sustained peer leadership and consistent preparation.',
      endOfSessionRemarks: selectedTerm
        ? null
        : `Consolidated across ${continuousReports.length} term/continuous report(s): ${merits.length} merit(s) and ${incidents.length} disciplinary incident(s) recorded.`,
    };

    return NextResponse.json({
      draft,
      metrics: {
        continuousCount: continuousReports.length,
        meritsCount: merits.length,
        incidentsCount: incidents.length,
      },
    });
  }

  const allowedArmIds =
    session.role === 'TEACHER'
      ? await getTeacherClassArmIds(session.userId, session.schoolId)
      : undefined;

  if (session.role === 'TEACHER' && studentId) {
    const canAccess = await verifyTeacherStudentAccess(session, studentId);
    if (!canAccess) {
      return NextResponse.json(
        { error: 'Forbidden: student is outside your assigned class arms' },
        { status: 403 }
      );
    }
  }

  const [reports, students, sessions] = await Promise.all([
    prisma.conductReport.findMany({
      where: {
        schoolId: session.schoolId,
        ...(allowedArmIds
          ? { student: { classArmId: { in: allowedArmIds } } }
          : {}),
        ...(studentId ? { studentId } : {}),
        ...(sessionId ? { sessionId } : {}),
        ...(termId ? { termId } : {}),
        ...(scopeParam && CONDUCT_SCOPES.has(scopeParam)
          ? { reportScope: scopeParam }
          : {}),
        ...(statusParam && CONDUCT_STATUSES.has(statusParam)
          ? { status: statusParam }
          : {}),
      },
      include: {
        student: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            regNumber: true,
            classArm: { select: { id: true, label: true } },
          },
        },
        session: { select: { id: true, label: true } },
        term: { select: { id: true, label: true } },
        author: { select: { id: true, name: true, role: true } },
        approvedBy: { select: { id: true, name: true } },
        remarks: {
          select: {
            id: true,
            authorName: true,
            authorRole: true,
            body: true,
            createdAt: true,
          },
          orderBy: { createdAt: 'asc' },
        },
      },
      orderBy: [{ reportDate: 'desc' }, { createdAt: 'desc' }],
      take: 150,
    }),
    prisma.student.findMany({
      where: {
        schoolId: session.schoolId,
        ...(allowedArmIds ? { classArmId: { in: allowedArmIds } } : {}),
      },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        regNumber: true,
        classArm: { select: { id: true, label: true } },
      },
      orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
    }),
    prisma.academicSession.findMany({
      where: { schoolId: session.schoolId },
      include: { terms: { orderBy: { startDate: 'asc' } } },
      orderBy: { label: 'desc' },
    }),
  ]);

  return NextResponse.json({ reports, students, sessions });
}

export async function POST(request: NextRequest) {
  const { session, error } = await requireApiAuth(['ADMIN', 'TEACHER'], { moduleKey: 'CONDUCT' });
  if (error) return error;

  try {
    const body = await request.json();
    const studentId = typeof body?.studentId === 'string' ? body.studentId.trim() : '';
    const sessionId = typeof body?.sessionId === 'string' ? body.sessionId.trim() : '';
    const termId =
      typeof body?.termId === 'string' && body.termId.trim()
        ? body.termId.trim()
        : null;
    const reportDate = body?.reportDate ? new Date(body.reportDate) : new Date();
    const reportingPeriod =
      typeof body?.reportingPeriod === 'string' ? body.reportingPeriod.trim() : '';
    const reportScope =
      typeof body?.reportScope === 'string' &&
      CONDUCT_SCOPES.has(body.reportScope.trim().toUpperCase())
        ? body.reportScope.trim().toUpperCase()
        : 'CONTINUOUS';

    const generalConduct =
      typeof body?.generalConduct === 'string' ? body.generalConduct.trim() : '';
    const classroomBehaviour =
      typeof body?.classroomBehaviour === 'string'
        ? body.classroomBehaviour.trim()
        : '';
    const peerRelationships =
      typeof body?.peerRelationships === 'string'
        ? body.peerRelationships.trim()
        : '';
    const staffRelationships =
      typeof body?.staffRelationships === 'string'
        ? body.staffRelationships.trim()
        : '';
    const disciplineAndRules =
      typeof body?.disciplineAndRules === 'string'
        ? body.disciplineAndRules.trim()
        : '';
    const schoolParticipation =
      typeof body?.schoolParticipation === 'string'
        ? body.schoolParticipation.trim()
        : '';
    const positiveObservations =
      typeof body?.positiveObservations === 'string'
        ? body.positiveObservations.trim()
        : '';
    const areasForImprovement =
      typeof body?.areasForImprovement === 'string' &&
      body.areasForImprovement.trim()
        ? body.areasForImprovement.trim()
        : null;
    const teacherRecommendations =
      typeof body?.teacherRecommendations === 'string' &&
      body.teacherRecommendations.trim()
        ? body.teacherRecommendations.trim()
        : null;
    const endOfSessionRemarks =
      typeof body?.endOfSessionRemarks === 'string' &&
      body.endOfSessionRemarks.trim()
        ? body.endOfSessionRemarks.trim()
        : null;
    const internalNotes =
      typeof body?.internalNotes === 'string' && body.internalNotes.trim()
        ? body.internalNotes.trim()
        : null;
    const publishNow = Boolean(body?.publishNow);

    if (
      !studentId ||
      !sessionId ||
      !reportingPeriod ||
      !generalConduct ||
      !classroomBehaviour ||
      !peerRelationships ||
      !staffRelationships ||
      !disciplineAndRules ||
      !schoolParticipation ||
      !positiveObservations ||
      Number.isNaN(reportDate.getTime())
    ) {
      return NextResponse.json(
        {
          error:
            'Student, session, reporting period, and all core conduct assessment fields are required.',
        },
        { status: 400 }
      );
    }

    const canAccess = await verifyTeacherStudentAccess(session, studentId);
    if (!canAccess) {
      return NextResponse.json(
        { error: 'Forbidden: student is outside your authorized class arms' },
        { status: 403 }
      );
    }

    const acadSession = await prisma.academicSession.findUnique({
      where: { id: sessionId },
      select: { id: true, schoolId: true },
    });
    if (!acadSession || acadSession.schoolId !== session.schoolId) {
      return NextResponse.json({ error: 'Selected academic session was not found.' }, { status: 400 });
    }

    if (termId) {
      const term = await prisma.term.findUnique({
        where: { id: termId },
        select: { id: true, sessionId: true },
      });
      if (!term || term.sessionId !== acadSession.id) {
        return NextResponse.json(
          { error: 'Selected term does not belong to the chosen academic session.' },
          { status: 400 }
        );
      }
    }

    const now = new Date();
    const created = await prisma.conductReport.create({
      data: {
        schoolId: session.schoolId,
        studentId,
        sessionId: acadSession.id,
        termId,
        reportDate,
        reportingPeriod,
        reportScope,
        generalConduct,
        classroomBehaviour,
        peerRelationships,
        staffRelationships,
        disciplineAndRules,
        schoolParticipation,
        positiveObservations,
        areasForImprovement,
        teacherRecommendations,
        endOfSessionRemarks,
        internalNotes,
        status: publishNow ? 'PUBLISHED' : 'DRAFT',
        authorId: session.userId,
        ...(publishNow
          ? { approvedById: session.userId, publishedAt: now }
          : {}),
      },
      include: {
        student: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            regNumber: true,
            classArm: { select: { id: true, label: true } },
          },
        },
        session: { select: { id: true, label: true } },
        term: { select: { id: true, label: true } },
        author: { select: { id: true, name: true, role: true } },
        approvedBy: { select: { id: true, name: true } },
        remarks: true,
      },
    });

    return NextResponse.json({ report: created }, { status: 201 });
  } catch (err) {
    console.error('Create conduct report error:', err);
    return NextResponse.json(
      { error: 'Failed to create conduct report' },
      { status: 500 }
    );
  }
}
