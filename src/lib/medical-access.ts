export const MEDICAL_POLARITIES = new Set(['NEGATIVE', 'POSITIVE']);
export const MEDICAL_STATUSES = new Set(['DRAFT', 'PENDING_APPROVAL', 'PUBLISHED']);

export const DEFAULT_OCCURRENCE_TYPES = [
  'Illness',
  'Injury',
  'Allergy Reaction',
  'Medication Administration',
  'Routine Wellness Check',
  'Positive Health Observation',
  'Dental / Vision Check',
  'First Aid',
];

export function canManageMedical(role: string): boolean {
  return role === 'ADMIN' || role === 'MEDICAL_STAFF';
}

export interface ParentSafeMedicalReportInput {
  id: string;
  studentId: string;
  sessionId: string | null;
  termId: string | null;
  occurredAt: Date;
  polarity: string;
  occurrenceType: string;
  title: string;
  description: string;
  symptoms: string | null;
  actionTaken: string;
  medicationAdministered: string | null;
  outcome: string;
  reporterName: string;
  reporterDesignation: string;
  status: string;
  publishedAt: Date | null;
  createdAt: Date;
  session?: { id: string; label: string } | null;
  term?: { id: string; label: string } | null;
  approvedBy?: { name: string } | null;
  attachments: Array<{
    id: string;
    originalName: string;
    mimeType: string;
    sizeBytes: number;
    caption: string | null;
    createdAt: Date;
  }>;
  remarks: Array<{
    id: string;
    authorName: string;
    authorRole: string;
    body: string;
    createdAt: Date;
  }>;
}

/**
 * Explicitly builds a parent-safe DTO so internalNotes and Student.medicalNotes
 * are never leaked, and attachment storageKeys are never exposed.
 */
export function serializeMedicalReportForParent(r: ParentSafeMedicalReportInput) {
  return {
    id: r.id,
    studentId: r.studentId,
    sessionId: r.sessionId,
    termId: r.termId,
    sessionLabel: r.session?.label ?? null,
    termLabel: r.term?.label ?? null,
    occurredAt: r.occurredAt.toISOString(),
    polarity: r.polarity,
    occurrenceType: r.occurrenceType,
    title: r.title,
    description: r.description,
    symptoms: r.symptoms,
    actionTaken: r.actionTaken,
    medicationAdministered: r.medicationAdministered,
    outcome: r.outcome,
    reporterName: r.reporterName,
    reporterDesignation: r.reporterDesignation,
    approvedByName: r.approvedBy?.name ?? null,
    publishedAt: r.publishedAt ? r.publishedAt.toISOString() : null,
    createdAt: r.createdAt.toISOString(),
    attachments: r.attachments.map((att) => ({
      id: att.id,
      originalName: att.originalName,
      mimeType: att.mimeType,
      sizeBytes: att.sizeBytes,
      caption: att.caption,
      url: `/api/medical-reports/media/${att.id}`,
      createdAt: att.createdAt.toISOString(),
    })),
    remarks: r.remarks.map((rem) => ({
      id: rem.id,
      authorName: rem.authorName,
      authorRole: rem.authorRole,
      body: rem.body,
      createdAt: rem.createdAt.toISOString(),
    })),
  };
}

export function buildMedicalHistorySummary(
  reports: Array<{
    occurredAt: Date;
    polarity: string;
    occurrenceType: string;
    termId: string | null;
    term?: { id: string; label: string } | null;
    session?: { id: string; label: string } | null;
  }>
) {
  const totalOccurrences = reports.length;
  const positiveCount = reports.filter((r) => r.polarity === 'POSITIVE').length;
  const negativeCount = totalOccurrences - positiveCount;

  const now = Date.now();
  const thirtyDaysAgo = now - 30 * 24 * 60 * 60 * 1000;
  const recent30Days = reports.filter(
    (r) => r.occurredAt.getTime() >= thirtyDaysAgo
  ).length;

  const categoryCounts = new Map<string, number>();
  const monthlyMap = new Map<
    string,
    { monthKey: string; monthLabel: string; total: number; negative: number; positive: number }
  >();
  const termMap = new Map<
    string,
    {
      termKey: string;
      termLabel: string;
      sessionLabel: string;
      total: number;
      negative: number;
      positive: number;
    }
  >();

  for (const r of reports) {
    categoryCounts.set(
      r.occurrenceType,
      (categoryCounts.get(r.occurrenceType) ?? 0) + 1
    );

    const d = r.occurredAt;
    const monthKey = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
    const monthLabel = d.toLocaleDateString('en-NG', {
      month: 'short',
      year: 'numeric',
      timeZone: 'UTC',
    });
    const mEntry = monthlyMap.get(monthKey) ?? {
      monthKey,
      monthLabel,
      total: 0,
      negative: 0,
      positive: 0,
    };
    mEntry.total += 1;
    if (r.polarity === 'POSITIVE') mEntry.positive += 1;
    else mEntry.negative += 1;
    monthlyMap.set(monthKey, mEntry);

    const termKey = r.termId ?? 'UNASSIGNED';
    const termLabel = r.term?.label ?? 'Holiday / Between Terms';
    const sessionLabel = r.session?.label ?? 'General';
    const tEntry = termMap.get(termKey) ?? {
      termKey,
      termLabel,
      sessionLabel,
      total: 0,
      negative: 0,
      positive: 0,
    };
    tEntry.total += 1;
    if (r.polarity === 'POSITIVE') tEntry.positive += 1;
    else tEntry.negative += 1;
    termMap.set(termKey, tEntry);
  }

  const categoryBreakdown = Array.from(categoryCounts.entries())
    .map(([category, count]) => ({ category, count }))
    .sort((a, b) => b.count - a.count);

  const monthlyBreakdown = Array.from(monthlyMap.values()).sort((a, b) =>
    b.monthKey.localeCompare(a.monthKey)
  );

  const termBreakdown = Array.from(termMap.values());
  const activeMonthsCount = Math.max(monthlyBreakdown.length, 1);
  const activeTermsCount = Math.max(termBreakdown.length, 1);

  return {
    totalOccurrences,
    negativeCount,
    positiveCount,
    recent30Days,
    averagePerMonth: Number((totalOccurrences / activeMonthsCount).toFixed(1)),
    averagePerTerm: Number((totalOccurrences / activeTermsCount).toFixed(1)),
    categoryBreakdown,
    monthlyBreakdown,
    termBreakdown,
  };
}
