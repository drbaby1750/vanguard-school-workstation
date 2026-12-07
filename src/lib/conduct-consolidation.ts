export const CONDUCT_SCOPES = new Set([
  'CONTINUOUS',
  'TERM',
  'SESSION_CONSOLIDATED',
]);

export const CONDUCT_STATUSES = new Set(['DRAFT', 'PUBLISHED']);

export interface ParentSafeConductReportInput {
  id: string;
  studentId: string;
  sessionId: string;
  termId: string | null;
  reportDate: Date;
  reportingPeriod: string;
  reportScope: string;
  generalConduct: string;
  classroomBehaviour: string;
  peerRelationships: string;
  staffRelationships: string;
  disciplineAndRules: string;
  schoolParticipation: string;
  positiveObservations: string;
  areasForImprovement: string | null;
  teacherRecommendations: string | null;
  endOfSessionRemarks: string | null;
  status: string;
  publishedAt: Date | null;
  createdAt: Date;
  session: { id: string; label: string };
  term?: { id: string; label: string } | null;
  author: { name: string; role: string };
  approvedBy?: { name: string } | null;
  remarks: Array<{
    id: string;
    authorName: string;
    authorRole: string;
    body: string;
    createdAt: Date;
  }>;
}

/**
 * Explicit parent-safe serializer (strips internalNotes).
 */
export function serializeConductReportForParent(r: ParentSafeConductReportInput) {
  return {
    id: r.id,
    studentId: r.studentId,
    sessionId: r.sessionId,
    termId: r.termId,
    sessionLabel: r.session.label,
    termLabel: r.term?.label ?? null,
    reportDate: r.reportDate.toISOString(),
    reportingPeriod: r.reportingPeriod,
    reportScope: r.reportScope,
    generalConduct: r.generalConduct,
    classroomBehaviour: r.classroomBehaviour,
    peerRelationships: r.peerRelationships,
    staffRelationships: r.staffRelationships,
    disciplineAndRules: r.disciplineAndRules,
    schoolParticipation: r.schoolParticipation,
    positiveObservations: r.positiveObservations,
    areasForImprovement: r.areasForImprovement,
    teacherRecommendations: r.teacherRecommendations,
    endOfSessionRemarks: r.endOfSessionRemarks,
    authorName: r.author.name,
    authorRole: r.author.role,
    approvedByName: r.approvedBy?.name ?? null,
    publishedAt: r.publishedAt ? r.publishedAt.toISOString() : null,
    createdAt: r.createdAt.toISOString(),
    remarks: r.remarks.map((rem) => ({
      id: rem.id,
      authorName: rem.authorName,
      authorRole: rem.authorRole,
      body: rem.body,
      createdAt: rem.createdAt.toISOString(),
    })),
  };
}

export interface ConductBehaviorLogItem {
  id: string;
  type: string;
  category: string;
  title: string;
  description: string;
  points: number;
  createdAt: Date;
}

export function buildConductSessionOverview(
  reports: ReturnType<typeof serializeConductReportForParent>[],
  behaviorLogs: ConductBehaviorLogItem[]
) {
  const sessionConsolidated = reports.filter(
    (r) => r.reportScope === 'SESSION_CONSOLIDATED'
  );
  const termReports = reports.filter((r) => r.reportScope === 'TERM');
  const continuousReports = reports.filter((r) => r.reportScope === 'CONTINUOUS');

  const merits = behaviorLogs.filter((b) => b.type === 'MERIT');
  const incidents = behaviorLogs.filter(
    (b) => b.type === 'INCIDENT' || b.type === 'DEMERIT'
  );
  const netPoints = behaviorLogs.reduce((sum, b) => sum + (b.points || 0), 0);

  const incidentCategoryCounts = new Map<string, number>();
  for (const item of incidents) {
    incidentCategoryCounts.set(
      item.category,
      (incidentCategoryCounts.get(item.category) ?? 0) + 1
    );
  }

  const incidentCategories = Array.from(incidentCategoryCounts.entries())
    .map(([category, count]) => ({ category, count }))
    .sort((a, b) => b.count - a.count);

  const positiveHighlights = [
    ...reports.map((r) => ({
      source: r.reportingPeriod,
      text: r.positiveObservations,
    })),
    ...merits.map((m) => ({
      source: `${m.category} (+${Math.abs(m.points)} pts)`,
      text: `${m.title}: ${m.description}`,
    })),
  ].slice(0, 8);

  const recurringAreas = reports
    .map((r) => r.areasForImprovement?.trim())
    .filter((v): v is string => Boolean(v));

  const latestConsolidated = sessionConsolidated[0] ?? null;
  const latestEndOfSessionRemarks =
    latestConsolidated?.endOfSessionRemarks ||
    termReports.find((t) => Boolean(t.endOfSessionRemarks))?.endOfSessionRemarks ||
    null;

  return {
    totalPublishedReports: reports.length,
    continuousReportsCount: continuousReports.length,
    termReportsCount: termReports.length,
    consolidatedReportsCount: sessionConsolidated.length,
    meritCount: merits.length,
    disciplinaryIncidentCount: incidents.length,
    netBehaviorPoints: netPoints,
    incidentCategories,
    positiveHighlights,
    recurringAreas,
    latestConsolidated,
    latestEndOfSessionRemarks,
    overallConductSummary:
      latestConsolidated?.generalConduct ??
      termReports[0]?.generalConduct ??
      continuousReports[0]?.generalConduct ??
      (incidents.length === 0 && merits.length > 0
        ? 'Positive Behavioural Standing'
        : reports.length === 0 && behaviorLogs.length === 0
        ? 'No published conduct reports yet'
        : 'Under Continuous Term Review'),
  };
}
