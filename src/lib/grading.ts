export interface GradeResult {
  grade: string;
  remark: string;
}

export interface ReportCardAuthorityMeta {
  documentRef: string;
  versionNumber: number;
  verificationCode: string;
  qrSvg: string | null;
  officialSchoolName: string;
  signatoryName: string | null;
  signatoryTitle: string | null;
  signatoryId: string | null;
  approvedAt: string;
  stampSnapshot: Record<string, unknown> | null;
}

export interface ReportCardSnapshot {
  version: number;
  publishedAt: string;
  subjectId: string;
  subjectName: string;
  subjectCode: string | null;
  classArmLabel: string;
  termLabel: string;
  sessionLabel: string;
  continuousAssessment: number;
  examScore: number;
  totalScore: number;
  caWeight: number;
  examWeight: number;
  grade: string;
  remark: string;
  teacherComment: string | null;
  attendanceSummary: {
    present: number;
    absent: number;
    late: number;
    totalSessions: number;
  };
  authorityStamp?: ReportCardAuthorityMeta | null;
}

export function calculateGrade(totalScore: number): GradeResult {
  if (totalScore >= 75) return { grade: 'A', remark: 'Excellent' };
  if (totalScore >= 65) return { grade: 'B', remark: 'Very Good' };
  if (totalScore >= 50) return { grade: 'C', remark: 'Good' };
  if (totalScore >= 45) return { grade: 'D', remark: 'Fair' };
  if (totalScore >= 40) return { grade: 'E', remark: 'Pass' };
  return { grade: 'F', remark: 'Needs Improvement' };
}

export function validateScores(
  continuousScore: number,
  examScore: number,
  caWeight: number,
  examWeight: number
): string | null {
  if (Number.isNaN(continuousScore) || Number.isNaN(examScore)) {
    return 'Scores must be valid numbers';
  }
  if (continuousScore < 0 || continuousScore > caWeight) {
    return `Continuous assessment score must be between 0 and ${caWeight}`;
  }
  if (examScore < 0 || examScore > examWeight) {
    return `Exam score must be between 0 and ${examWeight}`;
  }
  return null;
}

export function buildResultSnapshot(input: {
  subjectId: string;
  subjectName: string;
  subjectCode: string | null;
  classArmLabel: string;
  termLabel: string;
  sessionLabel: string;
  continuousScore: number;
  examScore: number;
  caWeight: number;
  examWeight: number;
  teacherComment: string | null;
  attendanceSummary: {
    present: number;
    absent: number;
    late: number;
    totalSessions: number;
  };
  publishedAt: Date;
  authorityStamp?: ReportCardAuthorityMeta | null;
}): ReportCardSnapshot {
  const totalScore = Number((input.continuousScore + input.examScore).toFixed(2));
  const { grade, remark } = calculateGrade(totalScore);

  return {
    version: 1,
    publishedAt: input.publishedAt.toISOString(),
    subjectId: input.subjectId,
    subjectName: input.subjectName,
    subjectCode: input.subjectCode,
    classArmLabel: input.classArmLabel,
    termLabel: input.termLabel,
    sessionLabel: input.sessionLabel,
    continuousAssessment: input.continuousScore,
    examScore: input.examScore,
    totalScore,
    caWeight: input.caWeight,
    examWeight: input.examWeight,
    grade,
    remark,
    teacherComment: input.teacherComment,
    attendanceSummary: input.attendanceSummary,
    ...(input.authorityStamp ? { authorityStamp: input.authorityStamp } : {}),
  };
}

export function parseSnapshotJson(raw: string | null): ReportCardSnapshot | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as ReportCardSnapshot;
  } catch {
    return null;
  }
}
