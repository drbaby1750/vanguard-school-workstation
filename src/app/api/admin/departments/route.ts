import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiAuth } from '@/lib/session';
import { getRequestIp, recordAuditLog } from '@/lib/audit';

const VALID_CATEGORIES = new Set(['ACADEMIC', 'NON_TEACHING', 'ADMINISTRATION']);

async function fetchDepartmentPayload(schoolId: string) {
  const [departments, staffList, classArms, subjects] = await Promise.all([
    prisma.department.findMany({
      where: { schoolId },
      include: {
        headStaff: { select: { id: true, name: true, email: true, role: true, jobTitle: true } },
        classArms: { select: { id: true, label: true }, orderBy: { label: 'asc' } },
        subjects: { select: { id: true, name: true, code: true }, orderBy: { name: 'asc' } },
        staff: {
          select: {
            id: true,
            name: true,
            email: true,
            role: true,
            staffType: true,
            jobTitle: true,
            active: true,
          },
          orderBy: { name: 'asc' },
        },
      },
      orderBy: [{ category: 'asc' }, { name: 'asc' }],
    }),
    prisma.staff.findMany({
      where: { schoolId, active: true },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        staffType: true,
        jobTitle: true,
        departmentId: true,
      },
      orderBy: { name: 'asc' },
    }),
    prisma.classArm.findMany({
      where: { schoolId },
      select: { id: true, label: true, departmentId: true },
      orderBy: { label: 'asc' },
    }),
    prisma.subject.findMany({
      where: { schoolId },
      select: { id: true, name: true, code: true, departmentId: true },
      orderBy: { name: 'asc' },
    }),
  ]);

  return { departments, staffList, classArms, subjects };
}

export async function GET() {
  const { session, error } = await requireApiAuth(['ADMIN'], {
    permission: 'MANAGE_ACADEMICS',
    moduleKey: 'ACADEMICS',
  });
  if (error) return error;

  const payload = await fetchDepartmentPayload(session.schoolId);
  return NextResponse.json(payload);
}

export async function POST(request: NextRequest) {
  const { session, error } = await requireApiAuth(['ADMIN'], {
    permission: 'MANAGE_ACADEMICS',
    moduleKey: 'ACADEMICS',
  });
  if (error) return error;

  try {
    const body = await request.json().catch(() => null);
    const name = typeof body?.name === 'string' ? body.name.trim() : '';
    const code = typeof body?.code === 'string' ? body.code.trim() || null : null;
    const rawCat = typeof body?.category === 'string' ? body.category.trim().toUpperCase() : 'ACADEMIC';
    const category = VALID_CATEGORIES.has(rawCat) ? rawCat : 'ACADEMIC';
    const headStaffId =
      typeof body?.headStaffId === 'string' && body.headStaffId.trim()
        ? body.headStaffId.trim()
        : null;
    const classArmIds = Array.isArray(body?.classArmIds)
      ? body.classArmIds.filter((id: unknown): id is string => typeof id === 'string')
      : [];
    const subjectIds = Array.isArray(body?.subjectIds)
      ? body.subjectIds.filter((id: unknown): id is string => typeof id === 'string')
      : [];
    const staffIds = Array.isArray(body?.staffIds)
      ? body.staffIds.filter((id: unknown): id is string => typeof id === 'string')
      : [];

    if (!name) {
      return NextResponse.json({ error: 'Department name is required.' }, { status: 400 });
    }

    const existing = await prisma.department.findUnique({
      where: { schoolId_name: { schoolId: session.schoolId, name } },
      select: { id: true },
    });
    if (existing) {
      return NextResponse.json(
        { error: 'A department with this name already exists in your school.' },
        { status: 409 }
      );
    }

    if (headStaffId) {
      const head = await prisma.staff.findFirst({
        where: { id: headStaffId, schoolId: session.schoolId },
        select: { id: true },
      });
      if (!head) {
        return NextResponse.json({ error: 'Invalid Head of Department selected.' }, { status: 400 });
      }
    }

    const created = await prisma.$transaction(async (tx) => {
      const dept = await tx.department.create({
        data: {
          schoolId: session.schoolId,
          name,
          code,
          category,
          headStaffId,
        },
      });

      if (classArmIds.length > 0) {
        await tx.classArm.updateMany({
          where: { id: { in: classArmIds }, schoolId: session.schoolId },
          data: { departmentId: dept.id },
        });
      }
      if (subjectIds.length > 0) {
        await tx.subject.updateMany({
          where: { id: { in: subjectIds }, schoolId: session.schoolId },
          data: { departmentId: dept.id },
        });
      }
      if (staffIds.length > 0) {
        await tx.staff.updateMany({
          where: { id: { in: staffIds }, schoolId: session.schoolId },
          data: { departmentId: dept.id },
        });
      }

      return dept;
    });

    await recordAuditLog({
      schoolId: session.schoolId,
      actorId: session.userId,
      actorName: session.name,
      actorRole: session.role,
      action: 'DEPARTMENT_CREATE',
      targetType: 'Department',
      targetId: created.id,
      summary: `Created department "${created.name}" (${created.category})`,
      metadata: {
        code: created.code,
        category: created.category,
        headStaffId,
        classArmCount: classArmIds.length,
        subjectCount: subjectIds.length,
        staffCount: staffIds.length,
      },
      ipAddress: getRequestIp(request),
    });

    const payload = await fetchDepartmentPayload(session.schoolId);
    return NextResponse.json({ departmentId: created.id, ...payload }, { status: 201 });
  } catch (err) {
    console.error('[POST /api/admin/departments]', err);
    return NextResponse.json({ error: 'Failed to create department.' }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest) {
  const { session, error } = await requireApiAuth(['ADMIN'], {
    permission: 'MANAGE_ACADEMICS',
    moduleKey: 'ACADEMICS',
  });
  if (error) return error;

  try {
    const body = await request.json().catch(() => null);
    const id = typeof body?.id === 'string' ? body.id.trim() : '';
    if (!id) {
      return NextResponse.json({ error: 'Department id is required.' }, { status: 400 });
    }

    const existing = await prisma.department.findFirst({
      where: { id, schoolId: session.schoolId },
    });
    if (!existing) {
      return NextResponse.json({ error: 'Department not found in your school.' }, { status: 404 });
    }

    const name = typeof body?.name === 'string' ? body.name.trim() : existing.name;
    const code =
      body?.code !== undefined
        ? typeof body.code === 'string'
          ? body.code.trim() || null
          : null
        : existing.code;
    const category =
      typeof body?.category === 'string' && VALID_CATEGORIES.has(body.category.trim().toUpperCase())
        ? body.category.trim().toUpperCase()
        : existing.category;
    const headStaffId =
      body?.headStaffId !== undefined
        ? typeof body.headStaffId === 'string' && body.headStaffId.trim()
          ? body.headStaffId.trim()
          : null
        : existing.headStaffId;

    if (!name) {
      return NextResponse.json({ error: 'Department name cannot be empty.' }, { status: 400 });
    }

    if (name !== existing.name) {
      const conflict = await prisma.department.findUnique({
        where: { schoolId_name: { schoolId: session.schoolId, name } },
        select: { id: true },
      });
      if (conflict && conflict.id !== existing.id) {
        return NextResponse.json(
          { error: 'Another department already uses this name.' },
          { status: 409 }
        );
      }
    }

    if (headStaffId) {
      const head = await prisma.staff.findFirst({
        where: { id: headStaffId, schoolId: session.schoolId },
        select: { id: true },
      });
      if (!head) {
        return NextResponse.json({ error: 'Invalid Head of Department.' }, { status: 400 });
      }
    }

    const hasClassArms = Array.isArray(body?.classArmIds);
    const hasSubjects = Array.isArray(body?.subjectIds);
    const hasStaff = Array.isArray(body?.staffIds);
    const classArmIds = hasClassArms
      ? body.classArmIds.filter((v: unknown): v is string => typeof v === 'string')
      : [];
    const subjectIds = hasSubjects
      ? body.subjectIds.filter((v: unknown): v is string => typeof v === 'string')
      : [];
    const staffIds = hasStaff
      ? body.staffIds.filter((v: unknown): v is string => typeof v === 'string')
      : [];

    await prisma.$transaction(async (tx) => {
      await tx.department.update({
        where: { id: existing.id },
        data: { name, code, category, headStaffId },
      });

      if (hasClassArms) {
        await tx.classArm.updateMany({
          where: { departmentId: existing.id, schoolId: session.schoolId },
          data: { departmentId: null },
        });
        if (classArmIds.length > 0) {
          await tx.classArm.updateMany({
            where: { id: { in: classArmIds }, schoolId: session.schoolId },
            data: { departmentId: existing.id },
          });
        }
      }

      if (hasSubjects) {
        await tx.subject.updateMany({
          where: { departmentId: existing.id, schoolId: session.schoolId },
          data: { departmentId: null },
        });
        if (subjectIds.length > 0) {
          await tx.subject.updateMany({
            where: { id: { in: subjectIds }, schoolId: session.schoolId },
            data: { departmentId: existing.id },
          });
        }
      }

      if (hasStaff) {
        await tx.staff.updateMany({
          where: { departmentId: existing.id, schoolId: session.schoolId },
          data: { departmentId: null },
        });
        if (staffIds.length > 0) {
          await tx.staff.updateMany({
            where: { id: { in: staffIds }, schoolId: session.schoolId },
            data: { departmentId: existing.id },
          });
        }
      }
    });

    await recordAuditLog({
      schoolId: session.schoolId,
      actorId: session.userId,
      actorName: session.name,
      actorRole: session.role,
      action: 'DEPARTMENT_UPDATE',
      targetType: 'Department',
      targetId: existing.id,
      summary: `Updated department "${name}" (${category})`,
      metadata: { name, code, category, headStaffId, hasClassArms, hasSubjects, hasStaff },
      ipAddress: getRequestIp(request),
    });

    const payload = await fetchDepartmentPayload(session.schoolId);
    return NextResponse.json(payload);
  } catch (err) {
    console.error('[PATCH /api/admin/departments]', err);
    return NextResponse.json({ error: 'Failed to update department.' }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  const { session, error } = await requireApiAuth(['ADMIN'], {
    permission: 'MANAGE_ACADEMICS',
    moduleKey: 'ACADEMICS',
  });
  if (error) return error;

  try {
    const { searchParams } = new URL(request.url);
    const body = await request.json().catch(() => null);
    const id =
      (typeof body?.id === 'string' && body.id.trim()) ||
      searchParams.get('id')?.trim() ||
      '';

    if (!id) {
      return NextResponse.json({ error: 'Department id is required.' }, { status: 400 });
    }

    const existing = await prisma.department.findFirst({
      where: { id, schoolId: session.schoolId },
      select: { id: true, name: true },
    });
    if (!existing) {
      return NextResponse.json({ error: 'Department not found.' }, { status: 404 });
    }

    await prisma.$transaction([
      prisma.classArm.updateMany({
        where: { departmentId: existing.id, schoolId: session.schoolId },
        data: { departmentId: null },
      }),
      prisma.subject.updateMany({
        where: { departmentId: existing.id, schoolId: session.schoolId },
        data: { departmentId: null },
      }),
      prisma.staff.updateMany({
        where: { departmentId: existing.id, schoolId: session.schoolId },
        data: { departmentId: null },
      }),
      prisma.department.delete({ where: { id: existing.id } }),
    ]);

    await recordAuditLog({
      schoolId: session.schoolId,
      actorId: session.userId,
      actorName: session.name,
      actorRole: session.role,
      action: 'DEPARTMENT_DELETE',
      targetType: 'Department',
      targetId: existing.id,
      summary: `Deleted department "${existing.name}"`,
      ipAddress: getRequestIp(request),
    });

    const payload = await fetchDepartmentPayload(session.schoolId);
    return NextResponse.json(payload);
  } catch (err) {
    console.error('[DELETE /api/admin/departments]', err);
    return NextResponse.json({ error: 'Failed to delete department.' }, { status: 500 });
  }
}
