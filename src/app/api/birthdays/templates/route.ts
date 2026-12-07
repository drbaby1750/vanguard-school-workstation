import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiAuth } from '@/lib/session';
import { getRequestIp, recordAuditLog } from '@/lib/audit';
import {
  computeBirthdayOccurrence,
  ensureDefaultBirthdayTemplates,
  extractSafeDobParts,
  getBirthdayPermissionFlags,
  getZonedDateParts,
  parseBirthdaySettings,
  renderBirthdayTemplate,
  SYSTEM_MESSAGE_TEMPLATES,
} from '@/lib/birthdays';

const TEMPLATE_CATEGORIES = new Set([
  'STUDENT',
  'TEACHER',
  'NON_TEACHING',
  'SCHOOL_ANNOUNCEMENT',
]);

export async function GET() {
  const { session, error } = await requireApiAuth(['ADMIN'], {
    moduleKey: 'BIRTHDAYS',
  });
  if (error) return error;

  const perms = getBirthdayPermissionFlags(session);
  if (!perms.canView && !perms.canManageTemplates && !perms.canScheduleMessages) {
    return NextResponse.json(
      { error: 'Forbidden: Birthday template access required.' },
      { status: 403 }
    );
  }

  await ensureDefaultBirthdayTemplates(prisma, session.schoolId);

  const templates = await prisma.birthdayMessageTemplate.findMany({
    where: { schoolId: session.schoolId },
    include: { createdBy: { select: { id: true, name: true } } },
    orderBy: [{ category: 'asc' }, { isDefault: 'desc' }, { createdAt: 'asc' }],
  });

  return NextResponse.json({ templates });
}

export async function POST(request: NextRequest) {
  const { session, error } = await requireApiAuth(['ADMIN'], {
    moduleKey: 'BIRTHDAYS',
  });
  if (error) return error;

  const perms = getBirthdayPermissionFlags(session);

  try {
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
    }

    const action = typeof body.action === 'string' ? body.action.trim().toUpperCase() : 'CREATE';

    if (action === 'PREVIEW') {
      if (!perms.canView && !perms.canManageTemplates && !perms.canScheduleMessages) {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
      }
      const subjectTpl = typeof body.subject === 'string' ? body.subject : '';
      const bodyTpl = typeof body.body === 'string' ? body.body : '';
      const personType = body.personType === 'STAFF' ? 'STAFF' : 'STUDENT';
      const personId = typeof body.personId === 'string' ? body.personId.trim() : '';

      const school = await prisma.school.findUnique({
        where: { id: session.schoolId },
        select: { name: true, birthdaySettingsJson: true },
      });
      const settings = parseBirthdaySettings(school?.birthdaySettingsJson);
      const todayParts = getZonedDateParts(settings.timezone);

      let firstName = 'Adaeze';
      let fullName = 'Adaeze Okafor';
      let classLabel = 'JSS2A';
      let department = 'Sciences Department';
      let position = personType === 'STAFF' ? 'Teacher' : 'Student';
      let birthdayDate = 'Today';

      if (personId && personType === 'STUDENT') {
        const student = await prisma.student.findFirst({
          where: { id: personId, schoolId: session.schoolId },
          select: {
            firstName: true,
            lastName: true,
            dateOfBirth: true,
            classArm: { select: { label: true } },
          },
        });
        if (student) {
          firstName = student.firstName;
          fullName = `${student.firstName} ${student.lastName}`;
          classLabel = student.classArm.label;
          department = 'Student Body';
          position = 'Student';
          const dob = extractSafeDobParts(student.dateOfBirth, todayParts.year);
          if (dob.status === 'VALID' && dob.birthMonth && dob.birthDay) {
            const occ = computeBirthdayOccurrence(
              { birthMonth: dob.birthMonth, birthDay: dob.birthDay },
              todayParts,
              settings.leapYearRule
            );
            birthdayDate = occ.observedLabel;
          }
        }
      } else if (personId && personType === 'STAFF') {
        const staff = await prisma.staff.findFirst({
          where: { id: personId, schoolId: session.schoolId },
          select: {
            name: true,
            role: true,
            jobTitle: true,
            dateOfBirth: true,
            department: { select: { name: true } },
          },
        });
        if (staff) {
          firstName = staff.name.split(/\s+/)[0] || staff.name;
          fullName = staff.name;
          classLabel = 'Faculty';
          department = staff.department?.name ?? 'School Team';
          position = staff.jobTitle ?? staff.role;
          const dob = extractSafeDobParts(staff.dateOfBirth, todayParts.year);
          if (dob.status === 'VALID' && dob.birthMonth && dob.birthDay) {
            const occ = computeBirthdayOccurrence(
              { birthMonth: dob.birthMonth, birthDay: dob.birthDay },
              todayParts,
              settings.leapYearRule
            );
            birthdayDate = occ.observedLabel;
          }
        }
      }

      const rendered = renderBirthdayTemplate(subjectTpl, bodyTpl, {
        firstName,
        fullName,
        classLabel,
        department,
        position,
        birthdayDate,
        schoolName: school?.name ?? 'The Vanguard School Work Station',
      });

      return NextResponse.json({
        renderedSubject: rendered.subject,
        renderedBody: rendered.body,
        unresolvedTokens: rendered.unresolvedTokens,
      });
    }

    if (!perms.canManageTemplates) {
      return NextResponse.json(
        { error: 'You do not have permission to manage birthday templates.' },
        { status: 403 }
      );
    }

    if (action === 'RESET_DEFAULTS') {
      const existing = await prisma.birthdayMessageTemplate.findMany({
        where: { schoolId: session.schoolId },
        select: { name: true, category: true },
      });
      const existingKeys = new Set(existing.map((e) => `${e.category}:${e.name}`));
      const toCreate = SYSTEM_MESSAGE_TEMPLATES.filter(
        (t) => !existingKeys.has(`${t.category}:${t.name}`)
      );
      if (toCreate.length > 0) {
        await prisma.birthdayMessageTemplate.createMany({
          data: toCreate.map((t) => ({
            schoolId: session.schoolId,
            name: t.name,
            category: t.category,
            subject: t.subject,
            body: t.body,
            isDefault: Boolean(t.isDefault),
            isSystem: true,
            active: true,
          })),
        });
      }
      const templates = await prisma.birthdayMessageTemplate.findMany({
        where: { schoolId: session.schoolId },
        orderBy: [{ category: 'asc' }, { isDefault: 'desc' }, { createdAt: 'asc' }],
      });
      return NextResponse.json({ templates, restoredCount: toCreate.length });
    }

    const name = typeof body.name === 'string' ? body.name.trim().slice(0, 100) : '';
    const category =
      typeof body.category === 'string' && TEMPLATE_CATEGORIES.has(body.category.trim().toUpperCase())
        ? body.category.trim().toUpperCase()
        : '';
    const subject = typeof body.subject === 'string' ? body.subject.trim().slice(0, 180) : '';
    const msgBody = typeof body.body === 'string' ? body.body.trim().slice(0, 2000) : '';
    const isDefault = body.isDefault === true;

    if (!name || !category || !subject || !msgBody) {
      return NextResponse.json(
        { error: 'Template name, category, subject, and message body are required.' },
        { status: 400 }
      );
    }

    const created = await prisma.$transaction(
      async (tx) => {
        if (isDefault) {
          await tx.birthdayMessageTemplate.updateMany({
            where: { schoolId: session.schoolId, category },
            data: { isDefault: false },
          });
        }
        return tx.birthdayMessageTemplate.create({
          data: {
            schoolId: session.schoolId,
            name,
            category,
            subject,
            body: msgBody,
            isDefault,
            isSystem: false,
            active: true,
            createdById: session.userId,
          },
          include: { createdBy: { select: { id: true, name: true } } },
        });
      },
      { maxWait: 10000, timeout: 20000 }
    );

    await recordAuditLog({
      schoolId: session.schoolId,
      actorId: session.userId,
      actorName: session.name,
      actorRole: session.role,
      action: 'BIRTHDAY_TEMPLATE_CREATED',
      targetType: 'BirthdayMessageTemplate',
      targetId: created.id,
      summary: `Created birthday template "${created.name}" (${created.category})`,
      ipAddress: getRequestIp(request),
    });

    return NextResponse.json({ template: created }, { status: 201 });
  } catch (err) {
    console.error('[POST /api/birthdays/templates]', err);
    return NextResponse.json(
      { error: 'Failed to process birthday template request.' },
      { status: 500 }
    );
  }
}

export async function PATCH(request: NextRequest) {
  const { session, error } = await requireApiAuth(['ADMIN'], {
    permission: 'MANAGE_BIRTHDAY_TEMPLATES',
    moduleKey: 'BIRTHDAYS',
  });
  if (error) return error;

  try {
    const body = await request.json().catch(() => null);
    const id = typeof body?.id === 'string' ? body.id.trim() : '';
    if (!id) {
      return NextResponse.json({ error: 'Template id is required.' }, { status: 400 });
    }

    const existing = await prisma.birthdayMessageTemplate.findFirst({
      where: { id, schoolId: session.schoolId },
    });
    if (!existing) {
      return NextResponse.json({ error: 'Template not found.' }, { status: 404 });
    }

    const nextCategory =
      typeof body.category === 'string' && TEMPLATE_CATEGORIES.has(body.category.trim().toUpperCase())
        ? body.category.trim().toUpperCase()
        : existing.category;
    const isDefault =
      typeof body.isDefault === 'boolean' ? body.isDefault : existing.isDefault;

    const updated = await prisma.$transaction(
      async (tx) => {
        if (isDefault) {
          await tx.birthdayMessageTemplate.updateMany({
            where: { schoolId: session.schoolId, category: nextCategory, id: { not: existing.id } },
            data: { isDefault: false },
          });
        }
        return tx.birthdayMessageTemplate.update({
          where: { id: existing.id },
          data: {
            ...(typeof body.name === 'string' && body.name.trim()
              ? { name: body.name.trim().slice(0, 100) }
              : {}),
            category: nextCategory,
            ...(typeof body.subject === 'string' && body.subject.trim()
              ? { subject: body.subject.trim().slice(0, 180) }
              : {}),
            ...(typeof body.body === 'string' && body.body.trim()
              ? { body: body.body.trim().slice(0, 2000) }
              : {}),
            ...(typeof body.active === 'boolean' ? { active: body.active } : {}),
            isDefault,
          },
          include: { createdBy: { select: { id: true, name: true } } },
        });
      },
      { maxWait: 10000, timeout: 20000 }
    );

    await recordAuditLog({
      schoolId: session.schoolId,
      actorId: session.userId,
      actorName: session.name,
      actorRole: session.role,
      action: 'BIRTHDAY_TEMPLATE_UPDATED',
      targetType: 'BirthdayMessageTemplate',
      targetId: updated.id,
      summary: `Updated birthday template "${updated.name}"`,
      ipAddress: getRequestIp(request),
    });

    return NextResponse.json({ template: updated });
  } catch (err) {
    console.error('[PATCH /api/birthdays/templates]', err);
    return NextResponse.json({ error: 'Failed to update template.' }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  const { session, error } = await requireApiAuth(['ADMIN'], {
    permission: 'MANAGE_BIRTHDAY_TEMPLATES',
    moduleKey: 'BIRTHDAYS',
  });
  if (error) return error;

  const { searchParams } = new URL(request.url);
  const id = searchParams.get('id')?.trim() || '';
  if (!id) {
    return NextResponse.json({ error: 'Template id is required.' }, { status: 400 });
  }

  const existing = await prisma.birthdayMessageTemplate.findFirst({
    where: { id, schoolId: session.schoolId },
  });
  if (!existing) {
    return NextResponse.json({ error: 'Template not found.' }, { status: 404 });
  }

  await prisma.birthdayMessageTemplate.delete({ where: { id: existing.id } });

  await recordAuditLog({
    schoolId: session.schoolId,
    actorId: session.userId,
    actorName: session.name,
    actorRole: session.role,
    action: 'BIRTHDAY_TEMPLATE_DELETED',
    targetType: 'BirthdayMessageTemplate',
    targetId: existing.id,
    summary: `Deleted birthday template "${existing.name}"`,
    ipAddress: getRequestIp(request),
  });

  return NextResponse.json({ ok: true });
}
