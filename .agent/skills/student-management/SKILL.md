---
name: student-management
description: >-
  Use this skill when working on student enrollment, registration numbers,
  bio-data updates, non-destructive class arm transfers, day vs. boarder flags,
  or guardian linking.
---

# Student Records & Guardian Management Skill

## Overview
Governs student enrollment, profile updates, class arm transfers, and guardian account linkage.

## Key Files
- `src/app/api/admin/students/route.ts`, `src/app/api/admin/students/[id]/route.ts`, & `src/app/api/admin/students/import/route.ts` (zero-dependency CSV dry-run + bulk import)
- `src/components/academics/StudentCsvImportPanel.tsx` & `src/lib/csv-utils.ts`
- `src/app/dashboard/admin/students/page.tsx` & `src/app/dashboard/admin/students/[id]/page.tsx`

## Workflow & Guardrails
1. **Unique Registration Numbers**: Enforce unique `Student.regNumber` (`PVSS/YYYY/NNN`) and return `409` on collisions.
2. **Non-Destructive Transfers (PRD FR5)**:
   - Updating `Student.classArmId` moves the student to the new class arm while preserving all historical `Attendance`, `Result`, `FeeInvoice`, `Exeat`, and `BehaviorLog` rows. Never delete student history on transfer.
3. **Day vs. Boarder Flag (PRD FR7)**:
   - `Student.isBoarder` controls eligibility for `HostelAssignment` and `Exeat`. When `isBoarder` is changed to `false`, remove any active `HostelAssignment`.
4. **Medical Notes (PRD FR25)**:
   - Only `ADMIN` and house-scoped `BOARDING_STAFF` may view or edit `Student.medicalNotes`.

## Verification
- Run `npx tsc --noEmit` and verify student creation and profile updates on `/dashboard/admin/students`.
