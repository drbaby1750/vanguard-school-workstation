---
name: authentication
description: >-
  Use this skill when working on login, logout, JWT session cookies, Next.js
  middleware route protection, role-based access control, or staff account activation.
---

# Authentication, Sessions & Role Guards Skill

## Overview
Manages custom HTTP-only JWT authentication (`jose` + `bcryptjs`), Next.js route middleware, and live database authorization checks.

## Key Files
- `src/lib/auth.ts` — Edge-compatible JWT helpers (`signToken`, `verifyToken`, `COOKIE_NAME`, `UserRole`).
- `src/lib/session.ts` — Server-side session verification (`getVerifiedSession`, `requireApiAuth`) checking `Staff.active === true`.
- `src/lib/teacher-guard.ts` & `src/lib/boarding-guard.ts` — Resource-level scope guards.
- `src/proxy.ts` — Path-based role protection and portal redirects (Next.js 16 `proxy` convention).
- `src/app/api/auth/login/route.ts`, `src/app/api/auth/logout/route.ts`, `src/app/api/auth/me/route.ts`, `src/app/api/auth/register-parent/route.ts`, `src/app/api/auth/change-password/route.ts`.

## Workflow & Guardrails
1. **Edge Compatibility**: Keep `src/lib/auth.ts` free of `@prisma/client`, `bcryptjs`, and `next/headers` so `src/proxy.ts` compiles cleanly in Next.js Edge/Proxy runtime.
2. **Live Status Verification**: Every API route must use `requireApiAuth` / `getVerifiedSession` from `src/lib/session.ts` to confirm the account is still active (`Staff.active === true`).
3. **Never Trust Client Scope**: Always derive `userId`, `role`, `schoolId`, and `hostelHouseId` from the verified session. Return `403` when a requested resource falls outside the user's scope.

## Verification
- Run `npx tsc --noEmit` and `npm run build` to verify middleware and auth route compilation.
