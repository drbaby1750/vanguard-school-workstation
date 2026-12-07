---
name: project-setup
description: >-
  Use this skill when setting up the local development environment, installing
  dependencies, configuring .env variables, starting the Next.js server, or
  packaging the project for backup or deployment.
---

# Project Setup & Environment Skill

## Overview
Provides step-by-step instructions for installing dependencies, initializing the Prisma SQLite database, running the dev server, and packaging clean backups.

## Key Files
- `package.json`, `tsconfig.json`, `next.config.js`, `.env`, `.gitignore`
- `prisma/schema.prisma` & `prisma/seed.ts`

## Setup & Recovery Steps
1. **Install Dependencies**:
   - `npm install`
2. **Generate Prisma Client & Seed Database**:
   - `npx prisma generate`
   - `npx prisma db push`
   - `npm run db:seed`
3. **Run Development Server**:
   - `npm run dev` (opens on `http://localhost:3000`)
4. **Verify Type Safety & Production Build**:
   - `npx tsc --noEmit`
   - `npm run build`
5. **Google Drive / Archive Packaging**:
   - Always exclude `node_modules/` and `.next/` when zipping or uploading the project to cloud storage so thousands of binary/build files do not corrupt transfers.
