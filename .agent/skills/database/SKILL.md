---
name: database
description: >-
  Use this skill when modifying prisma/schema.prisma, updating prisma/seed.ts,
  running Prisma client generation or schema pushes, or preparing SQLite-to-PostgreSQL
  migrations.
---

# Database Schema, Prisma & Seeding Skill

## Overview
Governs changes to `prisma/schema.prisma`, `prisma/seed.ts`, and `src/lib/prisma.ts`.

## Key Files
- `prisma/schema.prisma` — 29-model schema (`School` root entity for multi-school readiness).
- `prisma/migrations/0001_init/migration.sql` — Baseline PostgreSQL migration for production (`npx prisma migrate deploy`).
- `prisma/bootstrap-school.ts` — Non-demo fresh client school initializer (`npm run db:bootstrap`, accepts Gmail or school email).
- `prisma/seed.ts` — Idempotent Nigerian secondary school demo data seeder.
- `src/lib/prisma.ts` — `PrismaClient` singleton.

## Workflow & Guardrails
1. **School Scoping**: Keep `schoolId` foreign keys on school-level models (`AcademicSession`, `ClassArm`, `Student`, `Staff`, `HostelHouse`).
2. **PostgreSQL & Data Serialization**:
   - `prisma/schema.prisma` uses `provider = "postgresql"` with `env("DATABASE_URL")` (keep `.env` secrets out of source archives/VCS).
   - Store and validate domain strings (`role`, `status`, `dayOfWeek`, `type`) in TypeScript, and serialize/parse `snapshotJson` and `optionsJson` safely via `JSON.stringify` / `JSON.parse`.
3. **Commands**:
   - Generate client: `npx prisma generate`
   - Push schema: `npx prisma db push`
   - Seed database: `npm run db:seed`

## Verification
- Run `npx prisma generate`, `npm run db:seed`, and `npx tsc --noEmit`.
