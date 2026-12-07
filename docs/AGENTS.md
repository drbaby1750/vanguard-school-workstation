# AGENTS.md — Pearl Ville School Management System

> **Read this file before touching a single line of code.**
> This is the permanent operating instruction for every AI agent working on this project.
> The PRD (`docs/Pearl-Ville-PRD-v1.md`) is the primary product source of truth.
> This file is the primary engineering and agent-behaviour source of truth.
> When the two conflict, raise it — do not resolve it silently.

---

## 1. What This Project Is

Pearl Ville School Management System is an **MVP operations platform** for a single Nigerian secondary school with a boarding section. It is not a generic SaaS school product. It is not a production system yet. It exists to replace paper registers, fragmented spreadsheets, and phone calls with one coherent system covering:

- Student records and class structure
- Classroom and boarding attendance
- Academic results and report cards
- Fees and payment tracking
- Boarding house and hostel management, including exeats
- Parent portal
- Staff accounts and announcements

The project is built with **Next.js (App Router), TypeScript, Prisma, and SQLite** (SQLite is used for the local MVP; the schema is Prisma-first and can migrate to PostgreSQL without model changes).

The PRD version in scope is **v1.0**. Do not build v2 or v3 features.

---

## 2. MVP Principles — The Hard Rules

These are non-negotiable. If you are tempted to violate one, stop and re-read it.

1. **Build only what is in the PRD.** Do not invent features, edge-case handlers, or "nice-to-haves" that have no PRD backing.
2. **Keep it simple.** A straightforward implementation that works is better than a clever one that might break.
3. **No production-level complexity.** No Redis, no background workers, no message queues, no distributed tracing, no A/B infrastructure, no CDN config.
4. **No integrations not in the PRD.** Specifically: no payment gateway, no biometric/RFID hardware, no SMS gateway, no email delivery service, no e-learning platform, no analytics SDK.
5. **No out-of-scope modules.** Payroll, HR, library, transport, alumni — all out of scope for v1.
6. **One school.** The data model includes a `School` entity (as the PRD specifies), but the application serves one school in v1. Do not build multi-tenancy UI or tenant-switching flows.
7. **Use realistic demo data.** The seed file should reflect a real Nigerian secondary school: Nigerian names, plausible class arms (JSS1A, SS2 Science), realistic fee amounts in kobo.

---

## 3. Stack and Architecture

### Core

| Layer | Technology |
|---|---|
| Framework | Next.js 14 (App Router) |
| Language | TypeScript — strict mode |
| Database | SQLite via Prisma (local MVP) |
| ORM | Prisma |
| Styling | Tailwind CSS + Pearl Ville design tokens |
| Auth | Custom JWT-based auth in `src/lib/auth.ts` |
| Middleware | `src/middleware.ts` — path-based role protection |

### Project Layout

```
src/
  app/
    api/          # All server-side API routes (Route Handlers)
    dashboard/
      admin/      # Admin dashboard and sub-pages
      teacher/    # Teacher dashboard and sub-pages
      boarding/   # Boarding staff dashboard and sub-pages
      parent/     # Parent portal pages
    login/        # Login page
  components/     # Shared UI components
    admin/
    teacher/
    boarding/
    parent/
    ui/           # Generic design system primitives
  lib/
    auth.ts       # Token verification and session helpers
    prisma.ts     # Prisma client singleton
  middleware.ts   # Route protection
prisma/
  schema.prisma   # Data model — the canonical truth for all entities
  seed.ts         # Demo data seeder
docs/
  Pearl-Ville-PRD-v1.md  # Product requirements — primary product source of truth
```

### SQLite Constraints (Important)

The MVP uses SQLite. Prisma SQLite support has these known limitations:

- **No native enum types.** All `StaffRole` and `AttendanceStatus` fields are stored as `String`. Validate allowed values at the application layer.
- **No native JSON type.** `snapshotJson` on `Result` is stored as `String`. Use `JSON.stringify` on write, `JSON.parse` on read. Never trust the raw value without parsing.
- **No `Float` arrays, no `Bytes`.** Keep model fields to types SQLite handles: `String`, `Int`, `Float`, `Boolean`, `DateTime`.

If you add a new model field, check SQLite compatibility before adding it.

---

## 4. Authorization Rules — Never Trust the Client

These rules are enforced **server-side, always**. A client claim about a user's scope (which class arm, which subject, which hostel house) is never trusted.

| Role | Can access |
|---|---|
| `ADMIN` | Everything for the school. |
| `TEACHER` | Only class arms and subjects they are explicitly assigned to in `ClassArmSubject`. Only students in those class arms. |
| `BOARDING_STAFF` | Only the hostel house they are assigned to (`Staff.hostelHouseId`). Only boarding students in that house. |
| `PARENT` / Guardian | Only the student records linked to their Guardian account via `StudentGuardian`. |

**Rule for every API route that touches student data:**

1. Extract the authenticated user's ID from the session (never from the request body or query string).
2. Look up their role and scope from the database.
3. Confirm the requested resource falls within that scope.
4. Return 403 if it does not — never return partial data with a warning.

---

## 5. Data Privacy Rules

These rules follow the PRD and must be enforced at the query layer.

1. **Medical notes** (`Student.medicalNotes`) are visible only to `ADMIN` and `BOARDING_STAFF`. They must never appear in teacher views, student-facing views, report card output, or parent portal API responses.
2. **Results and report cards** are not visible to parents until `Result.publishedAt` is set. An API returning results to a parent must filter `WHERE publishedAt IS NOT NULL`.
3. **Exeat records** require a named approving staff member at all times (`Exeat.approvingStaffId`). The application layer must enforce this — it cannot be null or blank.

Any agent that adds a new API route touching these data types must re-read this section before writing the handler.

---

## 6. Attendance — Offline-First Contract

Classroom and boarding attendance are **separate concepts** with separate data flows. Do not mix them.

### Classroom attendance

- Owned by teachers for assigned class-subject pairs.
- Entry happens in `ClassroomAttendanceTaker` component.
- Records are written to `localStorage` immediately on the device.
- On submit, the component attempts a `POST /api/teacher/attendance`.
- If `navigator.onLine` is false, records stay in `localStorage` and a sync is attempted when connectivity returns.
- The sync must be **idempotent**. The server must accept a batch of records and skip (not error on) any that already exist for the same `(studentId, classArmSubjectId, date)` triple.
- `Attendance.recordedOffline` is set to `true` for any record synced after the fact.

### Boarding attendance (roll call)

- Owned by boarding staff for their assigned hostel house.
- Taken daily, not per subject.
- `Attendance.classArmSubjectId` is `null` for boarding roll call records.
- Same offline-first principle applies.

---

## 7. Report Card Versioning

When admin publishes a report card:

1. Compute the full result snapshot at that moment (all subjects, scores, attendance summary).
2. Store the computed snapshot as a JSON string in `Result.snapshotJson`.
3. Set `Result.publishedAt` to `now()`.

A parent viewing a report card must **read from the stored snapshot**, not recompute from live score rows. A subsequent score correction does not silently alter a report card a parent has already viewed. If a correction is needed after publish, admin must explicitly re-publish, creating a new snapshot.

---

## 8. UI and Design Direction

Pearl Ville's interface must feel like a **serious school operations platform**, not a generic SaaS admin dashboard.

### Brand palette

| Token | Value | Use |
|---|---|---|
| `--pv-navy` | `#1B2A4A` | Primary backgrounds, sidebar, headers |
| `--pv-sky` | `#3B82F6` | Primary actions, active states |
| `--pv-crimson` | `#C0392B` | Alerts, overdue flags, destructive actions |
| `--pv-gray-50` | `#F8FAFC` | Page backgrounds |
| `--pv-gray-800` | `#1E293B` | Body text |

### Typography

- Primary font: **Inter** (loaded via Google Fonts or local fallback).
- Headings: weight 600–700.
- Body: weight 400.
- No generic system font stacks for UI chrome.

### Component rules

- Do not use generic card grids that look like a SaaS template. The dashboard layout should reflect school operations: class-oriented, student-name-centric, not metric-tile-centric.
- Attendance interfaces prioritize speed. Bulk-select, keyboard-friendly flows where possible.
- Tables showing student lists must be scannable: name, class arm, status — prominent.
- Overdue exeats and outstanding fees must be visually flagged (use `--pv-crimson`), not buried in a neutral row.
- Announcements and notices should read like a school noticeboard, not a notification feed.

### Dashboard per role

- **Admin dashboard**: School-wide status (headcount, term, fee balance, attendance rate, active exeats, announcements). Uncluttered — one screen, no deep nesting.
- **Teacher dashboard**: Assigned class arms, assigned subjects, today's attendance tasks. Prioritize the attendance-taking action above everything else.
- **Boarding staff dashboard**: Today's roll call status, active exeats, overdue returns, welfare notes relevant to their house.
- **Parent portal**: Child's attendance summary, latest results (published only), fee balance, relevant announcements. Clean and readable, not data-dense.

---

## 9. What Agents Must Not Do

This section exists because agent over-engineering is a recurring failure mode.

- ❌ Do not add a Redis cache.
- ❌ Do not add a background job queue (Bull, BullMQ, etc.).
- ❌ Do not integrate a payment gateway of any kind.
- ❌ Do not add Stripe, Flutterwave, Paystack, or any billing SDK.
- ❌ Do not add biometric or RFID integration.
- ❌ Do not add SMS or email delivery services.
- ❌ Do not build a multi-tenant admin interface.
- ❌ Do not add Docker or containerisation config unless explicitly requested.
- ❌ Do not add an analytics or observability SDK (Datadog, Sentry, Posthog, etc.).
- ❌ Do not build e-learning, lesson delivery, or quiz features.
- ❌ Do not build payroll, staff leave, HR, library, transport, or alumni features.
- ❌ Do not change the database provider from SQLite unless explicitly requested and the migration path is fully specified.
- ❌ Do not silently add npm packages. If a new dependency is needed, state it clearly and explain why before adding it.
- ❌ Do not add features that are not in `docs/Pearl-Ville-PRD-v1.md`. If something seems missing from the PRD, raise it as an open question — do not fill the gap silently.

---

## 10. Development Workflow

### Running locally

```bash
npm run dev
```

The dev server runs on `http://localhost:3000`. Login redirects from `/`.

### Database

```bash
# Apply schema changes
npx prisma db push

# Reset and re-seed demo data
npx prisma db push --force-reset && npx ts-node --project tsconfig.json -e "require('./prisma/seed.ts')"

# Open Prisma Studio (data browser)
npx prisma studio
```

### Type checking

```bash
npx tsc --noEmit
```

Always run this before declaring a task complete. Do not leave TypeScript errors in the codebase.

### Build verification

```bash
npm run build
```

Run this when making structural changes (new routes, new API handlers, new components). Fix all build errors before ending your turn.

---

## 11. Seed Data Standards

The seed file (`prisma/seed.ts`) is the source of realistic demo data. When modifying or extending it:

- Use authentic Nigerian secondary school names (e.g., Chukwuemeka, Adeyemi, Okonkwo).
- Use realistic class arm labels: JSS1A, JSS1B, JSS2A, SS1 Science, SS2 Arts, SS3 Commercial.
- Use realistic subject names: Mathematics, English Language, Physics, Chemistry, Biology, Further Mathematics, Economics, Literature in English, Government, Christian Religious Studies, Islamic Religious Studies.
- Fee amounts are stored in **kobo** (multiply naira amounts by 100).
- Boarding students should have hostel assignments. Day students must not.
- At least one overdue exeat should exist in the seed data (expected return in the past, `returnedAt` is null) so the overdue flag can be visually verified.
- At least one fee invoice with partial payment should exist, so the outstanding balance display can be verified.

---

## 12. Open Questions (from the PRD)

These are unresolved product questions that should not be answered by an agent unilaterally. If your task touches one of these, surface it to the product owner first.

1. Do students receive their own login accounts in v1?
2. Is there existing biometric or RFID hardware the school owns that a future version should target?
3. What is the actual exeat approval chain — can any boarding staff approve, or is it restricted to a house master or admin?
4. Does the school intend to offer this to other schools later? (Shapes how seriously the multi-school schema groundwork is maintained.)
5. What is the migration path from the school's current records (paper, spreadsheets)?
6. Who owns the NDPR compliance review, and when does it happen relative to launch?

---

## 13. Version

| Field | Value |
|---|---|
| PRD version | v1.0 |
| AGENTS.md version | 1.0 |
| Last updated | 2025-09 |
| Stack | Next.js 14 · TypeScript · Prisma · SQLite |

> **If you update this file, increment the AGENTS.md version and note what changed.**
