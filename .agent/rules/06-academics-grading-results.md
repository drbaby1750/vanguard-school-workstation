---
trigger: model_decision
description: Apply when implementing or modifying academic sessions, terms, class arms, subjects, CA/exam grading, report card publishing/snapshots, teaching notes, exam question banks, assignments, behavior logs, or timetables.
---

# Academics, Grading, Report Card Versioning & Classroom Modules

## Academic Structure & Configurable Weighting
- Academic hierarchy: `School` -> `AcademicSession` -> `Term`, and `School` -> `ClassArm` -> `ClassArmSubject` <- `Subject`.
- Read grading weights from `School.caWeight` (default `40.0`) and `School.examWeight` (default `60.0`) via `src/lib/grading.ts`.
- In Admin academic settings (`/api/admin/academics/settings`), enforce `caWeight >= 0`, `examWeight >= 0`, and `caWeight + examWeight === 100`.
- When teachers submit scores (`/api/teacher/results`), validate `0 <= continuousScore <= school.caWeight` and `0 <= examScore <= school.examWeight`, and check that the teacher owns the `ClassArmSubject`.

## Report Card Versioning & Publish Gate (PRD FR14 & FR15)
- Teachers enter draft scores and `teacherComment`, which remain **invisible to parents** (`publishedAt: null`).
- Only `ADMIN` can publish term results (`/api/admin/results`).
- On publish:
  1. Compute the full report card payload at publish time (subject name/code, CA score, exam score, total score, letter grade, remark/teacherComment, term attendance summary, class arm & student metadata — **never** `medicalNotes`).
  2. Serialize and save it into `Result.snapshotJson` (`JSON.stringify(...)`).
  3. Set `Result.publishedAt = new Date()`.
- On parent view (`/api/parent/results` or `/api/parent/portal`), query strictly `where: { publishedAt: { not: null } }` and render **from the parsed `snapshotJson`**, never recomputing live from un-republished rows.
- Post-publish score edits do not alter what parents see until admin triggers an explicit re-publish to generate a new snapshot.

## Extended Academic Modules in Schema
- **Teaching Notes (`TeachingNote`)**: Scoped to `termId`, `classArmSubjectId`, and `teacherId`. Teachers manage only notes for their assigned `ClassArmSubject`s.
- **Exam Question Banks (`ExamQuestionBank`, `ExamQuestion`, `QuestionBankComment`)**:
  - Teachers create and submit banks (`DRAFT` -> `PENDING_REVIEW` -> `APPROVED` / `REVISION_REQUESTED`).
  - Question generation (`src/lib/question-generator.ts`) builds structured `MCQ`, `SHORT_ANSWER`, or `ESSAY` items linked to `lessonNoteId` with `optionsJson` stored as stringified JSON.
  - Liaison comments (`QuestionBankComment`) always record `authorId`, `authorName`, and `authorRole` from the authenticated session.
- **Assignments (`Assignment`, `AssignmentSubmission`) & Behavior (`BehaviorLog`)**:
  - Teachers create assignments and log `MERIT | DEMERIT | INCIDENT` records only for students in their assigned class arms; admins have school-wide visibility; parents view published/linked ward records via `/api/parent/behavior` (never another student's logs).
- **Timetable (`TimetablePeriod`)**:
  - Validate `dayOfWeek` (`MONDAY..FRIDAY`), `periodNumber` (`1..8`), and prevent conflicting periods for the same `classArmId` or same `teacherId` at the same day and period.
