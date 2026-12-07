---
name: academics
description: >-
  Use this skill when managing academic sessions, terms, class arms, subjects,
  CA/exam score entry, grading weights, report card snapshot publishing,
  teaching notes, exam question banks, assignments, or timetables in Pearl Ville.
---

# Academics, Grading & Report Cards Skill

## Overview
Guides end-to-end changes to Pearl Ville's academic structure, grading calculations, report card snapshot versioning, and classroom collaboration modules.

## Key Files
- `src/lib/grading.ts` — Grade calculation (`calculateGrade`), score validation (`validateScores`), and snapshot builder (`buildResultSnapshot`, `parseSnapshotJson`).
- `src/lib/question-generator.ts` — Draft question generation from `TeachingNote` content.
- `src/app/api/admin/academics/route.ts` & `src/app/api/admin/academics/settings/route.ts` — Session, term, class arm, subject, and CA/exam weight management.
- `src/app/api/teacher/results/route.ts` & `src/app/api/admin/results/route.ts` — Teacher score entry and admin report card snapshot publishing.

## Workflow & Guardrails
1. **Grading Weights**: Always read `School.caWeight` and `School.examWeight` from the database and verify `caWeight + examWeight === 100` on settings updates.
2. **Report Card Versioning (PRD FR14 & FR15)**:
   - Teachers save draft scores (`publishedAt: null`).
   - Admin publishing (`POST /api/admin/results`) computes the full snapshot (`Result.snapshotJson`) and sets `Result.publishedAt = new Date()`.
   - Parent endpoints (`/api/parent/results`, `/api/parent/portal`) must filter `publishedAt: { not: null }` and read strictly from `snapshotJson`.
   - Never include `Student.medicalNotes` in any report card snapshot.
3. **Teacher Scope**: Enforce `verifyTeacherSubjectAccess` from `src/lib/teacher-guard.ts` on all teacher academic mutations.

## Verification
- Run `npx tsc --noEmit` to confirm type safety.
- Test teacher score entry and admin snapshot publishing to verify parent portal visibility.
