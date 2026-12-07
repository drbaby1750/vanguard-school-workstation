import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiAuth } from '@/lib/session';
import { getMedicalMediaObject } from '@/lib/media-storage';

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { session, error } = await requireApiAuth(['ADMIN', 'TEACHER', 'PARENT']);
  if (error) return error;

  const { id } = await context.params;
  const sig = await prisma.authoritySignatory.findFirst({
    where: { id, schoolId: session.schoolId },
    select: { signatureStorageKey: true, signatureMimeType: true },
  });
  if (!sig?.signatureStorageKey) {
    return NextResponse.json({ error: 'Signatory signature image not found.' }, { status: 404 });
  }

  const data = await getMedicalMediaObject(sig.signatureStorageKey);
  if (!data) {
    return NextResponse.json({ error: 'Signature file missing from storage.' }, { status: 404 });
  }

  return new NextResponse(new Uint8Array(data), {
    status: 200,
    headers: {
      'Content-Type': sig.signatureMimeType || 'image/png',
      'Content-Length': String(data.length),
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; sandbox",
    },
  });
}
