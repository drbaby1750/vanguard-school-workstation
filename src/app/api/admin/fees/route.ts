import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiAuth } from '@/lib/session';
import { getRequestIp, recordAuditLog } from '@/lib/audit';
import { logServerError } from '@/lib/logger';

// Keep kobo amounts safely under Postgres INT4 (2,147,483,647) to prevent overflow
const MAX_SAFE_KOBO_AMOUNT = 2_000_000_000;

export async function GET(request: NextRequest) {
  const { session, error } = await requireApiAuth(['ADMIN'], {
    permission: 'MANAGE_FEES',
    moduleKey: 'FEES',
  });
  if (error) return error;

  const { searchParams } = new URL(request.url);
  const classArmId = searchParams.get('classArmId') || undefined;
  const termId = searchParams.get('termId') || undefined;

  const [invoices, terms, classArms, students] = await Promise.all([
    prisma.feeInvoice.findMany({
      where: {
        student: {
          schoolId: session.schoolId,
          ...(classArmId ? { classArmId } : {}),
        },
        ...(termId ? { termId } : {}),
      },
      include: {
        student: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            regNumber: true,
            isBoarder: true,
            classArm: { select: { id: true, label: true } },
          },
        },
        term: {
          select: {
            id: true,
            label: true,
            session: { select: { id: true, label: true } },
          },
        },
        payments: {
          orderBy: { recordedAt: 'desc' },
        },
      },
      orderBy: { createdAt: 'desc' },
    }),
    prisma.term.findMany({
      where: { session: { schoolId: session.schoolId } },
      include: { session: { select: { id: true, label: true } } },
      orderBy: { startDate: 'desc' },
    }),
    prisma.classArm.findMany({
      where: { schoolId: session.schoolId },
      select: { id: true, label: true },
      orderBy: { label: 'asc' },
    }),
    prisma.student.findMany({
      where: { schoolId: session.schoolId },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        regNumber: true,
        isBoarder: true,
        classArm: { select: { id: true, label: true } },
      },
      orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
    }),
  ]);

  return NextResponse.json({ invoices, terms, classArms, students });
}

export async function POST(request: NextRequest) {
  const { session, error } = await requireApiAuth(['ADMIN'], {
    permission: 'MANAGE_FEES',
    moduleKey: 'FEES',
  });
  if (error) return error;

  try {
    const body = await request.json();
    const action = typeof body?.action === 'string' ? body.action : '';

    if (action === 'CREATE_INVOICE') {
      const studentId = typeof body?.studentId === 'string' ? body.studentId : '';
      const termId = typeof body?.termId === 'string' ? body.termId : '';
      const amountDueKobo = Math.round(Number(body?.amountDueKobo));

      if (
        !studentId ||
        !termId ||
        !Number.isSafeInteger(amountDueKobo) ||
        amountDueKobo <= 0 ||
        amountDueKobo > MAX_SAFE_KOBO_AMOUNT
      ) {
        return NextResponse.json(
          { error: 'Select a student, term, and enter a fee amount greater than 0.' },
          { status: 400 }
        );
      }

      const [student, term] = await Promise.all([
        prisma.student.findUnique({
          where: { id: studentId },
          select: { id: true, schoolId: true },
        }),
        prisma.term.findUnique({
          where: { id: termId },
          select: { id: true, session: { select: { schoolId: true } } },
        }),
      ]);

      if (!student || student.schoolId !== session.schoolId || !term || term.session.schoolId !== session.schoolId) {
        return NextResponse.json({ error: 'Invalid student or term' }, { status: 400 });
      }

      const duplicate = await prisma.feeInvoice.findFirst({
        where: { studentId, termId },
        select: { id: true },
      });
      if (duplicate) {
        return NextResponse.json(
          { error: 'A fee invoice already exists for this student in the selected term.' },
          { status: 409 }
        );
      }

      const invoice = await prisma.feeInvoice.create({
        data: {
          studentId,
          termId,
          amountDue: amountDueKobo,
        },
        include: {
          student: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              regNumber: true,
              isBoarder: true,
              classArm: { select: { id: true, label: true } },
            },
          },
          term: { select: { id: true, label: true } },
          payments: true,
        },
      });

      return NextResponse.json({ invoice }, { status: 201 });
    }

    if (action === 'BULK_CREATE_INVOICES') {
      const termId = typeof body?.termId === 'string' ? body.termId : '';
      const classArmId =
        typeof body?.classArmId === 'string' && body.classArmId && body.classArmId !== 'ALL'
          ? body.classArmId
          : undefined;
      const dayAmountDueKobo = Math.round(Number(body?.dayAmountDueKobo));
      const boardingDifferentialKobo = Math.round(
        Number(body?.boardingDifferentialKobo ?? 0)
      );

      if (
        !termId ||
        !Number.isSafeInteger(dayAmountDueKobo) ||
        dayAmountDueKobo <= 0 ||
        !Number.isSafeInteger(boardingDifferentialKobo) ||
        boardingDifferentialKobo < 0 ||
        dayAmountDueKobo + boardingDifferentialKobo > MAX_SAFE_KOBO_AMOUNT
      ) {
        return NextResponse.json(
          {
            error:
              'termId, positive dayAmountDueKobo, and valid non-negative boardingDifferentialKobo within limit are required.',
          },
          { status: 400 }
        );
      }

      const term = await prisma.term.findUnique({
        where: { id: termId },
        select: { id: true, session: { select: { schoolId: true } } },
      });
      if (!term || term.session.schoolId !== session.schoolId) {
        return NextResponse.json({ error: 'Selected term is invalid' }, { status: 400 });
      }

      if (classArmId) {
        const arm = await prisma.classArm.findFirst({
          where: { id: classArmId, schoolId: session.schoolId },
          select: { id: true },
        });
        if (!arm) {
          return NextResponse.json({ error: 'Selected class arm is invalid' }, { status: 400 });
        }
      }

      const [targetStudents, existingInvoices] = await Promise.all([
        prisma.student.findMany({
          where: {
            schoolId: session.schoolId,
            ...(classArmId ? { classArmId } : {}),
          },
          select: { id: true, isBoarder: true },
        }),
        prisma.feeInvoice.findMany({
          where: {
            termId,
            student: {
              schoolId: session.schoolId,
              ...(classArmId ? { classArmId } : {}),
            },
          },
          select: { studentId: true },
        }),
      ]);

      const invoicedStudentIds = new Set(existingInvoices.map((i) => i.studentId));
      const toCreate = targetStudents.filter((s) => !invoicedStudentIds.has(s.id));

      if (toCreate.length > 0) {
        await prisma.$transaction(
          toCreate.map((s) =>
            prisma.feeInvoice.create({
              data: {
                studentId: s.id,
                termId,
                amountDue: s.isBoarder
                  ? dayAmountDueKobo + boardingDifferentialKobo
                  : dayAmountDueKobo,
              },
            })
          )
        );
      }

      await recordAuditLog({
        schoolId: session.schoolId,
        actorId: session.userId,
        actorName: session.name,
        actorRole: session.role,
        action: 'FEE_BULK_INVOICE_CREATE',
        targetType: 'FeeInvoice',
        targetId: termId,
        summary: `Generated ${toCreate.length} bulk term fee ${toCreate.length === 1 ? 'invoice' : 'invoices'}`,
        metadata: { termId, classArmId, createdCount: toCreate.length },
        ipAddress: getRequestIp(request),
      });

      return NextResponse.json(
        {
          createdCount: toCreate.length,
          skippedCount: targetStudents.length - toCreate.length,
        },
        { status: 201 }
      );
    }

    if (action === 'RECORD_PAYMENT') {
      const invoiceId = typeof body?.invoiceId === 'string' ? body.invoiceId : '';
      const amountPaidKobo = Math.round(Number(body?.amountPaidKobo));
      const method =
        typeof body?.method === 'string' && body.method.trim()
          ? body.method.trim()
          : 'Bank Transfer';
      const reference =
        typeof body?.reference === 'string' && body.reference.trim()
          ? body.reference.trim()
          : null;

      if (
        !invoiceId ||
        !Number.isSafeInteger(amountPaidKobo) ||
        amountPaidKobo <= 0 ||
        amountPaidKobo > MAX_SAFE_KOBO_AMOUNT
      ) {
        return NextResponse.json(
          { error: 'Select an invoice and enter a payment amount greater than 0.' },
          { status: 400 }
        );
      }

      const txResult = await prisma.$transaction(
        async (tx) => {
          // Row-level lock prevents concurrent double-click / race overpayments
          await tx.$executeRaw`SELECT "id" FROM "FeeInvoice" WHERE "id" = ${invoiceId} FOR UPDATE`;

          const invoice = await tx.feeInvoice.findUnique({
            where: { id: invoiceId },
            select: {
              id: true,
              amountDue: true,
              student: { select: { schoolId: true, firstName: true, lastName: true, regNumber: true } },
              payments: { select: { amountPaid: true } },
            },
          });

          if (!invoice || invoice.student.schoolId !== session.schoolId) {
            return { error: NextResponse.json({ error: 'Fee invoice not found' }, { status: 404 }) };
          }

          const paidSoFar = invoice.payments.reduce((sum, p) => sum + p.amountPaid, 0);
          const remaining = Math.max(invoice.amountDue - paidSoFar, 0);

          if (remaining <= 0) {
            return {
              error: NextResponse.json(
                { error: 'This fee invoice is already paid in full.' },
                { status: 400 }
              ),
            };
          }

          if (amountPaidKobo > remaining) {
            const remainingNaira = (remaining / 100).toLocaleString('en-NG', {
              minimumFractionDigits: 2,
              maximumFractionDigits: 2,
            });
            return {
              error: NextResponse.json(
                { error: `Payment exceeds remaining balance of ₦${remainingNaira}.` },
                { status: 400 }
              ),
            };
          }

          const payment = await tx.payment.create({
            data: {
              invoiceId,
              amountPaid: amountPaidKobo,
              method,
              reference,
            },
          });

          return { payment, invoice };
        },
        { maxWait: 15000, timeout: 30000 }
      );

      if ('error' in txResult && txResult.error) {
        return txResult.error;
      }

      await recordAuditLog({
        schoolId: session.schoolId,
        actorId: session.userId,
        actorName: session.name,
        actorRole: session.role,
        action: 'FEE_PAYMENT_RECORD',
        targetType: 'Payment',
        targetId: txResult.payment.id,
        summary: `Recorded ₦${(amountPaidKobo / 100).toLocaleString('en-NG', { minimumFractionDigits: 2 })} (${method}) for ${txResult.invoice.student.firstName} ${txResult.invoice.student.lastName}`,
        metadata: { invoiceId, amountPaidKobo, method, reference },
        ipAddress: getRequestIp(request),
      });

      return NextResponse.json({ payment: txResult.payment }, { status: 201 });
    }

    return NextResponse.json({ error: 'Unsupported fee action' }, { status: 400 });
  } catch (err) {
    logServerError('POST /api/admin/fees', err);
    return NextResponse.json({ error: 'Failed to process fee operation' }, { status: 500 });
  }
}
