import type { NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';

export interface AuditLogInput {
  schoolId: string;
  actorId?: string | null;
  actorName: string;
  actorRole: string;
  action: string;
  targetType?: string | null;
  targetId?: string | null;
  summary: string;
  metadata?: Record<string, unknown> | null;
  ipAddress?: string | null;
}

export function getRequestIp(request?: NextRequest | Request | null): string | null {
  if (!request) return null;
  const xff = request.headers.get('x-forwarded-for');
  if (xff) {
    const first = xff.split(',')[0]?.trim();
    if (first) return first.slice(0, 64);
  }
  const realIp = request.headers.get('x-real-ip')?.trim();
  return realIp ? realIp.slice(0, 64) : null;
}

/**
 * Persists an administrative or operational activity record into AuditLog.
 * Errors are safely isolated so non-critical logging failures do not break primary workflows.
 */
export async function recordAuditLog(input: AuditLogInput): Promise<void> {
  try {
    await prisma.auditLog.create({
      data: {
        schoolId: input.schoolId,
        actorId: input.actorId ?? null,
        actorName: input.actorName.slice(0, 160),
        actorRole: input.actorRole.slice(0, 40),
        action: input.action.slice(0, 80),
        targetType: input.targetType ?? null,
        targetId: input.targetId ?? null,
        summary: input.summary.slice(0, 500),
        metadata: input.metadata ? JSON.stringify(input.metadata).slice(0, 4000) : null,
        ipAddress: input.ipAddress ?? null,
      },
    });
  } catch (err) {
    console.error('AuditLog write warning:', err instanceof Error ? err.message : 'unknown');
  }
}
