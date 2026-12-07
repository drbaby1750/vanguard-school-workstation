---
name: attendance
description: >-
  Use this skill when building, modifying, or testing offline-first classroom
  attendance, daily boarding house roll call, localStorage queuing, or idempotent
  attendance sync APIs.
---

# Offline-First Classroom & Boarding Attendance Skill

## Overview
Enforces Pearl Ville's offline-first attendance architecture and strict separation between subject-level classroom attendance and daily hostel roll call.

## Key Files
- `src/components/teacher/ClassroomAttendanceTaker.tsx`
- `src/components/boarding/BoardingOperationsPanel.tsx`
- `src/app/api/teacher/attendance/route.ts` & `src/app/api/teacher/attendance/roster/route.ts`
- `src/app/api/boarding/attendance/route.ts`
- `src/app/api/admin/attendance/route.ts`

## Workflow & Guardrails
1. **Separate Data Flows (PRD FR8–FR11)**:
   - Classroom attendance requires a valid `classArmSubjectId` assigned to the teacher.
   - Boarding roll call requires `classArmSubjectId: null` and only includes boarders (`isBoarder: true`) assigned to the boarding staff member's `hostelHouseId`.
2. **Offline-First Client Queue**:
   - Persist selections to `localStorage` immediately before attempting network sync.
   - If `navigator.onLine` is `false` or the network call fails, queue the batch with `recordedOffline: true` and replay automatically on the window `online` event.
3. **Idempotent Server Upsert**:
   - Normalize dates by calendar day (`00:00:00.000Z` to `23:59:59.999Z`) and update existing records for the same `(studentId, classArmSubjectId, day)` without throwing duplicate errors.

## Verification
- Run `npx tsc --noEmit` and test submitting the same attendance batch twice to confirm idempotency.
