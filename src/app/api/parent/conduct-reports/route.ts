import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiAuth } from '@/lib/session';
import { resolveParentAccessibleStudentIds } from '@/lib/parent-scope';
import {
  buildConductSessionOverview,
  CONDUCT_SCOPES,
  serializeConductReportForParent,
} from '@/lib/conduct-consolidation';

export async function GET(request: NextRequest) {
  const { session, error } = await requireApiAuth(['PARENT'], { moduleKey: 'CONDUCT' });
  if (error) return error;

  const { searchParams } = new URL(request.url);
  const requestedStudentId = searchParams.get('studentId');
  const sessionId = searchParams.get('sessionId') || undefined;
  const termId = searchParams.get('termId') || undefined;
  const scopeParam = searchParams.get('scope') || undefined;

  const scope = await resolveParentAccessibleStudentIds(
    session,
    requestedStudentId
  );
  if (scope.error) return scope.error;
  const targetIds = scope.targetIds;

  if (targetIds.length === 0) {
    return NextResponse.json({
      reports: [],
      behaviorLogs: [],
      overview: buildConductSessionOverview([], []),
      sessions: [],
    });
  }

  const [allPublishedReports, behaviorLogs, sessions] = await Promise.all([
    prisma.conductReport.findMany({
      where: {
        studentId: { in: targetIds },
        status: 'PUBLISHED',
        publishedAt: { not: null },
      },
      select: {
        id: true,
        studentId: true,
        sessionId: true,
        termId: true,
        reportDate: true,
        reportingPeriod: true,
        reportScope: true,
        generalConduct: true,
        classroomBehaviour: true,
        peerRelationships: true,
        staffRelationships: true,
        disciplineAndRules: true,
        schoolParticipation: true,
        positiveObservations: true,
        areasForImprovement: true,
        teacherRecommendations: true,
        endOfSessionRemarks: true,
        status: true,
        publishedAt: true,
        createdAt: true,
        session: { select: { id: true, label: true } },
        term: { select: { id: true, label: true } },
        author: { select: { name: true, role: true } },
        approvedBy: { select: { name: true } },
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
    }),
    prisma.behaviorLog.findMany({
      where: { studentId: { in: targetIds } },
      select: {
        id: true,
        studentId: true,
        type: true,
        category: true,
        title: true,
        description: true,
        points: true,
        createdAt: true,
        recordedBy: { select: { name: true, role: true } },
      },
      orderBy: { createdAt: 'desc' },
    }),
    prisma.academicSession.findMany({
      where: { schoolId: session.schoolId },
      include: { terms: { orderBy: { startDate: 'asc' } } },
      orderBy: { label: 'desc' },
    }),
  ]);

  const serializedAll = allPublishedReports.map(serializeConductReportForParent);

  const selectedSession = sessionId
    ? sessions.find((s) => s.id === sessionId)
    : sessions[0];
  const activeSessionId = sessionId ?? selectedSession?.id;

  const sessionReports = activeSessionId
    ? serializedAll.filter((r) => r.sessionId === activeSessionId)
    : serializedAll;

  // Match BehaviorLogs inside the selected session's date range when term dates exist
  const sessionStart = selectedSession?.terms[0]?.startDate;
  const sessionEnd =
    selectedSession?.terms[selectedSession.terms.length - 1]?.endDate;

  const sessionLogs = behaviorLogs.filter((b) => {
    if (!sessionStart || !sessionEnd) return true;
    return b.createdAt >= sessionStart && b.createdAt <= sessionEnd;
  });

  const overview = buildConductSessionOverview(sessionReports, sessionLogs);

  const filteredReports = serializedAll.filter((r) => {
    if (sessionId && r.sessionId !== sessionId) return false;
    if (termId && r.termId !== termId) return false;
    if (scopeParam && CONDUCT_SCOPES.has(scopeParam) && r.reportScope !== scopeParam) {
      return false;
    }
    return true;
  });

  const selectedTermObj =
    termId && selectedSession
      ? selectedSession.terms.find((t) => t.id === termId)
      : undefined;

  const filteredLogs = behaviorLogs
    .filter((b) => {
      if (selectedTermObj) {
        return (
          b.createdAt >= selectedTermObj.startDate &&
          b.createdAt <= selectedTermObj.endDate
        );
      }
      if (sessionId && sessionStart && sessionEnd) {
        return b.createdAt >= sessionStart && b.createdAt <= sessionEnd;
      }
      return true;
    })
    .map((b) => ({
      ...b,
      createdAt: b.createdAt.toISOString(),
    }));

  return NextResponse.json({
    reports: filteredReports,
    behaviorLogs: filteredLogs,
    overview,
    sessions,
    activeSessionId: activeSessionId ?? null,
  });
}
