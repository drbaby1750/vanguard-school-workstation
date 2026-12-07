---
trigger: always_on
---

# Security, Role-Based Access Control & NDPR Data Privacy

Pearl Ville stores sensitive records on minors (academic transcripts, medical notes, guardian contacts). Server-side authorization and privacy enforcement are mandatory on every request.

## Never Trust Client Claims
- Always derive the caller's identity (`userId`, `role`, `schoolId`) from the verified HTTP-only JWT session cookie (`src/lib/auth.ts`), **never** from request bodies, headers, or query parameters.
- Query the database to confirm live authorization scope and active account status (`Staff.active === true` for staff roles).
- If a requested student, class arm, subject, or hostel house falls outside the caller's authorized scope, immediately return **HTTP `403`** — never return partial data with a warning.

## Role Access Matrix
| Role | Allowed Data & Actions |
|---|---|
| `ADMIN` | Full school operations for their `schoolId`. |
| `TEACHER` | Only `ClassArmSubject` pairs where `teacherId === session.userId` (or form-teacher `ClassArm`s where `formTeacherId === session.userId`), and only students enrolled in those class arms. Never medical records. |
| `BOARDING_STAFF` | Only their assigned `Staff.hostelHouseId` and boarding students (`isBoarder: true`) assigned to that `HostelHouse`. |
| `MEDICAL_STAFF` | School clinic & `MedicalReport` creation/attachments/remarks for enrolled day and boarding students within their `schoolId`, plus read-only `Student.medicalNotes` alerts. |
| `PARENT` | Only `Student` records linked to their `Guardian` account via `StudentGuardian`, published snapshots/reports (`publishedAt: { not: null }`), and report-scoped remarks/media. |

## Hard Data Privacy & Safety Rules
1. **Medical Notes & Clinic Privacy (`Student.medicalNotes` — PRD FR25 & v1.1)**:
   - `Student.medicalNotes` (staff welfare notes) is visible **only** to `ADMIN`, `MEDICAL_STAFF`, and house-scoped `BOARDING_STAFF`.
   - `MedicalReport.internalNotes` and `ConductReport.internalNotes` are visible **only** to authorized staff and must be omitted from all `PARENT` queries and serializers.
   - Explicitly exclude `Student.medicalNotes` and unpublished `MedicalReport` rows/media in **all** `TEACHER` routes, `PARENT` routes, report card snapshots, assignment views, and shared components.
   - Serve medical attachments exclusively through `/api/medical-reports/media/[attachmentId]` (`Cache-Control: private, no-store`), verifying both guardian/staff authorization and `publishedAt !== null` for parents.
2. **Report Card Publish Gate (`Result.publishedAt` — PRD FR15)**:
   - Parents/guardians must **never** see unpublished results. Every parent-facing result query MUST filter `publishedAt: { not: null }`.
   - Parents must view the frozen `Result.snapshotJson`, never live-recomputed scores.
3. **Named Exeat Approver (`Exeat.approvingStaffId` — PRD FR23)**:
   - An exeat record cannot be created or approved without a valid, active `approvingStaffId` attached at the application layer.
4. **Non-Destructive Audit History (PRD FR5 & FR32)**:
   - Deactivate staff via `Staff.active = false` rather than deleting staff rows, preserving historical `approvedExeats`, `teachingNotes`, `recordedBehaviorLogs`, and `gradedSubmissions`.
   - Preserve student records across class arm transfers without deleting prior attendance, results, or fee records.
5. **Secrets & Password Hygiene**:
   - Hash all passwords with `bcryptjs` (`passwordHash` is never returned in any API response).
   - Never hardcode production `JWT_SECRET` fallbacks or commit `.env` secrets to version control.
6. **Verified Parent Self-Registration Gate (NDPR Minor Protection)**:
   - Public parent registration (`/api/auth/register-parent`) MUST never auto-link a student by registration number alone: require either a valid single-use, non-expired `ParentInvite` (stored as SHA-256 `codeHash`) OR Admin approval via `ParentRegistrationRequest` before creating a `StudentGuardian` link.
   - Never expose student names, registration matches, or `passwordHash` in unauthenticated registration errors or Admin approval queue payloads.
