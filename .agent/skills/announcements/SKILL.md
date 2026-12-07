---
name: announcements
description: >-
  Use this skill when implementing, modifying, or debugging the school noticeboard
  and audience-scoped announcements (school-wide, class arm, or boarding house).
---

# Noticeboard & Scoped Announcements Skill

## Overview
Manages the creation, scoping, and role-filtered display of school announcements across Admin, Teacher, Boarding Staff, and Parent portals.

## Key Files
- `src/app/api/announcements/route.ts` & `src/app/api/announcements/[id]/route.ts`
- `src/components/announcements/AnnouncementManager.tsx`
- `src/app/dashboard/admin/announcements/page.tsx`

## Workflow & Guardrails
1. **Scoping Rules (PRD FR27 & FR28)**:
   - `classArmId: null` and `hostelHouseId: null` -> School-Wide announcement.
   - `classArmId` set -> Scoped to that `ClassArm`.
   - `hostelHouseId` set -> Scoped to that `HostelHouse`.
2. **Posting Permissions**:
   - `ADMIN` can post school-wide, class-arm-scoped, or hostel-house-scoped notices and delete notices.
   - `TEACHER` can only post announcements scoped to a `ClassArm` they are assigned to (`getTeacherClassArmIds`).
3. **Parent Filtering**:
   - Parents must only receive announcements that are school-wide or match their linked wards' `classArmId` or `hostelAssignment.houseId`.

## Verification
- Run `npx tsc --noEmit` and verify announcement scoping across Admin and Parent views.
