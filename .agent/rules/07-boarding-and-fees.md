---
trigger: model_decision
description: Apply when working on boarding houses, room/bed allocations, exeat approvals and returns, student medical notes, fee structures, fee invoices, payment recording, or financial reports.
---

# Boarding Operations, Exeats & Fee Reconciliation

## Boarding & Hostel Management (PRD FR21–FR25)
1. **Boarder Flag Gate**: Only students with `Student.isBoarder === true` can be assigned a `HostelAssignment` (room & bed) or issued an `Exeat`. Reject attempts to allocate beds or log exeats for day students (`isBoarder: false`) with `400`.
2. **House-Scoped Boarding Staff**: Every `BOARDING_STAFF` user is bound to `Staff.hostelHouseId`. Queries and mutations in `/api/boarding/*` must verify the student's `HostelAssignment.houseId === staff.hostelHouseId` (returning `403` otherwise).
3. **Mandatory Named Exeat Approver (PRD FR23)**:
   - `Exeat.approvingStaffId` must never be null or blank. Derive it from the authenticated approving staff session (or validate an explicit active staff ID for admin entries).
   - Required fields on exeat creation: `studentId`, `requestedBy`, `approvingStaffId`, `departedAt`, `expectedReturnAt` (with `expectedReturnAt > departedAt`).
4. **Return Logging & Overdue Flagging (PRD FR24)**:
   - Returning from exeat (`/api/boarding/exeats/[id]/return`) sets `returnedAt = new Date()` and closes the open exeat.
   - An exeat is **overdue** whenever `returnedAt === null && new Date(expectedReturnAt) < new Date()`. Overdue exeats must be prominently flagged in crimson across both Boarding Staff and Admin views.
5. **Medical Notes Privacy (PRD FR25)**:
   - `Student.medicalNotes` may be read/edited only by `ADMIN` and house-scoped `BOARDING_STAFF`.

## Fees & Payment Reconciliation (PRD FR16–FR20)
1. **Integer Kobo Accounting**:
   - Store all currency values (`FeeInvoice.amountDue`, `Payment.amountPaid`) as integer **kobo** (`amountNGN * 100`). Never store floating-point currency in the database.
   - Format amounts in UI with `₦` (`Intl.NumberFormat('en-NG', { style: 'currency', currency: 'NGN' })` after dividing by `100`).
2. **Invoicing & Payments**:
   - Support term-scoped invoices per student (`FeeInvoice` linked to `studentId` and `termId`), including boarding-fee differentials for boarders.
   - Support full and partial payments (`Payment`) with `method` (e.g., `"Bank Transfer"`, `"Cash"`, `"POS"`) and optional external `reference` (e.g., bank transaction ref).
   - Validate `amountPaid > 0` and compute outstanding balance dynamically as `amountDue - sum(payments.amountPaid)`.
   - Highlight unpaid or partially paid balances clearly in admin reports and the parent portal.
3. **v1 Payment Boundary**: Record manual payments and external references only; do not integrate live payment processor SDKs unless explicitly scoped for a post-v1 release.
