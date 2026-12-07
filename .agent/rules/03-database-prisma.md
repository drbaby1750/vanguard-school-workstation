---
trigger: glob
globs: **/prisma/**, **/src/lib/prisma.ts, **/src/app/api/**
---

# Database, Prisma Schema & Seed Standards

## Prisma Client Singleton
- Always import the database client from `@/lib/prisma` (`src/lib/prisma.ts`), using a `globalThis` singleton in development to prevent connection exhaustion across Next.js hot reloads. Never instantiate `new PrismaClient()` inside route handlers or server components.

## Live PostgreSQL Database Configuration
- `prisma/schema.prisma` targets **PostgreSQL** (`provider = "postgresql"`, `url = env("DATABASE_URL")`) connected to the live Railway PostgreSQL instance.
- **Never** hardcode credentials in `schema.prisma`, commit `.env`, or switch back to SQLite without explicit approval.
- Even on PostgreSQL, keep application-layer validation for string-backed domain values (`Staff.role`: `ADMIN | TEACHER | BOARDING_STAFF | MEDICAL_STAFF`, `Attendance.status`: `PRESENT | ABSENT | LATE`, `BehaviorLog.type`: `MERIT | DEMERIT | INCIDENT`, `MedicalReport.polarity`: `NEGATIVE | POSITIVE`, `MedicalReport.status`: `DRAFT | PENDING_APPROVAL | PUBLISHED`, `ConductReport.reportScope`: `CONTINUOUS | TERM | SESSION_CONSOLIDATED`, `ConductReport.status`: `DRAFT | PUBLISHED`, `TimetablePeriod.dayOfWeek`: `MONDAY..FRIDAY`, `DirectMessage.*Role`, `ExamQuestion.type`) and parse `Result.snapshotJson` / `ExamQuestion.optionsJson` safely inside `try/catch` (`JSON.parse`).

## Data Integrity & Constraints
- Respect existing unique keys (`Student.regNumber`, `Staff.email`, `Guardian.email`, `HostelAssignment.studentId`, `ClassArmSubject[classArmId, subjectId]`, `StudentGuardian[studentId, guardianId]`).
- Prevent duplicate `Result` records per `(studentId, classArmSubjectId, termId)` via application-level upsert/lookup (and `@@unique([studentId, classArmSubjectId, termId])` when migrating schema for production).
- Store all fee amounts (`FeeInvoice.amountDue`, `Payment.amountPaid`) as whole integers in **kobo** (1 NGN = 100 kobo).

## Seed Data Standards (`prisma/seed.ts`)
- Keep `prisma/seed.ts` idempotent or cleanly resettable via `npx prisma db push` + `npm run db:seed`.
- Use realistic Nigerian secondary school names, class arms (`JSS 1A`, `SS 2 Science`, etc.), and subjects (`Mathematics`, `English Language`, `Physics`, etc.).
- Ensure seed data exercises edge cases required for QA:
  - Boarders have `HostelAssignment` records; day students (`isBoarder: false`) do **not**.
  - At least one overdue unreturned exeat (`expectedReturnAt < now` and `returnedAt: null`).
  - At least one partially paid `FeeInvoice` showing a non-zero outstanding balance.
  - At least one `Attendance` row with `recordedOffline: true`.
  - Seeded records for academic collaboration tables (`TeachingNote`, `ExamQuestionBank`, `ExamQuestion`, `QuestionBankComment`, `Assignment`, `BehaviorLog`, `TimetablePeriod`) so dashboards do not appear broken.
