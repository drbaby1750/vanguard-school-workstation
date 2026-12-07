import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiAuth } from '@/lib/session';
import { getRequestIp, recordAuditLog } from '@/lib/audit';

export async function GET() {
  const { session, error } = await requireApiAuth(['ADMIN'], {
    permission: 'MANAGE_ACADEMICS',
    moduleKey: 'ACADEMICS',
  });
  if (error) return error;

  const [school, sessions, classArms, subjects, teachers, departments] = await Promise.all([
    prisma.school.findUnique({
      where: { id: session.schoolId },
      select: {
        id: true,
        name: true,
        code: true,
        address: true,
        caWeight: true,
        examWeight: true,
      },
    }),
    prisma.academicSession.findMany({
      where: { schoolId: session.schoolId },
      include: {
        terms: { orderBy: { startDate: 'asc' } },
      },
      orderBy: { label: 'desc' },
    }),
    prisma.classArm.findMany({
      where: { schoolId: session.schoolId },
      include: {
        formTeacher: { select: { id: true, name: true, email: true } },
        department: { select: { id: true, name: true } },
        _count: { select: { students: true } },
        subjects: {
          include: {
            subject: { select: { id: true, name: true, code: true } },
            teacher: { select: { id: true, name: true, email: true } },
          },
        },
      },
      orderBy: { label: 'asc' },
    }),
    prisma.subject.findMany({
      where: { schoolId: session.schoolId },
      include: { department: { select: { id: true, name: true } } },
      orderBy: { name: 'asc' },
    }),
    prisma.staff.findMany({
      where: {
        schoolId: session.schoolId,
        role: 'TEACHER',
        active: true,
      },
      select: { id: true, name: true, email: true },
      orderBy: { name: 'asc' },
    }),
    prisma.department.findMany({
      where: { schoolId: session.schoolId },
      select: { id: true, name: true, code: true, category: true },
      orderBy: { name: 'asc' },
    }),
  ]);

  return NextResponse.json({
    school,
    sessions,
    classArms,
    subjects,
    teachers,
    departments,
  });
}

export async function POST(request: NextRequest) {
  const { session, error } = await requireApiAuth(['ADMIN'], {
    permission: 'MANAGE_ACADEMICS',
    moduleKey: 'ACADEMICS',
  });
  if (error) return error;

  try {
    const body = await request.json();
    const action = typeof body?.action === 'string' ? body.action : '';

    if (action === 'CREATE_SESSION') {
      const label = typeof body.label === 'string' ? body.label.trim() : '';
      if (!label) {
        return NextResponse.json({ error: 'Session label is required' }, { status: 400 });
      }
      const created = await prisma.academicSession.create({
        data: { schoolId: session.schoolId, label },
        include: { terms: true },
      });
      await recordAuditLog({
        schoolId: session.schoolId,
        actorId: session.userId,
        actorName: session.name,
        actorRole: session.role,
        action: 'ACADEMIC_SESSION_CREATE',
        targetType: 'AcademicSession',
        targetId: created.id,
        summary: `Created academic session ${created.label}`,
        ipAddress: getRequestIp(request),
      });
      return NextResponse.json({ session: created }, { status: 201 });
    }

    if (action === 'CREATE_TERM') {
      const sessionId = typeof body.sessionId === 'string' ? body.sessionId : '';
      const label = typeof body.label === 'string' ? body.label.trim() : '';
      const startDate = body.startDate ? new Date(body.startDate) : null;
      const endDate = body.endDate ? new Date(body.endDate) : null;

      if (!sessionId || !label || !startDate || !endDate || Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime())) {
        return NextResponse.json(
          { error: 'Select a session and enter a valid term name, start date, and end date.' },
          { status: 400 }
        );
      }
      if (endDate <= startDate) {
        return NextResponse.json(
          { error: 'Term end date must be after start date' },
          { status: 400 }
        );
      }

      const parentSession = await prisma.academicSession.findUnique({
        where: { id: sessionId },
        select: { schoolId: true },
      });
      if (!parentSession || parentSession.schoolId !== session.schoolId) {
        return NextResponse.json({ error: 'Academic session not found' }, { status: 404 });
      }

      const term = await prisma.term.create({
        data: { sessionId, label, startDate, endDate },
      });
      await recordAuditLog({
        schoolId: session.schoolId,
        actorId: session.userId,
        actorName: session.name,
        actorRole: session.role,
        action: 'TERM_CREATE',
        targetType: 'Term',
        targetId: term.id,
        summary: `Created term ${term.label}`,
        ipAddress: getRequestIp(request),
      });
      return NextResponse.json({ term }, { status: 201 });
    }

    if (action === 'UPDATE_TERM') {
      const termId = typeof body.termId === 'string' ? body.termId : '';
      const label = typeof body.label === 'string' && body.label.trim() ? body.label.trim() : undefined;
      const startDate = body.startDate ? new Date(body.startDate) : undefined;
      const endDate = body.endDate ? new Date(body.endDate) : undefined;

      const existingTerm = await prisma.term.findFirst({
        where: { id: termId, session: { schoolId: session.schoolId } },
      });
      if (!existingTerm) {
        return NextResponse.json({ error: 'Term not found' }, { status: 404 });
      }

      const nextStart = startDate ?? existingTerm.startDate;
      const nextEnd = endDate ?? existingTerm.endDate;
      if (Number.isNaN(nextStart.getTime()) || Number.isNaN(nextEnd.getTime()) || nextEnd <= nextStart) {
        return NextResponse.json(
          { error: 'Enter valid start and end dates. The end date must be after the start date.' },
          { status: 400 }
        );
      }

      const updatedTerm = await prisma.term.update({
        where: { id: existingTerm.id },
        data: {
          ...(label ? { label } : {}),
          startDate: nextStart,
          endDate: nextEnd,
        },
      });
      await recordAuditLog({
        schoolId: session.schoolId,
        actorId: session.userId,
        actorName: session.name,
        actorRole: session.role,
        action: 'TERM_UPDATE',
        targetType: 'Term',
        targetId: updatedTerm.id,
        summary: `Updated term ${updatedTerm.label}`,
        ipAddress: getRequestIp(request),
      });
      return NextResponse.json({ term: updatedTerm });
    }

    if (action === 'CREATE_CLASS_ARM') {
      const label = typeof body.label === 'string' ? body.label.trim() : '';
      const formTeacherId =
        typeof body.formTeacherId === 'string' && body.formTeacherId.trim()
          ? body.formTeacherId.trim()
          : null;
      const departmentId =
        typeof body.departmentId === 'string' && body.departmentId.trim()
          ? body.departmentId.trim()
          : null;

      if (!label) {
        return NextResponse.json({ error: 'Class arm label is required' }, { status: 400 });
      }

      if (formTeacherId) {
        const teacher = await prisma.staff.findFirst({
          where: {
            id: formTeacherId,
            schoolId: session.schoolId,
            role: 'TEACHER',
            active: true,
          },
          select: { id: true },
        });
        if (!teacher) {
          return NextResponse.json(
            { error: 'Selected form teacher is invalid or inactive in your school.' },
            { status: 400 }
          );
        }
      }

      if (departmentId) {
        const dept = await prisma.department.findFirst({
          where: { id: departmentId, schoolId: session.schoolId },
          select: { id: true },
        });
        if (!dept) {
          return NextResponse.json({ error: 'Invalid department.' }, { status: 400 });
        }
      }

      const classArm = await prisma.classArm.create({
        data: {
          schoolId: session.schoolId,
          label,
          formTeacherId,
          departmentId,
        },
      });
      await recordAuditLog({
        schoolId: session.schoolId,
        actorId: session.userId,
        actorName: session.name,
        actorRole: session.role,
        action: 'CLASS_ARM_CREATE',
        targetType: 'ClassArm',
        targetId: classArm.id,
        summary: `Created class arm ${classArm.label}`,
        ipAddress: getRequestIp(request),
      });
      return NextResponse.json({ classArm }, { status: 201 });
    }

    if (action === 'UPDATE_CLASS_ARM') {
      const classArmId = typeof body.classArmId === 'string' ? body.classArmId : '';
      const existingArm = await prisma.classArm.findFirst({
        where: { id: classArmId, schoolId: session.schoolId },
      });
      if (!existingArm) {
        return NextResponse.json({ error: 'Class arm not found' }, { status: 404 });
      }
      const label =
        typeof body.label === 'string' && body.label.trim() ? body.label.trim() : undefined;
      const formTeacherId =
        body.formTeacherId !== undefined
          ? typeof body.formTeacherId === 'string' && body.formTeacherId.trim()
            ? body.formTeacherId.trim()
            : null
          : undefined;
      const departmentId =
        body.departmentId !== undefined
          ? typeof body.departmentId === 'string' && body.departmentId.trim()
            ? body.departmentId.trim()
            : null
          : undefined;

      if (formTeacherId) {
        const teacher = await prisma.staff.findFirst({
          where: { id: formTeacherId, schoolId: session.schoolId, role: 'TEACHER', active: true },
          select: { id: true },
        });
        if (!teacher) {
          return NextResponse.json({ error: 'Invalid form teacher.' }, { status: 400 });
        }
      }
      if (departmentId) {
        const dept = await prisma.department.findFirst({
          where: { id: departmentId, schoolId: session.schoolId },
          select: { id: true },
        });
        if (!dept) {
          return NextResponse.json({ error: 'Invalid department.' }, { status: 400 });
        }
      }

      const updatedArm = await prisma.classArm.update({
        where: { id: existingArm.id },
        data: {
          ...(label ? { label } : {}),
          ...(formTeacherId !== undefined ? { formTeacherId } : {}),
          ...(departmentId !== undefined ? { departmentId } : {}),
        },
      });
      await recordAuditLog({
        schoolId: session.schoolId,
        actorId: session.userId,
        actorName: session.name,
        actorRole: session.role,
        action: 'CLASS_ARM_UPDATE',
        targetType: 'ClassArm',
        targetId: updatedArm.id,
        summary: `Updated class arm ${updatedArm.label}`,
        ipAddress: getRequestIp(request),
      });
      return NextResponse.json({ classArm: updatedArm });
    }

    if (action === 'CREATE_SUBJECT') {
      const name = typeof body.name === 'string' ? body.name.trim() : '';
      const code =
        typeof body.code === 'string' && body.code.trim()
          ? body.code.trim().toUpperCase()
          : null;
      const departmentId =
        typeof body.departmentId === 'string' && body.departmentId.trim()
          ? body.departmentId.trim()
          : null;

      if (!name) {
        return NextResponse.json({ error: 'Subject name is required' }, { status: 400 });
      }
      if (departmentId) {
        const dept = await prisma.department.findFirst({
          where: { id: departmentId, schoolId: session.schoolId },
          select: { id: true },
        });
        if (!dept) {
          return NextResponse.json({ error: 'Invalid department.' }, { status: 400 });
        }
      }

      const subject = await prisma.subject.create({
        data: { schoolId: session.schoolId, name, code, departmentId },
      });
      await recordAuditLog({
        schoolId: session.schoolId,
        actorId: session.userId,
        actorName: session.name,
        actorRole: session.role,
        action: 'SUBJECT_CREATE',
        targetType: 'Subject',
        targetId: subject.id,
        summary: `Created subject ${subject.name}${subject.code ? ` (${subject.code})` : ''}`,
        ipAddress: getRequestIp(request),
      });
      return NextResponse.json({ subject }, { status: 201 });
    }

    if (action === 'UPDATE_SUBJECT') {
      const subjectId = typeof body.subjectId === 'string' ? body.subjectId : '';
      const existingSub = await prisma.subject.findFirst({
        where: { id: subjectId, schoolId: session.schoolId },
      });
      if (!existingSub) {
        return NextResponse.json({ error: 'Subject not found' }, { status: 404 });
      }
      const name =
        typeof body.name === 'string' && body.name.trim() ? body.name.trim() : undefined;
      const code =
        body.code !== undefined
          ? typeof body.code === 'string' && body.code.trim()
            ? body.code.trim().toUpperCase()
            : null
          : undefined;
      const departmentId =
        body.departmentId !== undefined
          ? typeof body.departmentId === 'string' && body.departmentId.trim()
            ? body.departmentId.trim()
            : null
          : undefined;
      if (departmentId) {
        const dept = await prisma.department.findFirst({
          where: { id: departmentId, schoolId: session.schoolId },
          select: { id: true },
        });
        if (!dept) {
          return NextResponse.json({ error: 'Invalid department.' }, { status: 400 });
        }
      }
      const updatedSub = await prisma.subject.update({
        where: { id: existingSub.id },
        data: {
          ...(name ? { name } : {}),
          ...(code !== undefined ? { code } : {}),
          ...(departmentId !== undefined ? { departmentId } : {}),
        },
      });
      await recordAuditLog({
        schoolId: session.schoolId,
        actorId: session.userId,
        actorName: session.name,
        actorRole: session.role,
        action: 'SUBJECT_UPDATE',
        targetType: 'Subject',
        targetId: updatedSub.id,
        summary: `Updated subject ${updatedSub.name}`,
        ipAddress: getRequestIp(request),
      });
      return NextResponse.json({ subject: updatedSub });
    }

    if (action === 'ASSIGN_SUBJECT') {
      const classArmId = typeof body.classArmId === 'string' ? body.classArmId : '';
      const subjectId = typeof body.subjectId === 'string' ? body.subjectId : '';
      const teacherId =
        typeof body.teacherId === 'string' && body.teacherId.trim()
          ? body.teacherId.trim()
          : null;

      if (!classArmId || !subjectId) {
        return NextResponse.json(
          { error: 'Select both a class arm and a subject.' },
          { status: 400 }
        );
      }

      const [arm, subject] = await Promise.all([
        prisma.classArm.findUnique({
          where: { id: classArmId },
          select: { schoolId: true, label: true },
        }),
        prisma.subject.findFirst({
          where: { id: subjectId, schoolId: session.schoolId },
          select: { id: true, name: true },
        }),
      ]);
      if (!arm || arm.schoolId !== session.schoolId) {
        return NextResponse.json({ error: 'Class arm not found' }, { status: 404 });
      }
      if (!subject) {
        return NextResponse.json({ error: 'Subject not found' }, { status: 404 });
      }

      if (teacherId) {
        const teacher = await prisma.staff.findFirst({
          where: {
            id: teacherId,
            schoolId: session.schoolId,
            role: 'TEACHER',
            active: true,
          },
          select: { id: true },
        });
        if (!teacher) {
          return NextResponse.json(
            { error: 'Selected teacher is invalid or inactive in your school.' },
            { status: 400 }
          );
        }
      }

      const assignment = await prisma.classArmSubject.upsert({
        where: {
          classArmId_subjectId: { classArmId, subjectId },
        },
        update: { teacherId },
        create: { classArmId, subjectId, teacherId },
        include: {
          subject: true,
          teacher: { select: { id: true, name: true, email: true } },
        },
      });
      await recordAuditLog({
        schoolId: session.schoolId,
        actorId: session.userId,
        actorName: session.name,
        actorRole: session.role,
        action: 'SUBJECT_ASSIGN',
        targetType: 'ClassArmSubject',
        targetId: assignment.id,
        summary: `Assigned ${subject.name} in ${arm.label} to ${assignment.teacher?.name ?? 'Unassigned'}`,
        ipAddress: getRequestIp(request),
      });
      return NextResponse.json({ assignment });
    }

    if (action === 'DELETE_ALLOCATION') {
      const allocationId = typeof body.allocationId === 'string' ? body.allocationId : '';
      const existing = await prisma.classArmSubject.findFirst({
        where: { id: allocationId, classArm: { schoolId: session.schoolId } },
        include: {
          classArm: { select: { label: true } },
          subject: { select: { name: true } },
          _count: {
            select: {
              results: true,
              attendanceRecords: true,
              teachingNotes: true,
              questionBanks: true,
              assignments: true,
              timetablePeriods: true,
            },
          },
        },
      });
      if (!existing) {
        return NextResponse.json({ error: 'Subject allocation not found.' }, { status: 404 });
      }
      const totalDeps =
        existing._count.results +
        existing._count.attendanceRecords +
        existing._count.teachingNotes +
        existing._count.questionBanks +
        existing._count.assignments +
        existing._count.timetablePeriods;
      if (totalDeps > 0) {
        return NextResponse.json(
          {
            error:
              'Cannot remove subject allocation with existing academic, attendance, or timetable history. Unassign its teacher instead.',
          },
          { status: 409 }
        );
      }
      await prisma.classArmSubject.delete({ where: { id: existing.id } });
      await recordAuditLog({
        schoolId: session.schoolId,
        actorId: session.userId,
        actorName: session.name,
        actorRole: session.role,
        action: 'SUBJECT_ALLOCATION_DELETE',
        targetType: 'ClassArmSubject',
        targetId: existing.id,
        summary: `Removed ${existing.subject.name} allocation from ${existing.classArm.label}`,
        ipAddress: getRequestIp(request),
      });
      return NextResponse.json({ deletedId: existing.id });
    }

    return NextResponse.json({ error: 'Unsupported academic action' }, { status: 400 });
  } catch (err) {
    console.error('Admin academics POST error:', err);
    return NextResponse.json({ error: 'Failed to process academic update' }, { status: 500 });
  }
}
