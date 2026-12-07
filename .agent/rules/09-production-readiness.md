---
trigger: manual
---

# Production & School-Sale Readiness Checklist

Use this rule explicitly (via `@09-production-readiness`) before deploying Pearl Ville to a live school server or packaging a production release.

## 1. Environment & Database Cutover
- [ ] Replace local SQLite `dev.db` configuration with production PostgreSQL in `prisma/schema.prisma` (`provider = "postgresql"`, `url = env("DATABASE_URL")`) and run `npx prisma migrate deploy` / `npx prisma generate`.
- [ ] Confirm `.env` / hosting environment variables define a cryptographically random `JWT_SECRET` (never ship the development placeholder) and a secured `DATABASE_URL`.
- [ ] Ensure `.env`, `prisma/dev.db`, `node_modules/`, and `.next/` are excluded from source archives and backups (and exclude `.DS_Store`).
- [ ] Configure automated daily PostgreSQL database backups and restore verification for the school.

## 2. Authentication, Security & NDPR Compliance
- [ ] Confirm no demo passwords (`password123`) or test accounts exist in the live production database; require unique credentials per staff member and parent.
- [ ] Verify HTTP-only auth cookies set `secure: true` under HTTPS in production (`NODE_ENV === 'production'`).
- [ ] Audit every API route under `src/app/api/**` to confirm:
  - Server-side JWT verification and `Staff.active === true` check.
  - `TEACHER` scope enforced via `teacher-guard.ts`; `BOARDING_STAFF` scope enforced via `boarding-guard.ts`; `PARENT` scope enforced via `StudentGuardian`.
  - `Student.medicalNotes` never appears in any teacher, parent, or report card payload.
  - Parent result queries filter `publishedAt IS NOT NULL` and read from `Result.snapshotJson`.
- [ ] Complete Nigeria Data Protection Regulation (NDPR) review for minor records, guardian consent, and school data-retention policy.

## 3. Build, Static Analysis & End-to-End Verification
- [x] `npx prisma generate` succeeds with zero warnings.
- [x] `npx tsc --noEmit` exits with `0` errors.
- [x] `npm run lint` passes cleanly (`eslint .` flat config, 0 errors).
- [x] `npm run build` succeeds cleanly (0 errors, 0 middleware deprecation warnings via `src/proxy.ts`).
- [x] Verify critical flows across all five portals (`ADMIN`, `TEACHER`, `BOARDING_STAFF`, `MEDICAL_STAFF`, `PARENT`):
  - Offline attendance queuing in `localStorage` and idempotent sync on reconnect (`recordedOffline: true`).
  - Report card publish snapshot immutability, term-scoped attendance summaries, and printable layout.
  - Exeat approval with mandatory `approvingStaffId`, return closure, and overdue crimson flag.
  - Partial & full fee payment recording in kobo, overpayment guard, bulk class-arm billing, and CSV export.
  - Production Parent Self-Registration (`/register`, single-use Invite Codes, Admin verification queue) and Gmail / non-corporate email support.
- [x] School onboarding data import (`POST /api/admin/students/import` CSV dry-run + bulk import with row validation & generated temporary guardian passwords) and `prisma/bootstrap-school.ts` non-demo school initializer.
