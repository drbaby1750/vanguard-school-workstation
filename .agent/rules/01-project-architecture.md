---
trigger: always_on
---

# Pearl Ville School Management System — Core Architecture & Scope

## Canonical Sources of Truth
- **Product Requirements**: `docs/Pearl-Ville-PRD-v1.md` (v1.0).
- **Engineering Behavior**: `docs/AGENTS.md` (v1.0).
- **Database Schema**: `prisma/schema.prisma` (29 models; authoritative for exact model and field names).
- If the PRD, `AGENTS.md`, and `prisma/schema.prisma` conflict (such as extended models already in `schema.prisma` or Next.js/DB version drift), flag the discrepancy explicitly rather than silently changing contracts.

## Technology Stack
- **Framework**: Next.js 16 (`^16.3.5`, App Router) with React 18 (`^18.3.1`).
- **Language**: TypeScript (`strict: true`, path alias `@/*` -> `./src/*`).
- **ORM / Database**: Prisma (`^5.19.0`) running live on **PostgreSQL** (`provider = "postgresql"`, `url = env("DATABASE_URL")`).
- **Styling**: Tailwind CSS (`^3.4.10`, `darkMode: 'class'`) + `variables.css` design tokens + `src/components/ThemeProvider.tsx`.
- **Auth**: Custom JWT sessions (`jose` + `bcryptjs`) in `src/lib/auth.ts` and `src/proxy.ts`.

## Product Scope Boundaries (v1)
1. **Single-school operation, multi-school-ready schema**: Every school-owned core model (`AcademicSession`, `ClassArm`, `Student`, `Staff`, `HostelHouse`) relates to `School` via `schoolId`. Never hardcode an implicit single school ID in queries or bypass `schoolId` scoping, and do **not** build multi-tenant SaaS signup/tenant-switching UI in v1.
2. **In-scope PRD + existing schema modules**:
   - Student records & guardian links (`Student`, `Guardian`, `StudentGuardian`)
   - Academic structure, grading & report cards (`AcademicSession`, `Term`, `ClassArm`, `Subject`, `ClassArmSubject`, `Result`)
   - Offline-first classroom & boarding attendance (`Attendance`)
   - Fees & manual payment reconciliation (`FeeInvoice`, `Payment`)
   - Boarding, hostel bed allocations & exeats (`HostelHouse`, `HostelAssignment`, `Exeat`)
   - Announcements (`Announcement`)
   - Extended academic & communication models already present in `prisma/schema.prisma`: `TeachingNote`, `ExamQuestionBank`, `ExamQuestion`, `QuestionBankComment`, `Assignment`, `AssignmentSubmission`, `BehaviorLog`, `TimetablePeriod`, `DirectMessage`.
   - Parent Portal Expansion (v1.1): `MedicalReport`, `MedicalReportAttachment`, `MedicalReportRemark`, `ConductReport`, `ConductReportRemark`, `MEDICAL_STAFF` role (`/dashboard/medical`), and private S3-compatible media storage via Railway Bucket (`src/lib/media-storage.ts`).
   - Production Parent Self-Registration & Gmail Support: `ParentInvite`, `ParentRegistrationRequest`, public `/register` onboarding (Invite Code instant link + Admin approval queue), sibling ward linking (`/api/parent/link-ward`), and unrestricted email support (Gmail / personal / corporate school domains).
3. **Strictly out of scope (do not build unless explicitly requested)**:
   - Payment gateway SDKs (Paystack, Flutterwave, Stripe)
   - SMS or email delivery services
   - Biometric or RFID hardware integrations
   - Payroll, staff leave/HR, library, transport/bus tracking, alumni management, video e-learning
   - Infrastructure complexity: Redis, Bull/BullMQ queues, Docker (unless requested), external analytics/APM SDKs
4. **No silent dependencies**: Never add npm packages to `package.json` without explaining why and getting approval first.

## Required Verification Before Finishing Code Changes
- Run `npx tsc --noEmit` and resolve all TypeScript errors before completing any coding task.
- Run `npm run build` after structural changes (new routes, API handlers, pages, or components) and ensure the production build succeeds cleanly.
