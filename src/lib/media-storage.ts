import crypto from 'crypto';
import fs from 'fs/promises';
import path from 'path';
import { logServerError } from '@/lib/logger';

export const MAX_MEDICAL_MEDIA_BYTES = 10 * 1024 * 1024; // 10 MB

export const ALLOWED_MEDICAL_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'application/pdf',
  'video/mp4',
  'video/webm',
]);

const MIME_TO_EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'application/pdf': 'pdf',
  'video/mp4': 'mp4',
  'video/webm': 'webm',
};

interface BucketConfig {
  endpoint: string;
  bucket: string;
  region: string;
  urlStyle: 'virtual-host' | 'path';
  accessKeyId: string;
  secretAccessKey: string;
}

function getBucketConfig(): BucketConfig | null {
  const endpoint = process.env.BUCKET_ENDPOINT?.trim() || '';
  const bucket = process.env.BUCKET_NAME?.trim() || '';
  const region = process.env.BUCKET_REGION?.trim() || 'auto';
  const urlStyle =
    process.env.BUCKET_URL_STYLE?.trim() === 'path' ? 'path' : 'virtual-host';
  const accessKeyId = process.env.BUCKET_ACCESS_KEY_ID?.trim() || '';
  const secretAccessKey = process.env.BUCKET_SECRET_ACCESS_KEY?.trim() || '';

  if (!endpoint || !bucket || !accessKeyId || !secretAccessKey) {
    return null;
  }

  return {
    endpoint: endpoint.replace(/\/+$/, ''),
    bucket,
    region,
    urlStyle,
    accessKeyId,
    secretAccessKey,
  };
}

function getLocalMediaRoot(): string {
  const configured = process.env.LOCAL_MEDIA_DIR?.trim();
  return configured
    ? path.resolve(configured)
    : path.join(process.cwd(), '.private-media');
}

function resolveSafeLocalPath(storageKey: string): string {
  const root = getLocalMediaRoot();
  const normalizedKey = storageKey.replace(/^\/+/, '').replace(/\\/g, '/');
  if (normalizedKey.includes('..')) {
    throw new Error('Invalid storage key');
  }
  const fullPath = path.resolve(root, normalizedKey);
  if (!fullPath.startsWith(root + path.sep) && fullPath !== root) {
    throw new Error('Unsafe storage path');
  }
  return fullPath;
}

function sha256Hex(data: Buffer | string): string {
  return crypto.createHash('sha256').update(data).digest('hex');
}

function hmacSha256(key: Buffer | string, data: string): Buffer {
  return crypto.createHmac('sha256', key).update(data).digest();
}

function encodeS3Key(key: string): string {
  return key
    .replace(/^\/+/, '')
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');
}

function buildS3Target(
  cfg: BucketConfig,
  storageKey: string
): { url: string; canonicalUri: string; host: string } {
  const parsed = new URL(cfg.endpoint);
  const encodedKey = encodeS3Key(storageKey);

  if (cfg.urlStyle === 'path') {
    const canonicalUri = `/${encodeURIComponent(cfg.bucket)}/${encodedKey}`;
    return {
      url: `${parsed.protocol}//${parsed.host}${canonicalUri}`,
      canonicalUri,
      host: parsed.host,
    };
  }

  const host = `${cfg.bucket}.${parsed.host}`;
  const canonicalUri = `/${encodedKey}`;
  return {
    url: `${parsed.protocol}//${host}${canonicalUri}`,
    canonicalUri,
    host,
  };
}

async function signedS3Fetch(
  cfg: BucketConfig,
  method: 'GET' | 'PUT' | 'DELETE',
  storageKey: string,
  payload?: Buffer,
  contentType?: string
): Promise<Response> {
  const { url, canonicalUri, host } = buildS3Target(cfg, storageKey);
  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);
  const bodyBuffer = payload ?? Buffer.alloc(0);
  const payloadHash = sha256Hex(bodyBuffer);

  const headersMap: Record<string, string> = {
    host,
    'x-amz-content-sha256': payloadHash,
    'x-amz-date': amzDate,
  };
  if (contentType) {
    headersMap['content-type'] = contentType;
  }

  const sortedHeaderKeys = Object.keys(headersMap).sort();
  const canonicalHeaders = sortedHeaderKeys
    .map((k) => `${k}:${headersMap[k]}\n`)
    .join('');
  const signedHeaders = sortedHeaderKeys.join(';');

  const canonicalRequest = [
    method,
    canonicalUri,
    '',
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join('\n');

  const credentialScope = `${dateStamp}/${cfg.region}/s3/aws4_request`;
  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    credentialScope,
    sha256Hex(canonicalRequest),
  ].join('\n');

  const kDate = hmacSha256(`AWS4${cfg.secretAccessKey}`, dateStamp);
  const kRegion = hmacSha256(kDate, cfg.region);
  const kService = hmacSha256(kRegion, 's3');
  const kSigning = hmacSha256(kService, 'aws4_request');
  const signature = crypto
    .createHmac('sha256', kSigning)
    .update(stringToSign)
    .digest('hex');

  const authorization = `AWS4-HMAC-SHA256 Credential=${cfg.accessKeyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;

  const fetchHeaders: Record<string, string> = {
    Authorization: authorization,
    'x-amz-content-sha256': payloadHash,
    'x-amz-date': amzDate,
  };
  if (contentType) {
    fetchHeaders['Content-Type'] = contentType;
  }

  return fetch(url, {
    method,
    headers: fetchHeaders,
    body: method === 'PUT' ? new Uint8Array(bodyBuffer) : undefined,
    signal: AbortSignal.timeout(15000),
  });
}

export function validateMedicalMediaFile(
  mimeType: string,
  sizeBytes: number,
  bytes: Buffer
): { valid: true } | { valid: false; error: string } {
  if (!ALLOWED_MEDICAL_MIME_TYPES.has(mimeType)) {
    return {
      valid: false,
      error:
        'Unsupported file type. Allowed formats: JPEG, PNG, WebP, GIF, PDF, MP4, WebM.',
    };
  }

  if (sizeBytes <= 0 || sizeBytes > MAX_MEDICAL_MEDIA_BYTES) {
    return {
      valid: false,
      error: 'Attachment size must be between 1 byte and 10 MB.',
    };
  }

  // Magic-byte signature validation for supported image, document & video formats
  if (mimeType === 'image/jpeg') {
    if (bytes.length < 3 || bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) {
      return { valid: false, error: 'Invalid JPEG file header.' };
    }
  } else if (mimeType === 'image/png') {
    const sig = [0x89, 0x50, 0x4e, 0x47];
    if (bytes.length < 4 || !sig.every((b, idx) => bytes[idx] === b)) {
      return { valid: false, error: 'Invalid PNG file header.' };
    }
  } else if (mimeType === 'image/gif') {
    const header = bytes.subarray(0, 6).toString('ascii');
    if (header !== 'GIF87a' && header !== 'GIF89a') {
      return { valid: false, error: 'Invalid GIF file header.' };
    }
  } else if (mimeType === 'image/webp') {
    const riff = bytes.subarray(0, 4).toString('ascii');
    const webp = bytes.subarray(8, 12).toString('ascii');
    if (riff !== 'RIFF' || webp !== 'WEBP') {
      return { valid: false, error: 'Invalid WebP file header.' };
    }
  } else if (mimeType === 'application/pdf') {
    if (bytes.subarray(0, 4).toString('ascii') !== '%PDF') {
      return { valid: false, error: 'Invalid PDF file header.' };
    }
  } else if (mimeType === 'video/mp4') {
    if (bytes.length < 8 || bytes.subarray(4, 8).toString('ascii') !== 'ftyp') {
      return { valid: false, error: 'Invalid MP4 container signature.' };
    }
  } else if (mimeType === 'video/webm') {
    const ebml = [0x1a, 0x45, 0xdf, 0xa3];
    if (bytes.length < 4 || !ebml.every((b, idx) => bytes[idx] === b)) {
      return { valid: false, error: 'Invalid WebM container signature.' };
    }
  }

  return { valid: true };
}

export function buildMedicalStorageKey(
  schoolId: string,
  studentId: string,
  reportId: string,
  mimeType: string
): string {
  const ext = MIME_TO_EXT[mimeType] || 'bin';
  const id = crypto.randomUUID();
  return `medical/${schoolId}/${studentId}/${reportId}/${id}.${ext}`;
}

export function sanitizeFilename(name: string): string {
  const cleaned = name
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 120);
  return cleaned || 'attachment';
}

export async function putMedicalMediaObject(
  storageKey: string,
  bytes: Buffer,
  mimeType: string
): Promise<'bucket' | 'local-private'> {
  const bucketCfg = getBucketConfig();
  if (bucketCfg) {
    const res = await signedS3Fetch(bucketCfg, 'PUT', storageKey, bytes, mimeType);
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(`Bucket upload failed (${res.status}): ${errText}`);
    }
    return 'bucket';
  }

  const localPath = resolveSafeLocalPath(storageKey);
  await fs.mkdir(path.dirname(localPath), { recursive: true });
  await fs.writeFile(localPath, bytes);
  return 'local-private';
}

export async function getMedicalMediaObject(storageKey: string): Promise<Buffer | null> {
  const bucketCfg = getBucketConfig();
  if (bucketCfg) {
    const res = await signedS3Fetch(bucketCfg, 'GET', storageKey);
    if (res.ok) {
      const arr = await res.arrayBuffer();
      return Buffer.from(arr);
    }
    if (res.status !== 404) {
      throw new Error(`Bucket download failed (${res.status})`);
    }
  }

  // Fallback to private non-public local directory (for local dev or seeded files)
  try {
    const localPath = resolveSafeLocalPath(storageKey);
    return await fs.readFile(localPath);
  } catch {
    return null;
  }
}

export async function deleteMedicalMediaObject(storageKey: string): Promise<void> {
  const bucketCfg = getBucketConfig();
  if (bucketCfg) {
    try {
      const res = await signedS3Fetch(bucketCfg, 'DELETE', storageKey);
      if (!res.ok && res.status !== 404) {
        logServerError('deleteMedicalMediaObject', `Bucket DELETE returned ${res.status}`);
      }
    } catch (err) {
      logServerError('deleteMedicalMediaObject', err);
    }
  }

  try {
    const localPath = resolveSafeLocalPath(storageKey);
    await fs.unlink(localPath);
  } catch {
    // Ignore missing local file
  }
}
