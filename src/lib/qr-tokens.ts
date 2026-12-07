import crypto from 'crypto';
import QRCode from 'qrcode';

export type QrTokenPrefix = 'vsw1id' | 'vsw1gp' | 'vsw1doc';

function getEncryptionKey(): Buffer {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.trim().length < 16) {
    throw new Error('JWT_SECRET environment variable is missing or too short.');
  }
  return crypto.createHash('sha256').update(`vsw-qr-token-seal:${secret}`).digest();
}

/**
 * Generates an opaque, high-entropy QR token with zero embedded PII,
 * returning its plaintext payload, SHA-256 lookup hash, and AES-256-GCM sealed copy
 * for authorized re-printing.
 */
export function generateOpaqueQrToken(prefix: QrTokenPrefix): {
  rawToken: string;
  tokenHash: string;
  tokenCiphertext: string;
} {
  const entropy = crypto.randomBytes(24).toString('base64url');
  const rawToken = `${prefix}.${entropy}`;
  const tokenHash = hashQrToken(rawToken);
  const tokenCiphertext = sealQrToken(rawToken);
  return { rawToken, tokenHash, tokenCiphertext };
}

/**
 * Generates an HMAC-SHA256 verification code printed on official documents
 * so authenticity can also be verified manually alongside QR scanning.
 */
export function deriveDocumentVerificationCode(
  documentRef: string,
  contentHash: string,
  versionNumber: number
): string {
  const hmac = crypto
    .createHmac('sha256', getEncryptionKey())
    .update(`${documentRef}:${versionNumber}:${contentHash}`)
    .digest('hex')
    .toUpperCase();
  return `VSW-${hmac.slice(0, 4)}-${hmac.slice(4, 8)}`;
}

export function hashQrToken(rawInput: string): string {
  const normalized = rawInput.trim();
  return crypto.createHash('sha256').update(normalized).digest('hex');
}

export function sealQrToken(rawToken: string): string {
  const key = getEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(rawToken, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('base64url')}.${tag.toString('base64url')}.${encrypted.toString('base64url')}`;
}

export function unsealQrToken(ciphertext: string): string {
  const parts = ciphertext.split('.');
  if (parts.length !== 3) {
    throw new Error('Malformed encrypted QR token');
  }
  const [ivB64, tagB64, dataB64] = parts;
  const key = getEncryptionKey();
  const iv = Buffer.from(ivB64, 'base64url');
  const tag = Buffer.from(tagB64, 'base64url');
  const data = Buffer.from(dataB64, 'base64url');
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
}

/**
 * Extracts a clean opaque QR token from raw scanner/paste input or an in-app URI.
 * Note: Zero PII is ever parsed or expected from QR codes.
 */
export function normalizeScannedQrInput(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) return '';
  if (trimmed.includes('token=')) {
    try {
      const url = new URL(trimmed, 'https://localhost');
      const tokenParam = url.searchParams.get('token');
      if (tokenParam) return tokenParam.trim();
    } catch {
      // Fall back to regex extraction
      const match = /[?&]token=([^&\s]+)/.exec(trimmed);
      if (match?.[1]) return decodeURIComponent(match[1]).trim();
    }
  }
  return trimmed;
}

/**
 * Generates an offline ISO-18004 SVG QR code string containing only the opaque token.
 */
export async function renderQrSvg(
  payload: string,
  options?: { width?: number; darkColor?: string }
): Promise<string> {
  return QRCode.toString(payload, {
    type: 'svg',
    errorCorrectionLevel: 'M',
    margin: 1,
    width: options?.width ?? 160,
    color: {
      dark: options?.darkColor ?? '#0d3091',
      light: '#ffffff',
    },
  });
}

const IMAGE_ONLY_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
export const MAX_ID_PHOTO_BYTES = 3 * 1024 * 1024; // 3 MB

export function validateIdPhotoBuffer(
  mimeType: string,
  sizeBytes: number,
  bytes: Buffer
): { valid: true } | { valid: false; error: string } {
  if (!IMAGE_ONLY_TYPES.has(mimeType)) {
    return { valid: false, error: 'Photo must be JPEG, PNG, or WebP.' };
  }
  if (sizeBytes <= 0 || sizeBytes > MAX_ID_PHOTO_BYTES) {
    return { valid: false, error: 'Photo size must be 3 MB or less.' };
  }
  if (mimeType === 'image/jpeg' && (bytes.length < 3 || bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff)) {
    return { valid: false, error: 'Invalid JPEG header.' };
  }
  if (mimeType === 'image/png' && (bytes.length < 4 || bytes[0] !== 0x89 || bytes[1] !== 0x50 || bytes[2] !== 0x4e || bytes[3] !== 0x47)) {
    return { valid: false, error: 'Invalid PNG header.' };
  }
  if (
    mimeType === 'image/webp' &&
    (bytes.length < 12 || bytes.subarray(0, 4).toString('ascii') !== 'RIFF' || bytes.subarray(8, 12).toString('ascii') !== 'WEBP')
  ) {
    return { valid: false, error: 'Invalid WebP header.' };
  }
  return { valid: true };
}
