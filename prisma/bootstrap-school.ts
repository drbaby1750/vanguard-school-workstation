/**
 * Non-demo production school bootstrap script.
 * Initializes a single fresh client school and one real ADMIN account (no demo/seed users).
 * Supports both corporate school domains and personal emails (e.g. Gmail, Outlook, Yahoo).
 *
 * Usage:
 *   SCHOOL_NAME="Greenfield High School" \
 *   SCHOOL_CODE="GHS" \
 *   SCHOOL_ADDRESS="Abuja, Nigeria" \
 *   ADMIN_NAME="Mrs. Adaobi Eze" \
 *   ADMIN_EMAIL="principal.greenfield@gmail.com" \
 *   npm run db:bootstrap
 */

import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { MODULE_CATALOG } from '../src/lib/governance-catalog';
import {
  generateTemporaryPassword,
  isValidEmail,
  normalizeEmail,
  validateNewPassword,
} from '../src/lib/password-utils';

const prisma = new PrismaClient();

async function main() {
  const schoolName = (process.env.SCHOOL_NAME || '').trim();
  const schoolCode = (process.env.SCHOOL_CODE || '').trim().toUpperCase() || 'SCH';
  const schoolAddress = (process.env.SCHOOL_ADDRESS || 'Nigeria').trim();
  const adminName = (process.env.ADMIN_NAME || '').trim();
  const adminEmail = normalizeEmail(process.env.ADMIN_EMAIL);
  const requestedPassword = (process.env.ADMIN_PASSWORD || '').trim();
  const sessionLabel = (process.env.SESSION_LABEL || '').trim();
  const termLabel = (process.env.TERM_LABEL || 'First Term').trim();

  if (!schoolName || !adminName || !isValidEmail(adminEmail)) {
    console.error(
      'Missing or invalid bootstrap environment variables.\n' +
        'Required: SCHOOL_NAME, ADMIN_NAME, and valid ADMIN_EMAIL (Gmail or school email).\n' +
        'Optional: SCHOOL_CODE, SCHOOL_ADDRESS, ADMIN_PASSWORD (min 8 chars; auto-generated if omitted), SESSION_LABEL, TERM_LABEL.'
    );
    process.exit(1);
  }

  let initialPassword = requestedPassword;
  let generatedPassword = false;
  if (initialPassword) {
    const pwErr = validateNewPassword(initialPassword);
    if (pwErr) {
      console.error(`Invalid ADMIN_PASSWORD: ${pwErr}`);
      process.exit(1);
    }
  } else {
    initialPassword = generateTemporaryPassword();
    generatedPassword = true;
  }

  let school = await prisma.school.findFirst({
    where: { code: schoolCode },
  });

  if (!school) {
    school = await prisma.school.create({
      data: {
        name: schoolName,
        code: schoolCode,
        address: schoolAddress,
        caWeight: 40.0,
        examWeight: 60.0,
      },
    });
    console.log(`Created school: ${school.name} (${school.code})`);
  } else {
    console.log(`Using existing school: ${school.name} (${school.code})`);
  }

  const existingAdmin = await prisma.staff.findUnique({
    where: { email: adminEmail },
    select: { id: true, name: true, email: true, role: true },
  });

  if (existingAdmin) {
    console.log(
      `Admin account already exists for ${existingAdmin.email} (${existingAdmin.role}). Existing password preserved.`
    );
  } else {
    const passwordHash = await bcrypt.hash(initialPassword, 10);
    const createdSuperAdmin = await prisma.staff.create({
      data: {
        schoolId: school.id,
        name: adminName,
        email: adminEmail,
        passwordHash,
        role: 'ADMIN',
        isSuperAdmin: true,
        staffType: 'ADMINISTRATION',
        jobTitle: 'School Super Admin',
        active: true,
      },
      select: { id: true, name: true },
    });
    console.log(`Created Designated School Super Admin: ${adminName} <${adminEmail}>`);
    if (generatedPassword) {
      console.log(
        `One-time initial password (save securely and change after first login): ${initialPassword}`
      );
    }

    await prisma.schoolModuleAccess.createMany({
      data: MODULE_CATALOG.map((m) => ({
        schoolId: school.id,
        moduleKey: m.key,
        label: m.label,
        enabled: true,
        allowedRoles: JSON.stringify(m.defaultAllowedRoles),
        updatedById: createdSuperAdmin.id,
      })),
      skipDuplicates: true,
    });

    await prisma.auditLog.create({
      data: {
        schoolId: school.id,
        actorId: createdSuperAdmin.id,
        actorName: createdSuperAdmin.name,
        actorRole: 'ADMIN',
        action: 'SCHOOL_BOOTSTRAP',
        targetType: 'School',
        targetId: school.id,
        summary: `Bootstrapped school "${school.name}" (${school.code}) with Designated School Super Admin`,
      },
    });
  }

  if (sessionLabel) {
    let session = await prisma.academicSession.findFirst({
      where: { schoolId: school.id, label: sessionLabel },
    });
    if (!session) {
      session = await prisma.academicSession.create({
        data: { schoolId: school.id, label: sessionLabel },
      });
      const now = new Date();
      const termEnd = new Date(now.getTime() + 90 * 24 * 60 * 60 * 1000);
      await prisma.term.create({
        data: {
          sessionId: session.id,
          label: termLabel,
          startDate: now,
          endDate: termEnd,
        },
      });
      console.log(`Created initial academic session "${sessionLabel}" with "${termLabel}".`);
    }
  }

  console.log('School bootstrap complete.');
}

main()
  .catch((err) => {
    console.error('School bootstrap failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
