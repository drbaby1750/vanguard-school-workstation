---
trigger: glob
globs: **/src/app/api/**/*.ts, **/src/middleware.ts, **/src/lib/auth.ts, **/src/lib/*-guard.ts
---

# API Route Handlers, Middleware & Auth Guards

## Session & Middleware (`src/lib/auth.ts` & `src/middleware.ts`)
- `src/middleware.ts` enforces authentication and role-based dashboard routing on `/`, `/login`, and `/dashboard/:path*` using `verifyToken`, `COOKIE_NAME`, and `UserRole` exported from `src/lib/auth.ts`.
- Role dashboard homes:
  - `ADMIN` -> `/dashboard/admin`
  - `TEACHER` -> `/dashboard/teacher`
  - `BOARDING_STAFF` -> `/dashboard/boarding`
  - `PARENT` -> `/dashboard/parent`
- Redirect unauthenticated `/dashboard/*` requests to `/login?portal=<admin|teacher|boarding|parent>` and prevent cross-role dashboard access.
- Configure HTTP-only cookies with `httpOnly: true`, `sameSite: 'lax'`, `path: '/'`, and `secure: process.env.NODE_ENV === 'production'`.

## API Route Handler Contract (`src/app/api/**/route.ts`)
1. **Authenticate first**: Every API handler (except `/api/auth/login` and `/api/auth/logout`) must extract and verify the session token via `src/lib/auth.ts`. Return `401` when missing or invalid.
2. **Verify active status**: For `ADMIN`, `TEACHER`, and `BOARDING_STAFF`, confirm the `Staff` record exists and `active === true` (return `401`/`403` if deactivated).
3. **Enforce server-side guards**:
   - Use `src/lib/teacher-guard.ts` to verify a teacher's assignment to the target `classArmSubjectId` or `classArmId` (form teacher) before reading/writing attendance, scores, notes, assignments, or behavior logs.
   - Use `src/lib/boarding-guard.ts` to verify a boarding staff user's assigned `hostelHouseId` before accessing hostel roll call, medical notes, or exeats.
   - Verify `StudentGuardian` linkage on every `PARENT` API call (`/api/parent/*`, `/api/messages`) before returning student data.
4. **Next.js 16 Dynamic Params**: In dynamic route handlers (`[id]/route.ts`), treat `context.params` as a `Promise` and `await context.params` before reading `id`.
5. **Input Validation & Safe Errors**:
   - Validate required fields, numeric bounds, and allowed enum strings before calling Prisma.
   - Return structured JSON errors (`{ error: string }`) with accurate status codes (`400`, `401`, `403`, `404`, `409`, `500`). Never expose raw Prisma error objects or stack traces in HTTP responses.
   - Never select or serialize `passwordHash` in any response.
