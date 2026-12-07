---
trigger: model_decision
description: Apply when building, editing, or debugging classroom attendance, boarding hostel roll call, offline localStorage queueing, or attendance sync APIs.
---

# Offline-First Attendance & Roll Call Contract

## Strict Separation of Classroom vs. Boarding Attendance
Classroom attendance and boarding house roll call are separate workflows and must never be conflated:
- **Classroom Attendance** (`TEACHER`):
  - Scoped to an assigned `ClassArmSubject` (`classArmSubjectId` is **required** and non-null).
  - Roster comes from `/api/teacher/attendance/roster` based on the teacher's `ClassArmSubject` assignment.
  - Endpoint: `POST /api/teacher/attendance`.
- **Boarding Roll Call** (`BOARDING_STAFF`):
  - Taken daily per `HostelHouse`, not per subject (`Attendance.classArmSubjectId` **must be `null`**).
  - Includes only students with `isBoarder: true` and an active `HostelAssignment` in the staff member's `hostelHouseId`.
  - Endpoint: `POST /api/boarding/attendance`.
- **Admin Audit View** (`ADMIN`):
  - Filters classroom and boarding attendance history by date range, `classArmId`, `hostelHouseId`, or student.

## Offline-First Client Behavior (`ClassroomAttendanceTaker` & Boarding Roll Call)
1. **Immediate local persistence**: Write attendance entries to `localStorage` immediately when marked/submitted so intermittent connectivity during live class or hostel prep never loses records.
2. **Queue & reconnect sync**:
   - When `navigator.onLine` is `false` (or the `POST` request fails due to network loss), keep the batch marked pending in `localStorage` with `recordedOffline: true` and display a clear pending-sync indicator.
   - Listen for browser `online` events (plus a manual "Sync Now" trigger) to flush pending batches automatically.
3. **Never block UI entry**: Marking `PRESENT`, `ABSENT`, or `LATE` must work smoothly offline and support fast bulk-select ("Mark All Present") and keyboard navigation.

## Idempotent Server Sync Contract
- Both `/api/teacher/attendance` and `/api/boarding/attendance` must accept a batch of records (`records: Array<{ studentId, classArmSubjectId?, date, status, recordedOffline? }>`).
- Normalize attendance `date` comparisons by calendar day (UTC/local day boundary) so retries do not duplicate entries.
- **Idempotency**: If a record already exists for the same `(studentId, classArmSubjectId, calendarDay)` (or `(studentId, null, calendarDay)` for boarding), update/skip cleanly without throwing a `500` or duplicate error.
- Preserve `recordedOffline: true` when synced after offline capture.
- Validate `status` against `PRESENT | ABSENT | LATE` and confirm every `studentId` belongs to the caller's authorized class arm or hostel house (`403` otherwise).
