---
name: qa
description: >-
  Use this skill when running quality assurance checks, auditing role-based access
  control, verifying NDPR data privacy rules, or testing production readiness.
---

# Quality Assurance & Security Verification Skill

## Overview
Checklist and verification workflow for validating Pearl Ville before completing features or shipping to a school.

## Verification Steps
1. **Static & Build Checks**:
   - Run `npx tsc --noEmit` (must exit with `0` errors).
   - Run `npm run build` (all routes and middleware must compile cleanly).
2. **RBAC & Scope Audit**:
   - Confirm every route under `src/app/api/**` (except login/logout) calls `requireApiAuth` or `getVerifiedSession`.
   - Confirm `TEACHER` routes call `verifyTeacherSubjectAccess` or `getTeacherClassArmIds`.
   - Confirm `BOARDING_STAFF` routes call `resolveAuthorizedHostelHouse` or `verifyBoardingStudentAccess`.
   - Confirm `PARENT` routes verify `StudentGuardian` linkage.
3. **NDPR Privacy & Safety Audit**:
   - Verify `Student.medicalNotes` never appears in teacher, parent, or report card responses.
   - Verify parent result routes filter `publishedAt: { not: null }` and read `snapshotJson`.
   - Verify `Exeat` creation always attaches `approvingStaffId`.
