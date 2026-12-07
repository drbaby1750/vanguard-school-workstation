import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getVerifiedSession } from '@/lib/session';
import { getBirthdayPermissionFlags } from '@/lib/birthdays';
import { runDailyBirthdayAutomation } from '@/lib/birthday-scheduler';

function verifyCronBearer(request: NextRequest): boolean {
  const configuredSecret = process.env.BIRTHDAY_CRON_SECRET?.trim();
  if (!configuredSecret) return false;
  const header = request.headers.get('authorization') || '';
  if (!header.startsWith('Bearer ')) return false;
  const presented = header.slice(7).trim();
  if (presented.length !== configuredSecret.length) return false;
  return crypto.timingSafeEqual(
    Buffer.from(presented, 'utf8'),
    Buffer.from(configuredSecret, 'utf8')
  );
}

export async function GET(request: NextRequest) {
  const isCronAuth = verifyCronBearer(request);
  if (isCronAuth) {
    const runs = await prisma.birthdayJobRun.findMany({
      orderBy: { startedAt: 'desc' },
      take: 20,
    });
    return NextResponse.json({ ok: true, schedulerActive: true, runs });
  }

  const session = await getVerifiedSession();
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  if (session.role !== 'ADMIN') {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }
  const perms = getBirthdayPermissionFlags(session);
  if (!perms.canManageSettings && !perms.canViewHistory && !perms.canSendMessages) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const runs = await prisma.birthdayJobRun.findMany({
    where: { schoolId: session.schoolId },
    orderBy: { startedAt: 'desc' },
    take: 30,
    include: { triggeredBy: { select: { name: true } } },
  });

  return NextResponse.json({
    ok: true,
    cronSecretConfigured: Boolean(process.env.BIRTHDAY_CRON_SECRET?.trim()),
    runs,
  });
}

export async function POST(request: NextRequest) {
  const isCronAuth = verifyCronBearer(request);
  if (isCronAuth) {
    const body = await request.json().catch(() => null);
    const summaries = await runDailyBirthdayAutomation({
      schoolId:
        typeof body?.schoolId === 'string' && body.schoolId.trim()
          ? body.schoolId.trim()
          : undefined,
      triggerSource: 'CRON',
      ignoreHourGate: true,
    });
    return NextResponse.json({ ok: true, mode: 'CRON', summaries });
  }

  const session = await getVerifiedSession();
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  if (session.role !== 'ADMIN') {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }
  const perms = getBirthdayPermissionFlags(session);
  if (!perms.canManageSettings && !perms.canSendMessages && !perms.canScheduleMessages) {
    return NextResponse.json(
      { error: 'Forbidden: Birthday scheduler permission required.' },
      { status: 403 }
    );
  }

  const body = await request.json().catch(() => null);
  const mode = body?.mode === 'CRON_SIMULATE' ? 'CRON' : 'MANUAL';
  const summaries = await runDailyBirthdayAutomation({
    schoolId: session.schoolId,
    triggerSource: mode,
    triggeredBy: { id: session.userId, name: session.name, role: session.role },
    ignoreHourGate: true,
  });

  return NextResponse.json({ ok: true, mode, summaries });
}
