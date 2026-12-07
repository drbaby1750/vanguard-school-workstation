---
name: boarding
description: >-
  Use this skill when working on hostel houses, room and bed allocations,
  boarding exeat requests/approvals/returns, overdue exeat alerts, or student
  medical notes privacy.
---

# Boarding House, Exeat & Welfare Operations Skill

## Overview
Covers hostel house management, boarder bed allocations, accountable exeat workflows, overdue return flagging, and confidential medical notes.

## Key Files
- `src/lib/boarding-guard.ts` — House-scoped authorization checks (`resolveAuthorizedHostelHouse`, `verifyBoardingStudentAccess`).
- `src/app/api/admin/boarding/houses/route.ts` & `src/app/api/admin/boarding/assignments/route.ts`
- `src/app/api/boarding/exeats/route.ts` & `src/app/api/boarding/exeats/[id]/return/route.ts`
- `src/components/boarding/BoardingOperationsPanel.tsx`
- `src/app/dashboard/boarding/page.tsx` & `src/app/dashboard/admin/boarding/page.tsx`

## Workflow & Guardrails
1. **Boarders Only (PRD FR7 & FR21)**: Reject bed allocations and exeat requests for day students (`isBoarder: false`) with HTTP `400`.
2. **Mandatory Named Approver (PRD FR23)**: Every `Exeat` must attach a non-null `approvingStaffId` from the authenticated active staff session.
3. **Overdue Exeat Flagging (PRD FR24)**: An exeat is overdue when `returnedAt === null && new Date(expectedReturnAt) < new Date()`. Render overdue rows prominently in crimson.
4. **Medical Notes Privacy (PRD FR25)**: `Student.medicalNotes` is visible only to `ADMIN` and house-scoped `BOARDING_STAFF`.

## Verification
- Run `npx tsc --noEmit` and confirm overdue exeats and medical notes obey role boundaries.
