# Pearlville Secondary School Management System — UX Content Style Guide

**Status:** Active — Product-wide rollout complete (Batches 1–10 verified across all 111 TSX files)  
**Canonical Scope:** All web dashboards, portals, forms, modals, tables, printable documents, notifications, and error states across `src/app/**` and `src/components/**`.
**Shared UI Formatting Helpers:** `src/lib/ui-badges.ts` (`formatDisplayDate`, `formatDisplayDateTime`, `formatDisplayTime`, `formatNairaFromKobo`, `pluralise`, `getStatusLabel`, `getRoleDisplayLabel`, `getPortalDisplayLabel`, `getPortalShortLabel`, `getAuditActionLabel`).

This guide establishes a single, reusable standard for interface writing across Pearlville Secondary School Management System. Its purpose is to make every workflow clear, consistent, scannable, and easy to use for administrators, teachers, boarding staff, clinic staff, and parents with varying levels of digital literacy — while protecting every essential legal, financial, safety, and privacy safeguard.

---

## 1. Core Content Principles

1. **Clarity over cleverness:** Use everyday school language instead of software jargon or internal feature names.
2. **Action first:** Lead headings, alerts, and buttons with what the user can do or what happened next.
3. **One thought per element:** Keep dashboard cards, subtitles, form labels, and table columns focused on a single piece of information.
4. **Preserve essential protections:** Never remove required privacy notices, consent disclosures, fee units, confidentiality warnings, or change-control confirmations — rewrite them into plain English without internal codes.
5. **Zero developer leakage:** Never display technical terms (`FR25`, `FR23`, `Snapshot`, `PII`, `PostgreSQL`, `AuditLog`, `DirectMessage`, `School.name`), API paths (`POST /api/...`), database field names (`amountDueKobo`, `firstName`, `classArmId`), raw uppercase enum strings, or raw HTTP status errors to users.

---

## 2. Voice and Tone

| Context | Voice & Tone | Example |
|---|---|---|
| **Standard navigation & workflows** | Calm, direct, helpful, neutral | `Add student` · `Save changes` |
| **Empty states & onboarding** | Encouraging, practical, action-oriented | `No students assigned to JSS 1A yet.` |
| **Validation & recoverable errors** | Constructive, calm, never blaming the user | `Enter a valid email address.` |
| **Destructive or irreversible actions** | Serious, transparent, explicit about impact | `Revoking this ID card blocks gate verification immediately.` |
| **Privacy, medical & minor safeguards** | Respectful, reassuring, legally unambiguous | `Student medical records are restricted to authorised clinic, boarding, and admin staff.` |

---

## 3. Canonical School Terminology ("Use This, Not That")

All visible UI copy must follow these approved terms. Note: internal URL routes (such as `/behavior`), database models (`BehaviorLog`, `HostelHouse`), and TypeScript symbols remain unchanged so existing links and contracts do not break.

### 3.1 People & Portals

| Use (UI Display) | Do Not Use | Notes |
|---|---|---|
| **Parent** | `Guardian`, `Ward Parent`, `Parent/Guardian` (in general nav/headers) | Standard across portal labels, tabs, and action buttons (`Parent account`, `Link child`). |
| **Parent / Legal Guardian** | Informal variations | Use only in formal registration, consent checkboxes, and NDPA minor-privacy disclosures. |
| **Student** | `Pupil`, `Learner`, `Candidate` (except on formal external exams) | Standard across all staff, admin, boarding, clinic, and gate workflows. |
| **Child** / **Children** | `Ward` / `Wards`, mixing `Ward` and `Student` | Standard inside the Parent Portal (`Switch child`, `Children linked to your account`). |
| **Super Admin** | `Superadmin`, `Root Admin` | Top-level school governance role (`Super Admin Portal`). |
| **Admin** | `Delegated Admin`, `Admin User` (in headings) | Delegated school administrator (`Admin Portal`). |
| **Teacher** | `Academic Staff`, `Instructor` | Classroom and subject staff (`Teacher Portal`). |
| **Boarding Staff** | `Hostel Staff`, `BOARDING_STAFF` | House and exeat staff (`Boarding Portal`). |
| **Clinic Staff** | `Medical Staff`, `MEDICAL_STAFF`, `Nurse` (unless person's job title) | School clinic team (`Clinic Portal`). |

### 3.2 School Records, Modules & Institutional Terms

| Use (UI Display) | Do Not Use | Notes |
|---|---|---|
| **Registration Number** (forms & details) / **Reg No** (compact table headers) | `Reg Number`, `Registration No`, `Reg:` | Be consistent across student profiles, ID cards, fees, and imports. |
| **Class** (level, e.g., `JSS 1`) / **Class Arm** (section, e.g., `JSS 1A`) | Bare `Arm`, `Section`, `Grade Level` | Always write `Class arm` rather than bare `Arm`. |
| **Academic Session** (e.g., `2025/2026`) & **Term** (`First Term`, `Second Term`, `Third Term`) | `School Year`, raw `FIRST` / `SECOND` / `THIRD` | Format enum terms in full words across UI views. |
| **Lesson Note** | `Teaching Note` | Matches Nigerian secondary school practice while retaining `TeachingNote` schema. |
| **Question Bank** (drafts & lists) / **Exam Paper** (approved/printable sheets) | `Exam Bank`, mixing `Bank` and `Paper` interchangeably | Clarifies drafting vs final printable examination sheets. |
| **Behaviour Logs** (`Merit`, `Demerit`, `Incident`) | `Behavior Logs` (US spelling), or titling this section `Conduct & Merits` | Keeps daily incidents distinct from term/session Conduct Reports. Route path `/behavior` stays as-is. |
| **Conduct Reports** | Mixing with `Behaviour Logs` | Formal published continuous, end-of-term, or consolidated session conduct summaries. |
| **Boarding House** (headings & forms) / **House** (table columns) | `Hostel House`, `Dormitory`, bare `Hostel` in formal headings | Standardise on `Boarding House` across Admin, Boarding, and Parent views. |
| **Gate Pass** | `Digital Movement Pass`, mixing with `Exeat` | Daytime exit/pickup/gate movement record verified at the gate. |
| **Exeat** | Mixing with daytime `Gate Pass` | Approved overnight or off-campus leave for boarding students with a named staff approver. |
| **Lockers & Inventory** | `Class Lockers & Items`, `House Lockers & Items` | Identical navigation name across Admin, Teacher, and Boarding portals. |
| **Authority Stamp** (system & workflow) / **School Seal** (central crest graphic) | Using `Stamp` and `Seal` randomly for the workflow | Matches the central authentication system and dynamic designer. |
| **Official School Name** | Hardcoded `"Pearlville Secondary School"` inside reusable settings/templates | Always read configured institution name dynamically where institution settings exist. |

---

## 4. Language, Spelling & Mechanics

### 4.1 British English Spelling
Write all visible UI copy in **British English**:
- **Use:** `Authorised`, `Unauthorised`, `Behaviour`, `Enrolment`, `Customise`, `Organise`, `Cancelled`, `Anonymised`, `Finalised`, `Practise` (verb), `Licence` (noun), `Centre`, `Programme`.
- **Avoid US variants in UI copy:** `Authorized`, `Behavior`, `Enrollment`, `Customize`, `Canceled`, `Anonymized`.
- Existing code identifiers, URLs, and database field names are exempt from renaming unless safely aliasable.

### 4.2 Capitalisation
- **Title Case:**
  - Portal titles (`Super Admin Portal`, `Admin Portal`, `Teacher Portal`, `Boarding Portal`, `Clinic Portal`, `Parent Portal`)
  - Primary navigation items (`Fees & Finance`, `Boarding & Exeats`, `Medical Reports`, `Authority Stamps`)
  - Page `<h1>` titles (`Student Enrolment`, `Staff Management`, `Fee Invoices`, `PTA Meetings`)
  - Proper institutional names and terms (`First Term`, `JSS 1A`, `Principal's Approval Stamp`)
- **Sentence case:**
  - Buttons and links (`Add student`, `Save changes`, `Download PNG`, `Approve exeat`, `View details`)
  - Form field labels (`Student full name`, `Fee amount (NGN)`, `Admission date`)
  - Table column headers (`Student name`, `Reg No`, `Class arm`, `Payment status`, `Due date`)
  - Subtitles, helper text, checkboxes, empty states, alerts, and multi-word status chips (`Pending review`, `Needs revision`, `Part paid`)
- **Uppercase:**
  - Recognised abbreviations and currency codes only (`NGN`, `QR`, `ID`, `PTA`, `PDF`, `CSV`, `PNG`, `SVG`).
  - Optional formal artwork text configured inside an Authority Stamp preview (`APPROVED`, `OFFICIAL SCHOOL SEAL`).
  - **Never** display `SCREAMING_SNAKE_CASE` enum values (`PENDING_REVIEW`, `MONDAY`, `NOT_YET_STAMPED`) or `ALL CAPS` error text in the UI.

### 4.3 Punctuation & Pluralisation
- **Periods:** Never end headings, navigation links, buttons, form labels, table headers, standalone table cells, or status badges with a period. End complete sentences (helper text, inline errors, modal bodies, alert descriptions, and full-sentence subtitles) with a period.
- **No `(s)` pluralisation:** Never write `student(s)`, `item(s)`, `day(s)`, or `parent(s)`. Use proper singular/plural interpolation (`1 student`, `4 students`) or clear plural phrasing (`Select students`).
- **Ampersands (`&`):** Use `and` in sentences, subtitles, and alerts. Reserve `&` for compact sidebar navigation and dashboard module titles (`Fees & Finance`, `Boarding & Exeats`, `Lockers & Inventory`).
- **Arrows & Symbols:** Never render ASCII `->` or HTML entities like `&times;` in buttons or headings. Use `lucide-react` icons (`<ArrowRight />`, `<X />`).

---

## 5. Dates, Times, Numbers & Currency

1. **Dates:** Always use **`en-GB` short-month format** (`30 Nov 2026` via `formatDisplayDate()` in `src/lib/ui-badges.ts`). Never call bare `.toLocaleDateString()`.
2. **Date and Time:** Format as `30 Nov 2026, 14:30` (24-hour clock `HH:mm` via `formatDisplayDateTime()` / `formatDisplayTime()` in `src/lib/ui-badges.ts`; omit seconds unless viewing technical security audit timestamps).
3. **Weekdays:** Display `Monday`–`Friday` (never `MONDAY`–`FRIDAY`).
4. **Currency (NGN):**
   - Always format monetary values with `formatNairaFromKobo(amountKobo)` from `src/lib/ui-badges.ts` (`₦15,000.00`).
   - Always label Naira input fields explicitly with **`(NGN)`** (for example, `Tuition amount (NGN)`).
   - Never expose kobo units or field keys like `amountDueKobo` in user-facing labels or validation messages.
5. **Counts & Tables:** Apply `tabular-nums` alignment on numeric columns (marks, percentages, invoice amounts, counts).

---

## 6. Navigation & Page Structure

### 6.1 Portal & Header Standards
- **Sticky Top Header:** Display page title, optional concise subtitle (hidden below desktop width when tight), `Super Admin Hub` switch link (only for `isSuperAdmin`), notification bell, theme toggle, and clean role pill (`Super Admin`, `Admin`, `Teacher`, `Boarding Staff`, `Clinic Staff`, `Parent`).
- **Sidebar Footer / Portal Title:** Always display the canonical portal name (`Super Admin Portal`, `Admin Portal`, `Teacher Portal`, `Boarding Portal`, `Clinic Portal`, `Parent Portal`), never `role.replace('_', ' ')`.
- **Sidebar Nav Labels:** Keep to **1–3 words** max; avoid redundant qualifiers (`Class` / `House` prefixes when the portal already establishes context):

| Module | Canonical Sidebar Label |
|---|---|
| Overview | `Dashboard` |
| Students | `Students` |
| Staff | `Staff` |
| Academics & Grading | `Academics` |
| Lesson Notes, Assignments & Exam Banks | `Exams & Notes` (or `Question Banks` / `Academics` per role) |
| Classroom & Boarding Attendance | `Attendance` |
| Fees & Invoices | `Fees & Finance` |
| Boarding Houses & Exeats | `Boarding & Exeats` |
| School Clinic | `Medical Reports` |
| Conduct Summaries | `Conduct Reports` |
| Daily Merits & Incidents | `Behaviour Logs` |
| School Notices & Messages | `Announcements` |
| QR Identification | `ID Cards` |
| Gate Movement | `Gate Passes` |
| Celebrations | `Birthdays` |
| Parent-Teacher Association | `PTA Meetings` |
| Lockers & School Property | `Lockers & Inventory` |
| Authority Stamps | `Authority Stamps` |
| Role Governance & Audit Logs | `Governance` |

*(Where a portal separates sub-routes—such as Teacher's `Assessments`, `Lesson Notes`, `Question Banks`, and `Timetable`—each label stays 1–2 clear words without parenthetical tags.)*

### 6.2 Page Titles, Subtitles & Summary Cards
- **Page Title (`<h1>`):** 1–4 concise words naming the screen (`Students`, `Fee Invoices`, `Boarding Houses`, `Exam Question Banks`).
- **Page Subtitle:**
  - **Never** repeat the school name inside subtitles on every dashboard page.
  - Use **at most 1 short line** (<= 10 words) stating the screen's core purpose, or **omit the subtitle entirely** when the `<h1>` is self-explanatory.
  - Good: `Track daily classroom and boarding attendance.`
  - Avoid: `Pearlville Secondary School — Manage student records, enrolment details, guardian links, class transfers and attendance status across active terms.`
- **Dashboard Metric Cards:** Maximum 3 elements per card: metric label (`Pending exeats`), value (`4`), and at most 1 brief status delta (`2 overdue` or omit). Never place explanatory paragraphs inside KPI cards.

---

## 7. Buttons & Actions

- **Pattern:** `Verb + Noun` in **sentence case**, ideally **2–3 words**.
- **Specific over generic:**
  - Use `Save changes`, `Create invoice`, `Add student`, `Approve pass`, `Record payment`, `Publish results`, `Download PNG`, `Export PDF`.
  - Avoid `Submit`, `Click here`, `Proceed`, `Manage`, `Perform action`, or bare `Action`.
- **Table Row Actions:** Keep row action buttons compact (`View`, `Edit`, `Approve`, `Revoke`, `Print`) or group secondary actions cleanly rather than repeating long phrases in every row.
- **Loading States:** Use concise present-participle labels (`Saving...`, `Approving...`, `Generating...`, `Signing in...`) and disable the control while pending.
- **Destructive Actions:** Name the exact outcome (`Revoke card`, `Deactivate staff`, `Reject request`, `Delete template`, `Cancel exeat`).

---

## 8. Forms, Field Labels & Validation

1. **Visible `<label htmlFor="...">` Required:** Every input, select, and textarea must have a persistent visible label connected via `htmlFor` and matching `id`. Never use placeholders as a substitute for labels.
2. **Helper Text Budget:**
   - **Omit helper text** on obvious fields (`First name`, `Last name`, `Email address`, `Password`, `Class arm`, `Term`).
   - Add a **single short helper line** (<= 12 words) **only** when format rules, privacy boundaries, or side effects are non-obvious (for example, `"Saved as a private clinic alert; hidden from teachers and parents."`).
3. **Placeholders:** Show only short examples or search prompts (`e.g. PV/2026/014`, `Search by name or reg no...`). Never put multi-sentence instructions inside placeholders.
4. **Currency Inputs:** Include `(NGN)` in every monetary input label (`Payment amount (NGN)`).
5. **Conditional Inputs:** Reveal conditional inputs only when selected (`"Custom destination details"` appears only when destination is `Other`).
6. **Validation Messages:**
   - Display inline next to or immediately beneath the field using clear cause + fix (`"Enter an amount greater than 0."`, `"Select an approving staff member."`).
   - Never expose raw variable names (`amountDueKobo`) or database errors.

---

## 9. Tables & Status Badges

### 9.1 Table Headers
- Keep headers to **1–3 words** (`Student`, `Reg No`, `Class arm`, `House`, `Amount`, `Balance`, `Status`, `Date`).
- Combine tightly paired identifiers cleanly (e.g., student name on line 1, `Reg No` in muted text below) instead of wide repeated text columns.

### 9.2 Human-Readable Status Badges
Never render database enum strings verbatim (`PENDING_REVIEW`, `REVISION_REQUESTED`, `ACTIVE`, `NOT_YET_STAMPED`, `NOT_ATTENDING`). Map all enums to concise Sentence-case chips paired with appropriate semantic colours from `src/lib/ui-badges.ts`:

| Domain | Raw Enum / State | Canonical UI Badge |
|---|---|---|
| Review & Approval | `DRAFT` / `PENDING` / `PENDING_REVIEW` | `Draft` / `Pending` / `Pending review` |
| Review & Approval | `REVISION_REQUESTED` / `APPROVED` / `REJECTED` | `Needs revision` / `Approved` / `Rejected` |
| Publishing | `PUBLISHED` / `UNPUBLISHED` | `Published` / `Draft` |
| Fees & Invoices | `PAID` / `PARTIAL` / `UNPAID` / `OVERDUE` | `Paid` / `Part paid` / `Unpaid` / `Overdue` |
| Exeat & Boarding | `OUT` / `RETURNED` / `OVERDUE` / `CANCELLED` | `Out on exeat` / `Returned` / `Overdue` / `Cancelled` |
| Accounts & Cards | `ACTIVE` / `INACTIVE` / `SUSPENDED` / `REVOKED` | `Active` / `Inactive` / `Suspended` / `Revoked` |
| Authority Stamps | `STAMPED` / `NOT_YET_STAMPED` / `UNASSIGNED` | `Stamped` / `Not stamped` / `No stamp rule` |
| PTA Attendance | `ATTENDING` / `MAYBE` / `NOT_ATTENDING` | `Attending` / `Tentative` / `Not attending` |

---

## 10. System Messages, Modals & States

### 10.1 Toast & Inline Feedback
- **Success:** Concise past tense (`"Payment recorded."`, `"Report published to parents."`, `"Authority stamp activated."`).
- **Recoverable Error:** Plain explanation + next step (`"Unable to save grades. Check your connection and try again."`). Never say `"honest FAILED"` or show raw stack/status details.
- **Loading States:** Simple, predictable (`Loading records...`, `Generating PDF...`).

### 10.2 Empty States
- Keep to **1 short statement + 1 optional action**:
  - `"No invoices found for this term."`
  - `"No pending parent requests."`
  - With action when relevant: `"No exeats match your filters."` + `Clear filters` button.

### 10.3 Confirmation Modals (No Browser Popups)
- **Never use `window.confirm()`, `window.alert()`, or `window.prompt()`** for school operations.
- Every destructive or high-impact action uses an accessible modal dialog with:
  1. **Specific question title:** `Revoke student ID card?` / `Deactivate staff account?`
  2. **One-sentence impact:** `"Amaka Okafor will be blocked from scanning this card at the school gate."`
  3. **Explicit paired buttons:** `Cancel` + action verb (`Revoke card`, `Deactivate account`), never `OK` or `Yes`.

---

## 11. Icons, Symbols & Accessibility Standards

1. **Zero Emojis:** Do not use Unicode emojis anywhere in dashboards, banners, buttons, empty states, emails, or printable views.
2. **Icons via `lucide-react` Only:** Use consistent vector icons (`w-4 h-4` inline in buttons/nav, `w-5 h-5` in headers/cards). Never place raw `&times;`, `->`, `✓`, or ASCII punctuation symbols where an icon belongs; use `<X />`, `<ArrowRight />`, `<Check />`.
3. **Accessible Icon Controls:**
   - Decorative icons beside visible button/link text must carry `aria-hidden="true"`.
   - Icon-only buttons (`Close`, `Delete`, `Print`, `Download`, `Previous month`, `Next month`, `Switch theme`) must declare a clear `aria-label`.
4. **Semantic Roles & Live Feedback:**
   - Modals: `role="dialog"`, `aria-modal="true"`, and `aria-labelledby`.
   - Inline alerts and errors: `role="alert"` (critical errors) or `aria-live="polite"` (save confirmations/toasts).
   - Toggle switches and filter pills: `aria-pressed` or `role="switch"` with `aria-checked`.
   - Tabs: `role="tablist"`, `role="tab"`, and `aria-selected`.
5. **Light & Dark Contrast:** Preserve Pearlville theme tokens in `src/app/variables.css` and ensure every status badge, muted helper line, and error message meets WCAG AA contrast in both light and dark modes.

---

## 12. Preserved Legal, Privacy, Financial & Safety Copy

Batches 3–10 and all future changes must **never delete** the core meaning of these safeguards. Simplify wording for readability and strip internal rule IDs, while keeping the protection clear:

| Area | Mandatory Protection to Preserve |
|---|---|
| **Minor Health Privacy (NDPA 2023)** | Clear disclosure that minor clinical reports and medical alerts follow Nigeria Data Protection Act (NDPA 2023) safeguards and restricted guardian viewing rules. |
| **Clinic & Boarding Medical Notes Scope** | Clear notice that confidential staff medical notes are visible only to authorised Admin, Clinic, and Boarding staff — never teachers or unauthorised viewers. |
| **Report Card Publishing Gate** | Clear distinction between `Draft` scores (staff only) and `Published` results visible in the Parent Portal. |
| **Parent Registration Gate** | Clear explanation that linking a child requires a valid single-use invite code or administrator approval. |
| **Birthday Minor Privacy** | Clear note that student birth years are hidden on public birthday cards and notices. |
| **Boarding Exeat Accountability** | Clear display of which authorised staff member approved each exeat, and overdue return visibility. |
| **PTA Q&A Privacy & Anonymisation** | Clear option/disclosure before parents submit named vs anonymised PTA questions. |
| **Confidential Exam Papers** | Standard concise confidentiality marking on generated examination papers and question banks. |
| **Fee Currency & Reconciliation** | Explicit `(NGN)` input units and clear payment reference / receipt confirmation rules. |
| **Authority Stamp Control** | Clear confirmation warning before activating, suspending, replacing, or revoking an official school stamp. |

---

## 13. Before & After Reference Examples (Pearlville Patterns)

| Location / Pattern | Before (Cluttered / Inconsistent) | After (Clean Standard) |
|---|---|---|
| **Header / Portal Switcher** | `BOARDING_STAFF PORTAL` / `Admin Workspace` / `Ward Portal` | `Boarding Portal` / `Admin Portal` / `Parent Portal` |
| **Dashboard Subtitle** | `Pearlville Secondary School — Manage all active student enrolment, arm transfers, house assignments, guardian contacts and records across the current session.` | `Manage student records, classes, and parent links.` |
| **Navigation Parity** | `Class Lockers & Items` (Teacher) / `House Lockers & Items` (Boarding) / `Lockers & Inventory` (Admin) | `Lockers & Inventory` (every portal) |
| **Enum Status Badge** | `PENDING_REVIEW` / `REVISION_REQUESTED` / `NOT_YET_STAMPED` | `Pending review` / `Needs revision` / `Not stamped` |
| **Date Display** | `11/30/2026` (browser-dependent) | `30 Nov 2026` |
| **Fee Input & Error** | `Amount (kobo)` + `"Invalid amountDueKobo payload"` | `Payment amount (NGN)` + `"Enter a payment amount greater than 0."` |
| **Pluralisation** | `"Select student(s) and enter reason"` | `"Select students and enter a reason."` |
| **Developer Leak** | `"Post /api/birthdays/cron failed with honest FAILED"` | `"Unable to schedule birthday reminders. Try again shortly."` |
| **Confirmation** | `window.confirm("Are you sure you want to delete/revoke?")` | Accessible modal: **`Revoke ID card?`** · `"This student can no longer use this card at the school gate."` · `[Cancel] [Revoke card]` |
| **Action Button** | `Click Here to Submit Form Changes` | `Save changes` |

---

## 14. Pre-Merge Content QA Checklist

Review every new or updated page, modal, table, and API error against these 6 questions before merging:

1. **Word choice:** Does every term match Section 3 (`Parent` / `Child` / `Student` / `Registration Number` / `Class Arm` / `Boarding House` / `Behaviour Logs` / `Conduct Reports` / `Lesson Note` / `Lockers & Inventory` / `Authority Stamp`) in British English?
2. **Scannability:** Is the page subtitle omitted or <= 10 words, and is every button a `2–3` word sentence-case `Verb + Noun`?
3. **Zero clutter & zero leaks:** Have unnecessary field helper paragraphs, `(s)` pluralisations, emojis, raw enums, and developer/rule IDs (`FR25`, camelCase field names, API paths) been removed?
4. **Formatting consistency:** Do all dates use `'en-GB'` (`30 Nov 2026`), all money values use `formatNairaFromKobo` / `(NGN)`, and all icon buttons use `lucide-react` + `aria-label`?
5. **Accessibility:** Does every input have an associated `<label htmlFor>`, every modal use `role="dialog"`, and every critical error use `role="alert"`?
6. **Essential protections intact:** Are required NDPA/clinic privacy boundaries, parent approval gates, fee units, exam confidentiality notices, and stamp change confirmations preserved accurately?
