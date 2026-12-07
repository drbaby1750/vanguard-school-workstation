---
name: parent-portal
description: >-
  Use this skill when building or modifying the parent/guardian portal, multi-ward
  switcher, published report card viewing, ward fee status, or parent-school
  messaging.
---

# Parent & Guardian Portal Skill

## Overview
Governs guardian-facing APIs and UI components for viewing linked students' attendance, published report cards, fee balances, behavior logs, and announcements.

## Key Files
- `src/app/register/page.tsx` & `src/app/api/auth/register-parent/route.ts` (public parent self-registration via school Invite Code or Admin Verification Queue; supports Gmail & any valid email)
- `src/app/api/admin/parent-invites/route.ts` & `src/components/academics/ParentInvitePanel.tsx` (Admin single-use invite code generator/revoker)
- `src/app/api/admin/parent-registrations/route.ts` & `src/components/academics/ParentRegistrationQueue.tsx` (Admin approval/rejection queue)
- `src/app/api/parent/link-ward/route.ts` & `src/components/parent/LinkWardModal.tsx` (sibling linking for signed-in parents)
- `src/app/api/parent/portal/route.ts`, `src/app/api/parent/results/route.ts`, `src/app/api/parent/behavior/route.ts`
- `src/app/api/parent/medical-reports/route.ts`, `src/app/api/parent/conduct-reports/route.ts`
- `src/app/api/medical-reports/**` (including protected `/api/medical-reports/media/[attachmentId]` and remark endpoints)
- `src/app/api/conduct-reports/**`
- `src/components/parent/ParentWardTabs.tsx`, `src/components/parent/ParentWardsViewer.tsx` (8 ward-filtered tabs)
- `src/components/parent/ParentMedicalSection.tsx`, `src/components/parent/ParentConductSection.tsx`, `src/components/parent/ReportRemarksThread.tsx`
- `src/app/dashboard/parent/page.tsx`

## Workflow & Guardrails
1. **Guardian Ownership (`StudentGuardian` — PRD FR26)**:
   - Every parent query and remark/media endpoint must verify the requested student is linked to `session.userId` via `StudentGuardian`. Return `403` otherwise.
2. **Published Snapshots & Reports Only (PRD FR15 & v1.1)**:
   - Filter results, medical reports, and conduct reports strictly with `publishedAt: { not: null }` (and `status: 'PUBLISHED'`) for guardians. Render results from `Result.snapshotJson` (`parseSnapshotJson`).
3. **Medical Privacy & Internal Notes Exclusion (PRD FR25 & v1.1)**:
   - Never select or return `Student.medicalNotes`, `MedicalReport.internalNotes`, or `ConductReport.internalNotes` in any parent or teacher payload, and never return raw media bucket `storageKey` values.
4. **Ward Filtering**:
   - Ensure all 8 dashboard sections (`Overview`, `Academics`, `Attendance`, `Fees`, `Boarding`, `Medical & Health`, `Conduct & Behaviour`, `Announcements`) dynamically filter by the currently selected ward.

## Verification
- Run `npx tsc --noEmit` and verify multi-ward switching and report card modal rendering on `/dashboard/parent`.
