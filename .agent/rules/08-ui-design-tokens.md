---
trigger: glob
globs: **/src/app/**/*.tsx, **/src/components/**/*.tsx, **/tailwind.config.ts, **/variables.css
---

# UI Design Tokens, Operational UX & Accessibility

## Operational School Aesthetic
Pearl Ville must look and feel like an authoritative school operations platform—never a generic SaaS metric-tile template:
- **Student & class-centric views**: Emphasize scannable tables showing student name, registration number, class arm, boarding/day status, and clear action buttons.
- **High-frequency workflows first**: Prioritize rapid attendance entry (bulk-select, keyboard-friendly navigation) on Teacher and Boarding dashboards.
- **Visual urgency**: Highlight overdue exeats (`returnedAt === null && expectedReturnAt < now`) and unpaid/partial fee balances in crimson (`#a60000` / error color tokens) so staff notice them immediately.
- **Noticeboard announcements**: Render announcements as a clean school noticeboard scoped by audience (`School-Wide`, class arm, or hostel house), not a noisy social feed.

## Design System Tokens (`variables.css` & `tailwind.config.ts`)
- Use `variables.css` CSS variables and `tailwind.config.ts` theme tokens as the styling foundation:
  - **Primary Navy**: `pearl-800` / `--primitive-color-key-primary` (`#0d3091`)
  - **Accent Sky / Azure**: `pearl-500` / `--primitive-color-key-secondary` (`#357df9`)
  - **Soft Container Blue**: `--primitive-color-key-tertiary` (`#ebf3ff`)
  - **Crimson Alert / Error**: `--primitive-color-key-error` (`#a60000`)
  - **Slate Text**: `--primitive-color-key-neutral` (`#1e293b`)
  - **Page Surface**: `--primitive-color-key-neutral-variant` (`#f4f6f9`)
- **Typography**: `DM Sans` (`--font-dm-sans`, configured in `tailwind.config.ts` `font-display` / `font-body`) with `Inter` fallback; clear weight hierarchy (`600–700` headings, `400–500` body).
- **Theme Mode**: Support light and dark modes via Tailwind `dark:` variants and `src/components/ThemeProvider.tsx` (`localStorage` key `'pv_theme'`).
- **Do NOT import `style.css`**: The root `style.css` file contains leftover rules from an unrelated "Notes-to-Notebook" template that override neutral palette variables. Do not import or depend on `style.css` in `src/app/layout.tsx` or components.

## Layout & Accessibility
- Preserve the shared dashboard shell (`src/components/layout/Sidebar.tsx` and `src/components/layout/Header.tsx`) across `/dashboard/admin/*`, `/dashboard/teacher/*`, `/dashboard/boarding`, and `/dashboard/parent`.
- Ensure WCAG 2.1 AA color contrast in both light and dark modes, visible `:focus-visible` focus rings, keyboard accessibility for tables/modals (including printable report card modal), and minimum `44px` touch targets on mobile action controls.
