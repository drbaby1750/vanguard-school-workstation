import { NextResponse } from 'next/server';
import {
  doesAccountRequirePasswordChange,
  getVerifiedSession,
} from '@/lib/session';
import { prisma } from '@/lib/prisma';
import {
  getSchoolModuleStates,
  isModuleAllowedForSession,
} from '@/lib/governance';

export async function GET() {
  const session = await getVerifiedSession();
  if (!session) {
    return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
  }

  const [school, moduleStates, mustChangePassword] = await Promise.all([
    prisma.school.findUnique({
      where: { id: session.schoolId },
      select: {
        id: true,
        name: true,
        code: true,
        caWeight: true,
        examWeight: true,
      },
    }),
    getSchoolModuleStates(session.schoolId),
    doesAccountRequirePasswordChange(session.schoolId, session.userId),
  ]);

  const disabledModules = moduleStates
    .filter((m) => !isModuleAllowedForSession(session, m.moduleKey, moduleStates))
    .map((m) => m.moduleKey);

  return NextResponse.json({
    user: {
      ...session,
      mustChangePassword,
    },
    school,
    disabledModules,
    modules: moduleStates,
  });
}
