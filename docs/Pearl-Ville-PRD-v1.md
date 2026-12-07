# Product Requirements Document: Pearl Ville School Management System

An operations platform for Pearl Ville, a Nigerian secondary school with a boarding section.

Version 1.0

## 1. Product Summary

Pearl Ville School Management System replaces manual and fragmented processes with a single system covering student records, academics, attendance, fees, boarding operations, and parent communication. It is built for one school first, with a data model that does not block a future decision to offer it to other schools, without committing to that as a goal today.

## 2. Problem Statement

A secondary school with a boarding section runs two overlapping operations at once: the academic calendar every school runs, and the daily reality of housing students on-site, including attendance, welfare checks, and exeats (approved leave from the boarding house). Handling both with spreadsheets, paper registers, and phone calls creates real failure points: a fee payment recorded on paper and never reconciled, a boarding student signed out by a guardian with no record of who approved it, a report card assembled by hand from three different teachers' notes. None of this is a hypothetical risk. It is the daily operating condition of most Nigerian secondary schools today.

This system does not try to solve every administrative problem a school could have. It solves the ones that are both high-frequency and high-consequence for a boarding secondary school specifically.

## 3. Goals and Non-Goals

### Goals

1. Give every stakeholder, admin, teacher, boarding staff, and parent, one accurate, shared source of truth for a student's academic and boarding record.
2. Cut the time and error rate in fee collection and reconciliation.
3. Make daily attendance, both classroom and boarding house, accurate and auditable, including under intermittent connectivity.
4. Give parents real visibility into their child's attendance, grades, and fee status without needing to call the school office.
5. Build the data model so a future decision to serve more than one school does not require a rebuild.

### Non-Goals (v1)

1. Not a full e-learning platform. No video lesson delivery, no online quizzes as a teaching tool.
2. Not a staff payroll or HR system.
3. Not a library management system.
4. Not an alumni management platform.
5. Not a transport or school bus tracking system.
6. Not sold to other schools in v1. The schema is prepared for that possibility; the product is not.
7. Not dependent on biometric or RFID hardware. All attendance and access logging in v1 is manual entry by authorized staff.

## 4. User Personas

| Persona | Description | Core Need |
|---|---|---|
| School admin | Runs day-to-day operations, manages staff and student records, oversees fees | One dashboard for the whole school's status, not five disconnected tools |
| Teacher | Takes attendance, enters grades, views assigned classes | Fast entry during a live class period, works even if the connection drops |
| Boarding house staff | Manages hostel roll call, exeat approvals, welfare notes | Accurate, timestamped daily records with no paper backup needed |
| Parent or guardian | Wants to know their child is safe, attending, and performing | A single portal login covering attendance, grades, fees, and exeat approvals |
| Student (view-only, open question) | May or may not receive direct access in v1 | Visibility into their own timetable and results, if included |

## 5. Functional Requirements

### School structure and records

1. Admin can create and manage academic sessions and terms.
2. Admin can create class arms (for example, JSS1A, SS2 Science) and assign a form teacher to each.
3. Admin can create subjects and assign them to class arms.
4. Admin can create a student record with bio-data, class arm assignment, and linked guardian contact information.
5. A student record preserves full history across class or arm changes. Nothing is deleted on a transfer, only appended.
6. Admin can create staff accounts and assign teachers to specific class arms and subjects.
7. Admin can mark a student as a day student or a boarding student. This flag controls which boarding features apply to them.

### Attendance

8. A teacher can take attendance for any class period they are assigned to.
9. Attendance entries save locally on the device first and sync to the server when connectivity returns, so a dropped connection during a live class never loses that period's record.
10. Boarding house staff can take a daily roll call for all boarding students in their house, separate from classroom attendance.
11. Admin can view attendance history for any student, any class, or any boarding house, filtered by date range.

### Academics and grading

12. A teacher can enter continuous assessment scores and exam scores for students in their assigned subjects.
13. The system calculates a term result per student per subject from entered scores, using a school-configurable weighting between continuous assessment and exams.
14. Admin can generate a report card per student per term, compiling all subject results, attendance summary, and a space for teacher comments.
15. A parent can view their child's term results and report card through the parent portal once published by admin. Results are not visible to parents before an explicit admin publish action.

### Fees and finance

16. Admin can define fee structures per term, per class arm, including any boarding-specific fee component.
17. Admin can record a payment against a student's fee balance, whether paid in full, in part, or via an external reference (bank transfer reference number).
18. The system tracks and displays outstanding balance per student, per term.
19. A parent can view their child's fee balance and payment history through the parent portal.
20. Admin can generate a fee status report across the whole school or filtered by class arm.

### Boarding and hostel management

21. Admin can create hostel houses and assign room and bed allocations to boarding students.
22. Boarding staff can log an exeat request: a boarding student's approved leave from the hostel, including who requested it, who approved it, and the expected return time.
23. An exeat cannot be marked approved without a named approving staff member attached to the record.
24. Boarding staff can log a return from exeat, closing the record. An overdue, unreturned exeat is visibly flagged to admin and boarding staff.
25. A student profile can carry a medical notes field (allergies, ongoing conditions relevant to boarding staff) visible only to boarding staff and admin, never to teachers or in any report card.

### Parent portal and communication

26. A parent or guardian account can be linked to one or more student records.
27. Admin or a form teacher can post an announcement scoped to the whole school, a specific class arm, or a specific boarding house.
28. A parent sees announcements relevant to their linked student's class arm and boarding house, plus any school-wide announcement.

### Access and accounts

29. Every account (admin, teacher, boarding staff, parent) authenticates with its own credentials. No shared logins.
30. A teacher can only view and edit records for class arms and subjects they are explicitly assigned to.
31. Boarding staff can only view and edit records for the hostel house they are assigned to.
32. Admin can deactivate any account without deleting its historical record of actions taken.

## 6. Technical Requirements

- Frontend and backend: Next.js, TypeScript.
- Database: PostgreSQL, accessed through Prisma.
- Attendance entry on the teacher and boarding-staff side must function offline-first: write to local device storage immediately, sync to the server on reconnect, never block entry on a live connection.
- Role-based access control enforced server-side on every request. A teacher's or boarding staff's scope (which class arms, which hostel house) is never trusted from the client.
- The Prisma schema includes a School entity from v1, even though only one school is served at launch, so a future multi-school decision does not require a schema rewrite. Every other model relates back to a school, not hardcoded to a single implicit instance.
- Report card generation produces a stored, versioned snapshot at publish time, so a later change to a score does not silently alter a report card a parent has already viewed.

## 7. Business Model

This is an internal operations tool for one school in v1. There is no billing, no subscription tier, and no per-seat cost model at this stage.

Open question: whether a future version is offered to other schools as a paid product. The schema is deliberately prepared for that with a School entity, but no pricing, tenancy isolation review, or sales motion is part of this version. Treat any move in that direction as a distinct, later PRD, not an extension of this one.

## 8. Risks

| Risk | Category | Mitigation |
|---|---|---|
| The system holds detailed personal data on minors: academic records, health notes, guardian contacts | Legal/Privacy | Full review against Nigeria's Data Protection Regulation (NDPR) before launch, treated as a hard requirement, not a post-launch fix |
| Intermittent connectivity during live class attendance causes lost records | Technical | Offline-first attendance entry with guaranteed sync on reconnect (FR9) |
| An exeat is approved with no accountable staff member attached, creating a boarding safety gap | Product/Safety | An exeat record cannot be marked approved without a named approver (FR23) |
| A report card is viewed by a parent, then the underlying score changes, creating a silent discrepancy | Product | Report cards are stored as versioned snapshots at publish time, not live-computed on every view |
| A teacher or boarding staff account can see or edit data outside their actual assignment | Security | Server-side role and scope enforcement on every request, never trusted from the client (FR30, FR31) |
| Medical notes intended for boarding staff leak into a report card or a teacher's view | Privacy | Medical notes are a separately scoped field, visible only to boarding staff and admin (FR25) |
| The school's existing records (paper or spreadsheet) need to migrate in without data loss | Technical/Product | A migration plan and data validation pass is required before cutover, scoped as part of launch readiness, not an afterthought |

## 9. Prisma Data Model

Illustrative, not final. Presented in a Prisma-style shape.

```prisma
model School {
  id        String   @id @default(cuid())
  name      String
  createdAt DateTime @default(now())

  sessions      AcademicSession[]
  classArms     ClassArm[]
  students      Student[]
  staff         Staff[]
  hostelHouses  HostelHouse[]
}

model AcademicSession {
  id       String @id @default(cuid())
  schoolId String
  school   School @relation(fields: [schoolId], references: [id])
  label    String // e.g. "2025/2026"

  terms Term[]
}

model Term {
  id        String          @id @default(cuid())
  sessionId String
  session   AcademicSession @relation(fields: [sessionId], references: [id])
  label     String          // e.g. "First Term"
  startDate DateTime
  endDate   DateTime

  results  Result[]
  invoices FeeInvoice[]
}

model ClassArm {
  id       String  @id @default(cuid())
  schoolId String
  school   School  @relation(fields: [schoolId], references: [id])
  label    String  // e.g. "JSS1A"
  formTeacherId String?
  formTeacher   Staff? @relation(fields: [formTeacherId], references: [id])

  students   Student[]
  subjects   ClassArmSubject[]
  announcements Announcement[]
}

model Subject {
  id   String @id @default(cuid())
  name String

  classArms ClassArmSubject[]
}

model ClassArmSubject {
  id         String   @id @default(cuid())
  classArmId String
  classArm   ClassArm @relation(fields: [classArmId], references: [id])
  subjectId  String
  subject    Subject  @relation(fields: [subjectId], references: [id])
  teacherId  String?
  teacher    Staff?   @relation(fields: [teacherId], references: [id])

  results Result[]
  attendanceRecords Attendance[]

  @@unique([classArmId, subjectId])
}

model Student {
  id            String       @id @default(cuid())
  schoolId      String
  school        School       @relation(fields: [schoolId], references: [id])
  firstName     String
  lastName      String
  dateOfBirth   DateTime
  isBoarder     Boolean      @default(false)
  classArmId    String
  classArm      ClassArm     @relation(fields: [classArmId], references: [id])
  medicalNotes  String?      // visible only to boarding staff and admin, enforced at query layer
  createdAt     DateTime     @default(now())

  guardians       StudentGuardian[]
  attendance      Attendance[]
  results         Result[]
  invoices        FeeInvoice[]
  hostelAssignment HostelAssignment?
  exeats          Exeat[]
}

model Guardian {
  id    String @id @default(cuid())
  name  String
  email String  @unique
  phone String

  students StudentGuardian[]
}

model StudentGuardian {
  id         String   @id @default(cuid())
  studentId  String
  student    Student  @relation(fields: [studentId], references: [id])
  guardianId String
  guardian   Guardian @relation(fields: [guardianId], references: [id])

  @@unique([studentId, guardianId])
}

model Staff {
  id       String @id @default(cuid())
  schoolId String
  school   School @relation(fields: [schoolId], references: [id])
  name     String
  email    String @unique
  role     StaffRole
  active   Boolean @default(true)

  classArmsFormTeacher ClassArm[]
  subjectAssignments   ClassArmSubject[]
  hostelHouseId        String?
  hostelHouse          HostelHouse? @relation(fields: [hostelHouseId], references: [id])
  approvedExeats       Exeat[] @relation("ApprovingStaff")
}

enum StaffRole {
  ADMIN
  TEACHER
  BOARDING_STAFF
}

model Attendance {
  id                String          @id @default(cuid())
  studentId         String
  student           Student         @relation(fields: [studentId], references: [id])
  classArmSubjectId String?
  classArmSubject   ClassArmSubject? @relation(fields: [classArmSubjectId], references: [id])
  date              DateTime
  status            AttendanceStatus
  recordedOffline   Boolean         @default(false) // true if entered before sync, per FR9

  @@index([studentId, date])
}

enum AttendanceStatus {
  PRESENT
  ABSENT
  LATE
}

model Result {
  id                String          @id @default(cuid())
  studentId         String
  student           Student         @relation(fields: [studentId], references: [id])
  classArmSubjectId String
  classArmSubject   ClassArmSubject @relation(fields: [classArmSubjectId], references: [id])
  termId            String
  term              Term            @relation(fields: [termId], references: [id])
  continuousScore   Float
  examScore         Float
  publishedAt       DateTime?       // null until admin publishes; parents see nothing before this
  snapshotJson       Json?          // stored snapshot at publish time (FR14, report card versioning)
}

model FeeInvoice {
  id        String   @id @default(cuid())
  studentId String
  student   Student  @relation(fields: [studentId], references: [id])
  termId    String
  term      Term     @relation(fields: [termId], references: [id])
  amountDue Int      // smallest currency unit
  payments  Payment[]
}

model Payment {
  id             String     @id @default(cuid())
  invoiceId      String
  invoice        FeeInvoice @relation(fields: [invoiceId], references: [id])
  amountPaid     Int
  method         String     // e.g. "bank transfer", "cash"
  reference      String?
  recordedAt     DateTime   @default(now())
}

model HostelHouse {
  id       String @id @default(cuid())
  schoolId String
  school   School @relation(fields: [schoolId], references: [id])
  name     String

  staff       Staff[]
  assignments HostelAssignment[]
}

model HostelAssignment {
  id        String      @id @default(cuid())
  studentId String      @unique
  student   Student     @relation(fields: [studentId], references: [id])
  houseId   String
  house     HostelHouse @relation(fields: [houseId], references: [id])
  roomLabel String
  bedLabel  String
}

model Exeat {
  id               String     @id @default(cuid())
  studentId        String
  student          Student    @relation(fields: [studentId], references: [id])
  requestedBy      String     // guardian name or relationship, free text at request time
  approvingStaffId String     // required, never null; enforced at the application layer (FR23)
  approvingStaff   Staff      @relation("ApprovingStaff", fields: [approvingStaffId], references: [id])
  departedAt       DateTime
  expectedReturnAt DateTime
  returnedAt       DateTime?

  @@index([studentId, expectedReturnAt])
}

model Announcement {
  id         String    @id @default(cuid())
  title      String
  body       String
  classArmId String?   // null means school-wide
  classArm   ClassArm? @relation(fields: [classArmId], references: [id])
  createdAt  DateTime  @default(now())
}
```

## 10. Success Metrics

| Metric | Target direction | Ties to |
|---|---|---|
| Time from term end to published report cards | Reduced compared to the current manual process | Goal 1 |
| Fee reconciliation errors per term | Reduced toward zero | Goal 2 |
| Attendance entries lost to connectivity issues | Zero, with offline-first entry | Goal 3 |
| Parent portal logins per active guardian per month | Increased over time, as a proxy for reduced office phone calls | Goal 4 |
| Exeats logged with no approving staff attached | Zero, enforced structurally not just by policy | Goal 3, safety |

## 11. Assumptions

- One school in v1. The School entity exists in the schema to avoid a future rewrite, not because multi-school is a v1 goal.
- Students do not get direct login accounts in v1. This is marked as an open question, not a firm decision.
- No biometric or RFID hardware dependency in v1. All entry is manual by authorized staff.
- [ASSUMPTION] Fee amounts are stored as whole numbers in the smallest currency unit (kobo), consistent with sound money-handling practice, though no payment processor integration exists in v1, all payments are recorded manually against a reference.
- [ASSUMPTION] Medical notes are a lightweight free-text field for boarding safety awareness, not a clinical record system. A full health/clinic module is out of scope for v1.

## 12. Phased Roadmap

### v1
Student records, academic structure, attendance (classroom and boarding), grading and report cards, fees and payment tracking, boarding and hostel management including exeats, parent portal, staff accounts, announcements.

### v2
Full e-learning content delivery, staff payroll and HR, library management, richer analytics and reporting for admin.

### v3
Alumni management, transport and bus tracking, and, contingent on a deliberate future decision, multi-school support as a sellable product.

## 13. Open Questions

1. Do students receive their own login accounts, or view-only access, in v1?
2. Is there any existing hardware (biometric, RFID) the school already owns that a future version should integrate with?
3. What is the actual exeat approval chain: can any boarding staff approve, or does it require a specific role (house master, admin)?
4. Does the school intend, even loosely, to offer this to other schools later? This does not need an answer now, but it shapes how seriously the multi-school schema groundwork should be taken.
5. What is the real data migration path from whatever the school uses today (paper, spreadsheets, another system)?
6. Who owns the NDPR compliance review, and when does it happen relative to launch?


---

## 14. v1.1 Expansion Addendum — Parent Portal Medical & Conduct Reporting

Approved product decisions extending v1 without breaking existing `FR1`–`FR32` workflows:
1. **Medical & Health Reports (`MedicalReport`, `MedicalReportAttachment`, `MedicalReportRemark`)**:
   - Managed by `ADMIN` and dedicated `MEDICAL_STAFF` role (`/dashboard/medical` covering both day and boarding students; `Student.medicalNotes` remains staff-only per FR25 and `MedicalReport.internalNotes` stays hidden from parents and teachers).
   - Default submission enters `PENDING_APPROVAL` for `ADMIN` approval prior to parent visibility (`publishedAt`), with an urgent immediate-publish option available to `ADMIN` and `MEDICAL_STAFF`.
   - Supporting photos/media use private object storage (`src/lib/media-storage.ts`, Railway Bucket S3-compatible storage) delivered strictly through authenticated `/api/medical-reports/media/[attachmentId]` streaming.
   - Multi-reply parent/staff remark threads stay attached directly to each medical report rather than mixing into `DirectMessage`.
2. **Conduct & Behaviour Reports (`ConductReport`, `ConductReportRemark`)**:
   - Teachers and Admins log continuous in-term conduct reports and auto-consolidate end-of-term and session-wide conduct overviews alongside existing `BehaviorLog` merit/incident records.
   - Guardians view published reports (`status: PUBLISHED`, `publishedAt: { not: null }`), consolidated session summaries, recorded incidents (`BehaviorLog`), and multi-reply remarks across an 8-section ward-filtered parent portal (`Overview`, `Academics`, `Attendance`, `Fees`, `Boarding`, `Medical & Health`, `Conduct & Behaviour`, `Announcements`).
