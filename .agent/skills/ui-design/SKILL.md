---
name: ui-design
description: >-
  Use this skill when styling pages, building shared layout or domain components,
  applying Pearl Ville design tokens, or ensuring light/dark mode and WCAG
  accessibility compliance.
---

# UI Design System & Operational UX Skill

## Overview
Governs the visual design, typography, color tokens, dark/light theme support, and operational UX of Pearl Ville School Management System.

## Key Files
- `variables.css` & `tailwind.config.ts` — Canonical Pearl Ville color, typography, and shadow tokens.
- `src/app/globals.css` & `src/app/layout.tsx`
- `src/components/ThemeProvider.tsx`, `src/components/layout/Sidebar.tsx`, `src/components/layout/Header.tsx`, `src/components/layout/DashboardShell.tsx`
- `src/lib/ui-badges.ts`

## Design Rules
1. **School Operations Aesthetic**:
   - Design class-centric, student-name-scannable tables and fast action forms rather than generic SaaS metric cards.
   - Flag overdue exeats and unpaid fee balances prominently in crimson (`text-red-700`, `bg-red-50`, border crimson).
2. **Palette & Typography**:
   - Primary Navy: `pearl-800` / `#0d3091`; Accent Sky: `pearl-500` / `#357df9`; Font: `DM Sans` (`--font-dm-sans`).
   - Do **not** import root `style.css` (leftover template file).
3. **Accessibility & Print**:
   - Maintain dark/light mode parity (`dark:` classes) and `.no-print` classes on navigation chrome for clean report card printing.
