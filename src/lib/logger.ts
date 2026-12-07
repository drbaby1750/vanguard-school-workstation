/**
 * Redacts sensitive patterns (emails, bearer/JWT tokens, bcrypt hashes, long Prisma arg dumps)
 * before logging server errors so student PII and credentials never appear in cloud logs.
 */
export function sanitizeLogMessage(raw: string): string {
  return raw
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [REDACTED]')
    .replace(/eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]*/g, '[JWT_REDACTED]')
    .replace(/\$2[aby]\$\d{2}\$[./A-Za-z0-9]{20,}/g, '[HASH_REDACTED]')
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[EMAIL_REDACTED]')
    .slice(0, 320);
}

export function logServerError(context: string, err: unknown): void {
  if (err && typeof err === 'object') {
    const record = err as { name?: unknown; code?: unknown; message?: unknown };
    const name = typeof record.name === 'string' ? record.name : 'Error';
    const code = typeof record.code === 'string' ? ` (${record.code})` : '';
    const msg =
      typeof record.message === 'string'
        ? sanitizeLogMessage(record.message.split('\n')[0] ?? '')
        : 'Unexpected error';
    console.error(`[${context}] ${name}${code}: ${msg}`);
    return;
  }

  console.error(`[${context}] ${sanitizeLogMessage(String(err ?? 'Unknown error'))}`);
}
