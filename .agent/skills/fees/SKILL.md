---
name: fees
description: >-
  Use this skill when working on term fee structures, student fee invoices,
  manual payment reconciliation, bank transfer references, or kobo-to-NGN
  financial reporting.
---

# Fees, Invoicing & Payment Reconciliation Skill

## Overview
Manages student fee invoicing, partial and full payment recording, and outstanding balance calculation in kobo.

## Key Files
- `src/app/api/admin/fees/route.ts`
- `src/app/dashboard/admin/fees/page.tsx`
- `src/lib/ui-badges.ts` (`formatNairaFromKobo`)

## Workflow & Guardrails
1. **Integer Kobo Storage (PRD FR16–FR20)**:
   - Store `FeeInvoice.amountDue` and `Payment.amountPaid` as integer kobo (`Math.round(amountNaira * 100)`).
   - Format for display using `formatNairaFromKobo(amountKobo)`.
2. **Manual Reconciliation**:
   - Support partial payments, cash, POS, and bank transfer reference strings (`Payment.reference`).
   - Compute outstanding balance dynamically as `Math.max(amountDue - sum(payments.amountPaid), 0)`.
   - Do not integrate external payment processor SDKs in v1 unless explicitly requested.

## Verification
- Run `npx tsc --noEmit` and verify invoice creation and partial payment balance updates on `/dashboard/admin/fees`.
