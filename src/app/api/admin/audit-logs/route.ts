import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiAuth } from '@/lib/session';

export async function GET(request: NextRequest) {
  const { session, error } = await requireApiAuth(['ADMIN'], {
    permission: 'VIEW_AUDIT_LOGS',
  });
  if (error) return error;

  const { searchParams } = new URL(request.url);
  const action = searchParams.get('action')?.trim() || undefined;
  const actorRole = searchParams.get('actorRole')?.trim() || undefined;
  const targetType = searchParams.get('targetType')?.trim() || undefined;
  const search = searchParams.get('search')?.trim() || undefined;
  const fromRaw = searchParams.get('from')?.trim() || undefined;
  const toRaw = searchParams.get('to')?.trim() || undefined;
  const limitRaw = Number(searchParams.get('limit') || 100);
  const limit = Number.isFinite(limitRaw) ? Math.min(Math.max(limitRaw, 10), 250) : 100;

  const createdAtFilter: { gte?: Date; lte?: Date } = {};
  if (fromRaw) {
    const parsedFrom = new Date(fromRaw);
    if (!Number.isNaN(parsedFrom.getTime())) createdAtFilter.gte = parsedFrom;
  }
  if (toRaw) {
    const parsedTo = new Date(toRaw);
    if (!Number.isNaN(parsedTo.getTime())) {
      parsedTo.setHours(23, 59, 59, 999);
      createdAtFilter.lte = parsedTo;
    }
  }

  const where = {
    schoolId: session.schoolId,
    ...(!session.isSuperAdmin ? { action: { not: 'DIRECT_MESSAGE_SENT' } } : {}),
    ...(action
      ? !session.isSuperAdmin && action === 'DIRECT_MESSAGE_SENT'
        ? { id: '__forbidden__' }
        : { action }
      : {}),
    ...(actorRole ? { actorRole } : {}),
    ...(targetType ? { targetType } : {}),
    ...(Object.keys(createdAtFilter).length > 0 ? { createdAt: createdAtFilter } : {}),
    ...(search
      ? {
          OR: [
            { summary: { contains: search, mode: 'insensitive' as const } },
            { actorName: { contains: search, mode: 'insensitive' as const } },
            { action: { contains: search, mode: 'insensitive' as const } },
            { targetId: { contains: search, mode: 'insensitive' as const } },
          ],
        }
      : {}),
  };

  const [logs, distinctActions] = await Promise.all([
    prisma.auditLog.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: limit,
    }),
    prisma.auditLog.findMany({
      where: {
        schoolId: session.schoolId,
        ...(!session.isSuperAdmin ? { action: { not: 'DIRECT_MESSAGE_SENT' } } : {}),
      },
      distinct: ['action'],
      select: { action: true },
      orderBy: { action: 'asc' },
    }),
  ]);

  return NextResponse.json({
    logs,
    availableActions: distinctActions.map((a) => a.action),
  });
}
