import { NextRequest, NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { prisma } from '@/lib/prisma';
import { requireApiAuth } from '@/lib/session';
import { getRequestIp, recordAuditLog } from '@/lib/audit';
import { parseCsv } from '@/lib/csv-utils';
import { logServerError } from '@/lib/logger';
import {
  generateTemporaryPassword,
  isValidEmail,
  normalizeEmail,
} from '@/lib/password-utils';

const MAX_CSV_BYTES = 512 * 1024; // 512 KB
const MAX_ROWS_PER_IMPORT = 500;

type ColumnField =
  | 'firstName'
  | 'lastName'
  | 'regNumber'
  | 'classArm'
  | 'dateOfBirth'
  | 'isBoarder'
  | 'guardianName'
  | 'guardianEmail'
  | 'guardianPhone'
  | 'medicalNotes';

const HEADER_ALIASES: Record<string, ColumnField> = {
  firstname: 'firstName',
  givenname: 'firstName',
  lastname: 'lastName',
  surname: 'lastName',
  familyname: 'lastName',
  regnumber: 'regNumber',
  regno: 'regNumber',
  registrationnumber: 'regNumber',
  registrationno: 'regNumber',
  admissionnumber: 'regNumber',
  admissionno: 'regNumber',
  classarm: 'classArm',
  class: 'classArm',
  arm: 'classArm',
  dateofbirth: 'dateOfBirth',
  dob: 'dateOfBirth',
  birthdate: 'dateOfBirth',
  isboarder: 'isBoarder',
  boarder: 'isBoarder',
  boarding: 'isBoarder',
  boardingstatus: 'isBoarder',
  status: 'isBoarder',
  guardianname: 'guardianName',
  parentname: 'guardianName',
  guardian: 'guardianName',
  guardianemail: 'guardianEmail',
  parentemail: 'guardianEmail',
  email: 'guardianEmail',
  guardianphone: 'guardianPhone',
  parentphone: 'guardianPhone',
  phone: 'guardianPhone',
  medicalnotes: 'medicalNotes',
  medicalnote: 'medicalNotes',
  medical: 'medicalNotes',
};

function normalizeKey(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function parseBoarderFlag(raw: string): boolean {
  const normalized = raw.trim().toLowerCase();
  return (
    normalized === 'true' ||
    normalized === 'yes' ||
    normalized === '1' ||
    normalized === 'boarder' ||
    normalized === 'boarding' ||
    normalized === 'boarding student'
  );
}

interface ParsedStudentRow {
  rowNumber: number;
  firstName: string;
  lastName: string;
  regNumber: string;
  classArmId: string;
  classArmLabel: string;
  dateOfBirth: Date | null;
  isBoarder: boolean;
  guardianName: string;
  guardianEmail: string;
  guardianPhone: string;
  medicalNotes: string | null;
}

interface RowError {
  rowNumber: number;
  regNumber: string;
  reason: string;
}

export async function POST(request: NextRequest) {
  const { session, error } = await requireApiAuth(['ADMIN'], {
    permission: 'MANAGE_STUDENTS',
    moduleKey: 'ADMISSIONS',
  });
  if (error) return error;

  try {
    const body = await request.json().catch(() => null);
    const csvText = typeof body?.csvText === 'string' ? body.csvText : '';
    const dryRun = body?.dryRun !== false; // default safe dryRun unless explicitly false

    if (!csvText.trim()) {
      return NextResponse.json(
        { error: 'Please upload or paste a non-empty CSV file.' },
        { status: 400 }
      );
    }

    if (Buffer.byteLength(csvText, 'utf8') > MAX_CSV_BYTES) {
      return NextResponse.json(
        { error: 'CSV payload exceeds the 512 KB per-import limit.' },
        { status: 400 }
      );
    }

    const matrix = parseCsv(csvText);
    if (matrix.length < 2) {
      return NextResponse.json(
        { error: 'CSV must include a header row and at least one student row.' },
        { status: 400 }
      );
    }

    const dataRows = matrix.slice(1);
    if (dataRows.length > MAX_ROWS_PER_IMPORT) {
      return NextResponse.json(
        {
          error: `Import limited to ${MAX_ROWS_PER_IMPORT} students per upload (found ${dataRows.length}). Split into smaller batches.`,
        },
        { status: 400 }
      );
    }

    const headerRow = matrix[0];
    const colIndex: Partial<Record<ColumnField, number>> = {};
    headerRow.forEach((rawHeader, idx) => {
      const mapped = HEADER_ALIASES[normalizeKey(rawHeader)];
      if (mapped && colIndex[mapped] === undefined) {
        colIndex[mapped] = idx;
      }
    });

    const missingRequiredHeaders = (
      ['firstName', 'lastName', 'regNumber', 'classArm'] as ColumnField[]
    ).filter((col) => colIndex[col] === undefined);

    if (missingRequiredHeaders.length > 0) {
      return NextResponse.json(
        {
          error: `Missing required CSV column(s): ${missingRequiredHeaders.join(', ')}. Expected headers like: firstName,lastName,regNumber,classArm,isBoarder,guardianName,guardianEmail,guardianPhone`,
        },
        { status: 400 }
      );
    }

    const [classArms, existingStudents] = await Promise.all([
      prisma.classArm.findMany({
        where: { schoolId: session.schoolId },
        select: { id: true, label: true },
      }),
      prisma.student.findMany({
        select: { regNumber: true },
      }),
    ]);

    const classArmLookup = new Map<string, { id: string; label: string }>();
    for (const arm of classArms) {
      classArmLookup.set(normalizeKey(arm.label), arm);
    }
    const existingRegNumbers = new Set(
      existingStudents.map((s) => s.regNumber.trim().toUpperCase())
    );
    const seenInFile = new Set<string>();

    const validRows: ParsedStudentRow[] = [];
    const errors: RowError[] = [];

    const readCell = (row: string[], field: ColumnField): string => {
      const idx = colIndex[field];
      if (idx === undefined) return '';
      return (row[idx] ?? '').trim();
    };

    dataRows.forEach((row, index) => {
      const rowNumber = index + 2; // 1-based including header
      const firstName = readCell(row, 'firstName');
      const lastName = readCell(row, 'lastName');
      const regNumber = readCell(row, 'regNumber').toUpperCase();
      const classArmRaw = readCell(row, 'classArm');
      const dobRaw = readCell(row, 'dateOfBirth');
      const isBoarder = parseBoarderFlag(readCell(row, 'isBoarder'));
      const guardianName = readCell(row, 'guardianName');
      const guardianEmail = normalizeEmail(readCell(row, 'guardianEmail'));
      const guardianPhone = readCell(row, 'guardianPhone') || '+234 800 000 0000';
      const medicalNotesRaw = readCell(row, 'medicalNotes');
      const medicalNotes = medicalNotesRaw ? medicalNotesRaw : null;

      const reasons: string[] = [];
      if (!firstName) reasons.push('Missing firstName');
      if (!lastName) reasons.push('Missing lastName');
      if (!regNumber) reasons.push('Missing regNumber');

      const matchedArm = classArmRaw
        ? classArmLookup.get(normalizeKey(classArmRaw))
        : undefined;
      if (!matchedArm) {
        reasons.push(
          classArmRaw
            ? `Unknown class arm "${classArmRaw}"`
            : 'Missing classArm'
        );
      }

      if (regNumber) {
        if (existingRegNumbers.has(regNumber)) {
          reasons.push(`Registration number "${regNumber}" already exists`);
        } else if (seenInFile.has(regNumber)) {
          reasons.push(`Duplicate registration number "${regNumber}" in CSV`);
        }
      }

      let parsedDob: Date | null = null;
      if (dobRaw) {
        const d = new Date(dobRaw);
        if (Number.isNaN(d.getTime())) {
          reasons.push(`Invalid dateOfBirth "${dobRaw}" (use YYYY-MM-DD)`);
        } else {
          parsedDob = d;
        }
      }

      if (guardianEmail && !isValidEmail(guardianEmail)) {
        reasons.push(`Invalid guardianEmail "${guardianEmail}"`);
      }

      if (reasons.length > 0 || !matchedArm) {
        errors.push({
          rowNumber,
          regNumber: regNumber || '(blank)',
          reason: reasons.join('; '),
        });
        return;
      }

      seenInFile.add(regNumber);
      validRows.push({
        rowNumber,
        firstName,
        lastName,
        regNumber,
        classArmId: matchedArm.id,
        classArmLabel: matchedArm.label,
        dateOfBirth: parsedDob,
        isBoarder,
        guardianName,
        guardianEmail,
        guardianPhone,
        medicalNotes,
      });
    });

    if (dryRun) {
      return NextResponse.json({
        dryRun: true,
        totalRows: dataRows.length,
        validCount: validRows.length,
        errorCount: errors.length,
        availableClassArms: classArms.map((a) => a.label),
        previewRows: validRows.slice(0, 25).map((r) => ({
          rowNumber: r.rowNumber,
          firstName: r.firstName,
          lastName: r.lastName,
          regNumber: r.regNumber,
          classArm: r.classArmLabel,
          isBoarder: r.isBoarder,
          guardianName: r.guardianName,
          guardianEmail: r.guardianEmail,
        })),
        errors,
      });
    }

    if (validRows.length === 0) {
      return NextResponse.json(
        {
          error: 'No valid rows available to import. Fix the CSV errors first.',
          totalRows: dataRows.length,
          importedCount: 0,
          skippedCount: errors.length,
          errors,
        },
        { status: 400 }
      );
    }

    // Look up any existing guardians referenced in the CSV so we never overwrite existing passwords
    const uniqueGuardianEmails = Array.from(
      new Set(validRows.map((r) => r.guardianEmail).filter(Boolean))
    );
    const existingGuardians =
      uniqueGuardianEmails.length > 0
        ? await prisma.guardian.findMany({
            where: { email: { in: uniqueGuardianEmails } },
            select: { id: true, email: true, name: true },
          })
        : [];

    const guardianIdByEmail = new Map<string, string>();
    for (const g of existingGuardians) {
      guardianIdByEmail.set(g.email.toLowerCase(), g.id);
    }

    const createdCredentials: Array<{
      regNumber: string;
      studentName: string;
      classArm: string;
      guardianName: string;
      guardianEmail: string;
      temporaryPassword: string;
    }> = [];

    // Pre-hash temporary passwords for any brand-new guardians before entering the DB transaction
    const preparedNewGuardians = new Map<
      string,
      { name: string; email: string; phone: string; passwordHash: string; tempPw: string }
    >();
    for (const row of validRows) {
      if (
        row.guardianEmail &&
        !guardianIdByEmail.has(row.guardianEmail) &&
        !preparedNewGuardians.has(row.guardianEmail)
      ) {
        const tempPw = generateTemporaryPassword();
        const passwordHash = await bcrypt.hash(tempPw, 10);
        preparedNewGuardians.set(row.guardianEmail, {
          name: row.guardianName || 'Guardian',
          email: row.guardianEmail,
          phone: row.guardianPhone,
          passwordHash,
          tempPw,
        });
      }
    }

    const importedCount = await prisma.$transaction(
      async (tx) => {
        const issuedCredentialEmails = new Set<string>();
        let count = 0;

        for (const [emailKey, gData] of Array.from(preparedNewGuardians.entries())) {
          const createdGuardian = await tx.guardian.create({
            data: {
              name: gData.name,
              email: gData.email,
              phone: gData.phone,
              passwordHash: gData.passwordHash,
            },
            select: { id: true },
          });
          guardianIdByEmail.set(emailKey, createdGuardian.id);
        }

        for (const row of validRows) {
          const guardianIdToLink = row.guardianEmail
            ? guardianIdByEmail.get(row.guardianEmail) ?? null
            : null;

          await tx.student.create({
            data: {
              schoolId: session.schoolId,
              firstName: row.firstName,
              lastName: row.lastName,
              regNumber: row.regNumber,
              dateOfBirth: row.dateOfBirth,
              isBoarder: row.isBoarder,
              classArmId: row.classArmId,
              medicalNotes: row.medicalNotes,
              ...(guardianIdToLink
                ? {
                    guardians: {
                      create: { guardianId: guardianIdToLink },
                    },
                  }
                : {}),
            },
          });

          count++;

          if (
            row.guardianEmail &&
            preparedNewGuardians.has(row.guardianEmail) &&
            !issuedCredentialEmails.has(row.guardianEmail)
          ) {
            const prep = preparedNewGuardians.get(row.guardianEmail)!;
            issuedCredentialEmails.add(row.guardianEmail);
            createdCredentials.push({
              regNumber: row.regNumber,
              studentName: `${row.firstName} ${row.lastName}`,
              classArm: row.classArmLabel,
              guardianName: prep.name,
              guardianEmail: prep.email,
              temporaryPassword: prep.tempPw,
            });
          }
        }

        return count;
      },
      { maxWait: 10000, timeout: 30000 }
    );

    await recordAuditLog({
      schoolId: session.schoolId,
      actorId: session.userId,
      actorName: session.name,
      actorRole: session.role,
      action: 'STUDENT_CSV_IMPORT',
      targetType: 'Student',
      summary: `Imported ${importedCount} student(s) via CSV (${errors.length} skipped)`,
      metadata: { importedCount, skippedCount: errors.length },
      ipAddress: getRequestIp(request),
    });

    return NextResponse.json(
      {
        dryRun: false,
        totalRows: dataRows.length,
        importedCount,
        skippedCount: errors.length,
        errors,
        createdCredentials,
      },
      { status: 201 }
    );
  } catch (err) {
    logServerError('POST /api/admin/students/import', err);
    return NextResponse.json(
      { error: 'Failed to process student CSV import.' },
      { status: 500 }
    );
  }
}
