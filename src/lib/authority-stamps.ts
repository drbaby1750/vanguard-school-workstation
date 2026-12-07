import crypto from 'crypto';
import { prisma } from '@/lib/prisma';
import { recordAuditLog } from '@/lib/audit';
import { getMedicalMediaObject } from '@/lib/media-storage';
import {
  deriveDocumentVerificationCode,
  generateOpaqueQrToken,
  hashQrToken,
  normalizeScannedQrInput,
  renderQrSvg,
} from '@/lib/qr-tokens';
import {
  buildAuthorityStampSvg,
  DEFAULT_OFFICIAL_SCHOOL_NAME,
  parseStampDesignConfig,
  type StampDesignConfig,
  type StampPlacementType,
} from '@/lib/stamp-svg';

export interface AuthoritySettings {
  officialSchoolName: string;
  syncSchoolProfileName: boolean;
  strictDualControlDefault: boolean;
  publicVerificationEnabled: boolean;
  defaultStampOpacity: number;
}

export interface RenderedStampSnapshot {
  stampId: string;
  stampVersionId: string;
  stampVersionNumber: number;
  code: string;
  name: string;
  markType: string;
  sourceMode: string;
  officialSchoolNameSnapshot: string;
  renderedSvg: string | null;
  imageDataUrl: string | null;
  widthPx: number;
  heightPx: number;
  opacity: number;
  placement: StampPlacementType;
  effectiveFrom: string | null;
}

const AUTHORITY_ALLOWED_IMAGE_MIMES = new Set([
  'image/png',
  'image/webp',
  'image/jpeg',
]);
export const MAX_AUTHORITY_ASSET_BYTES = 4 * 1024 * 1024; // 4 MB

/**
 * Validates PNG (preserving alpha channel), WebP, and JPEG uploads by magic bytes.
 */
export function validateAuthorityImageBuffer(
  mimeType: string,
  sizeBytes: number,
  bytes: Buffer
): { valid: true } | { valid: false; error: string } {
  if (!AUTHORITY_ALLOWED_IMAGE_MIMES.has(mimeType)) {
    return {
      valid: false,
      error: 'Stamp/signature asset must be a transparent PNG, WebP, or JPEG image.',
    };
  }
  if (sizeBytes <= 0 || sizeBytes > MAX_AUTHORITY_ASSET_BYTES) {
    return { valid: false, error: 'Image file size must be 4 MB or less.' };
  }
  if (
    mimeType === 'image/png' &&
    (bytes.length < 4 ||
      bytes[0] !== 0x89 ||
      bytes[1] !== 0x50 ||
      bytes[2] !== 0x4e ||
      bytes[3] !== 0x47)
  ) {
    return { valid: false, error: 'Invalid PNG file signature.' };
  }
  if (
    mimeType === 'image/webp' &&
    (bytes.length < 12 ||
      bytes.subarray(0, 4).toString('ascii') !== 'RIFF' ||
      bytes.subarray(8, 12).toString('ascii') !== 'WEBP')
  ) {
    return { valid: false, error: 'Invalid WebP file signature.' };
  }
  if (
    mimeType === 'image/jpeg' &&
    (bytes.length < 3 || bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff)
  ) {
    return { valid: false, error: 'Invalid JPEG file signature.' };
  }
  return { valid: true };
}

export function parseAuthoritySettings(
  rawJson: string | null | undefined,
  schoolNameFallback?: string | null
): AuthoritySettings {
  const defaultOfficialName =
    schoolNameFallback?.trim() || DEFAULT_OFFICIAL_SCHOOL_NAME;

  let parsed: Partial<AuthoritySettings> = {};
  if (rawJson && rawJson.trim()) {
    try {
      const obj = JSON.parse(rawJson);
      if (obj && typeof obj === 'object' && !Array.isArray(obj)) {
        parsed = obj as Partial<AuthoritySettings>;
      }
    } catch {
      parsed = {};
    }
  }

  return {
    officialSchoolName:
      typeof parsed.officialSchoolName === 'string' && parsed.officialSchoolName.trim()
        ? parsed.officialSchoolName.trim().slice(0, 80)
        : defaultOfficialName,
    syncSchoolProfileName: Boolean(parsed.syncSchoolProfileName),
    strictDualControlDefault: parsed.strictDualControlDefault !== false,
    publicVerificationEnabled: parsed.publicVerificationEnabled !== false,
    defaultStampOpacity:
      typeof parsed.defaultStampOpacity === 'number' &&
      Number.isFinite(parsed.defaultStampOpacity)
        ? Math.max(0.25, Math.min(1, parsed.defaultStampOpacity))
        : 0.92,
  };
}

export function parseJsonStringArray(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
      : [];
  } catch {
    return [];
  }
}

export async function readStorageObjectAsDataUrl(
  storageKey: string | null | undefined,
  mimeType: string | null | undefined
): Promise<string | null> {
  if (!storageKey) return null;
  try {
    const data = await getMedicalMediaObject(storageKey);
    if (!data || data.length === 0) return null;
    const safeMime = mimeType?.trim() || 'image/png';
    return `data:${safeMime};base64,${data.toString('base64')}`;
  } catch {
    return null;
  }
}

export async function getConfiguredOfficialSchoolName(schoolId: string): Promise<{
  officialSchoolName: string;
  schoolName: string;
  schoolCode: string;
  logoStorageKey: string | null;
  logoMimeType: string | null;
  settings: AuthoritySettings;
}> {
  const school = await prisma.school.findUnique({
    where: { id: schoolId },
    select: {
      name: true,
      code: true,
      logoStorageKey: true,
      logoMimeType: true,
      authoritySettingsJson: true,
    },
  });
  const settings = parseAuthoritySettings(school?.authoritySettingsJson, school?.name);
  return {
    officialSchoolName: settings.officialSchoolName || DEFAULT_OFFICIAL_SCHOOL_NAME,
    schoolName: school?.name || DEFAULT_OFFICIAL_SCHOOL_NAME,
    schoolCode: school?.code || 'VSW',
    logoStorageKey: school?.logoStorageKey ?? null,
    logoMimeType: school?.logoMimeType ?? null,
    settings,
  };
}

/**
 * Resolves the SVG/PNG data URL needed to render a stamp version cleanly across
 * server HTML, client previews, ID cards, report cards, exams, and birthday cards.
 */
export async function buildRenderedStampSnapshot(params: {
  stamp: {
    id: string;
    code: string;
    name: string;
    markType: string;
    sourceMode: string;
  };
  version: {
    id: string;
    versionNumber: number;
    sourceMode: string;
    officialSchoolNameSnapshot: string;
    designConfigJson: string;
    centerEmblemStorageKey: string | null;
    centerEmblemMimeType: string | null;
    imageStorageKey: string | null;
    imageMimeType: string | null;
    renderedSvg: string | null;
    effectiveFrom: Date | null;
  };
  schoolLogoStorageKey?: string | null;
  schoolLogoMimeType?: string | null;
  placementOverride?: StampPlacementType;
  idPrefix?: string;
}): Promise<RenderedStampSnapshot> {
  const { stamp, version } = params;
  const design = parseStampDesignConfig(
    version.designConfigJson,
    version.officialSchoolNameSnapshot
  );

  if (version.sourceMode === 'UPLOADED' && version.imageStorageKey) {
    const uploadedDataUrl = await readStorageObjectAsDataUrl(
      version.imageStorageKey,
      version.imageMimeType
    );
    return {
      stampId: stamp.id,
      stampVersionId: version.id,
      stampVersionNumber: version.versionNumber,
      code: stamp.code,
      name: stamp.name,
      markType: stamp.markType,
      sourceMode: 'UPLOADED',
      officialSchoolNameSnapshot: version.officialSchoolNameSnapshot,
      renderedSvg: null,
      imageDataUrl: uploadedDataUrl,
      widthPx: design.widthPx,
      heightPx: design.heightPx,
      opacity: design.opacity,
      placement: params.placementOverride ?? design.defaultPlacement,
      effectiveFrom: version.effectiveFrom ? version.effectiveFrom.toISOString() : null,
    };
  }

  let emblemDataUrl: string | null = null;
  if (design.centerMode === 'CUSTOM_EMBLEM' && version.centerEmblemStorageKey) {
    emblemDataUrl = await readStorageObjectAsDataUrl(
      version.centerEmblemStorageKey,
      version.centerEmblemMimeType
    );
  } else if (design.centerMode === 'SCHOOL_LOGO' && params.schoolLogoStorageKey) {
    emblemDataUrl = await readStorageObjectAsDataUrl(
      params.schoolLogoStorageKey,
      params.schoolLogoMimeType
    );
  }

  const svg = buildAuthorityStampSvg(design, {
    emblemDataUrl,
    idPrefix: params.idPrefix ?? `pv_${version.id.slice(-8)}`,
  });

  return {
    stampId: stamp.id,
    stampVersionId: version.id,
    stampVersionNumber: version.versionNumber,
    code: stamp.code,
    name: stamp.name,
    markType: stamp.markType,
    sourceMode: 'DESIGNED',
    officialSchoolNameSnapshot: version.officialSchoolNameSnapshot,
    renderedSvg: svg,
    imageDataUrl: `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`,
    widthPx: design.widthPx,
    heightPx: design.heightPx,
    opacity: design.opacity,
    placement: params.placementOverride ?? design.defaultPlacement,
    effectiveFrom: version.effectiveFrom ? version.effectiveFrom.toISOString() : null,
  };
}

/**
 * Seeds configurable starter authority marks, workflows, and default Super Admin
 * signatory aligned to the school's actual PostgreSQL departments and staff.
 */
export async function ensureSchoolAuthoritySetup(
  schoolId: string,
  actor?: { id?: string | null; name?: string; role?: string }
): Promise<void> {
  const [schoolInfo, existingStampCount, existingCatCount, departments, superAdmins] =
    await Promise.all([
      getConfiguredOfficialSchoolName(schoolId),
      prisma.authorityStamp.count({ where: { schoolId } }),
      prisma.documentAuthorityCategory.count({ where: { schoolId } }),
      prisma.department.findMany({
        where: { schoolId },
        select: { name: true, category: true },
      }),
      prisma.staff.findMany({
        where: { schoolId, active: true, isSuperAdmin: true, role: 'ADMIN' },
        select: { id: true, name: true, jobTitle: true, department: { select: { name: true } } },
        take: 3,
      }),
    ]);

  const officialName = schoolInfo.officialSchoolName;
  const adminDeptLabel =
    departments.find((d) => d.category === 'ADMINISTRATION')?.name ||
    'Administration & Bursary';
  const academicDeptLabel =
    departments.find((d) => d.category === 'ACADEMIC')?.name || 'Academic Office';

  if (existingStampCount === 0) {
    const starterSpecs: Array<{
      code: string;
      name: string;
      markType: string;
      description: string;
      design: Partial<StampDesignConfig>;
    }> = [
      {
        code: 'OFFICIAL_SCHOOL_SEAL',
        name: 'Official School Seal',
        markType: 'SEAL',
        description:
          'Primary circular institutional seal for ID cards, certificates, birthday keepsakes, and official headers.',
        design: {
          officialSchoolName: officialName,
          useOfficialSchoolNameForUpperArc: true,
          lowerArcText: 'OFFICIAL SCHOOL SEAL',
          centerMode: 'SCHOOL_LOGO',
          centerBadgeText: 'OFFICIAL',
          officeDesignation: adminDeptLabel,
          layoutType: 'CIRCULAR_DOUBLE_RING',
          stampColor: '#0d3091',
          borderThickness: 3.5,
          fontFamily: 'SERIF',
          letterSpacing: 1.5,
          widthPx: 200,
          heightPx: 200,
          opacity: 0.9,
          defaultPlacement: 'BOTTOM_RIGHT',
        },
      },
      {
        code: 'PRINCIPAL_APPROVAL',
        name: "Principal's Approval Stamp",
        markType: 'APPROVAL_STAMP',
        description:
          'Formal rectangular approval mark for executive sign-off on academic transcripts, certificates, and official letters.',
        design: {
          officialSchoolName: officialName,
          useOfficialSchoolNameForUpperArc: true,
          lowerArcText: 'APPROVED',
          centerMode: 'TEXT_ONLY',
          centerBadgeText: 'APPROVED',
          officeDesignation: 'Office of the Principal',
          layoutType: 'RECTANGULAR_BOX',
          stampColor: '#0d3091',
          borderThickness: 3,
          fontFamily: 'SERIF',
          letterSpacing: 1.2,
          widthPx: 250,
          heightPx: 124,
          opacity: 0.92,
          defaultPlacement: 'SIGNATURE_AREA',
        },
      },
      {
        code: 'EXAMINATION_OFFICE',
        name: 'Examination Office Stamp',
        markType: 'EXAM_STAMP',
        description:
          'Confidentiality & approval stamp strictly reserved for vetted examination question banks and papers.',
        design: {
          officialSchoolName: officialName,
          useOfficialSchoolNameForUpperArc: true,
          lowerArcText: 'EXAMINATION OFFICE',
          centerMode: 'TEXT_ONLY',
          centerBadgeText: 'CONFIDENTIAL',
          officeDesignation: academicDeptLabel,
          layoutType: 'CIRCULAR_DOUBLE_RING',
          stampColor: '#991b1b',
          borderThickness: 3.5,
          fontFamily: 'SANS',
          letterSpacing: 1.4,
          widthPx: 200,
          heightPx: 200,
          opacity: 0.9,
          defaultPlacement: 'TOP_RIGHT',
        },
      },
      {
        code: 'ADMINISTRATIVE_APPROVAL',
        name: 'Administrative Approval Stamp',
        markType: 'ADMIN_STAMP',
        description:
          'Official administrative endorsement for school letters, financial clearances, and internal management reports.',
        design: {
          officialSchoolName: officialName,
          useOfficialSchoolNameForUpperArc: true,
          lowerArcText: 'ADMINISTRATION',
          centerMode: 'TEXT_ONLY',
          centerBadgeText: 'AUTHENTICATED',
          officeDesignation: adminDeptLabel,
          layoutType: 'RECTANGULAR_BOX',
          stampColor: '#1e293b',
          borderThickness: 3,
          fontFamily: 'SANS',
          letterSpacing: 1.2,
          widthPx: 250,
          heightPx: 124,
          opacity: 0.92,
          defaultPlacement: 'BOTTOM_RIGHT',
        },
      },
      {
        code: 'ACADEMIC_OFFICE',
        name: 'Academic & Assessment Seal',
        markType: 'ACADEMIC_STAMP',
        description:
          'Institutional endorsement for termly report cards, continuous assessment records, and academic transcripts.',
        design: {
          officialSchoolName: officialName,
          useOfficialSchoolNameForUpperArc: true,
          lowerArcText: 'ACADEMIC OFFICE',
          centerMode: 'TEXT_ONLY',
          centerBadgeText: 'VERIFIED',
          officeDesignation: academicDeptLabel,
          layoutType: 'OVAL_SEAL',
          stampColor: '#065f46',
          borderThickness: 3.2,
          fontFamily: 'SERIF',
          letterSpacing: 1.4,
          widthPx: 240,
          heightPx: 156,
          opacity: 0.92,
          defaultPlacement: 'SIGNATURE_AREA',
        },
      },
    ];

    const now = new Date();
    for (const spec of starterSpecs) {
      const parsedDesign = parseStampDesignConfig(spec.design, officialName);
      const renderedSvg = buildAuthorityStampSvg(parsedDesign, {
        idPrefix: `seed_${spec.code.toLowerCase()}`,
      });
      const createdStamp = await prisma.authorityStamp.create({
        data: {
          schoolId,
          code: spec.code,
          name: spec.name,
          markType: spec.markType,
          sourceMode: 'DESIGNED',
          description: spec.description,
          status: 'ACTIVE',
          createdById: actor?.id ?? null,
          updatedById: actor?.id ?? null,
        },
      });
      const createdVersion = await prisma.authorityStampVersion.create({
        data: {
          stampId: createdStamp.id,
          versionNumber: 1,
          status: 'ACTIVE',
          sourceMode: 'DESIGNED',
          officialSchoolNameSnapshot: officialName,
          designConfigJson: JSON.stringify(parsedDesign),
          renderedSvg,
          changeReason: 'Initial system authority mark configuration',
          effectiveFrom: now,
          createdById: actor?.id ?? null,
          createdByName: actor?.name || 'System Initialization',
          activatedById: actor?.id ?? null,
          activatedByName: actor?.name || 'System Initialization',
          activatedAt: now,
        },
      });
      await prisma.authorityStamp.update({
        where: { id: createdStamp.id },
        data: { activeVersionId: createdVersion.id },
      });
    }
  }

  if (existingCatCount === 0) {
    const stamps = await prisma.authorityStamp.findMany({
      where: { schoolId },
      select: { id: true, code: true },
    });
    const byCode = new Map(stamps.map((s) => [s.code, s.id]));

    const categories: Array<{
      code: string;
      name: string;
      description: string;
      defaultDepartmentLabel: string;
      defaultStampCode: string;
      defaultPlacement: StampPlacementType;
      requireReview: boolean;
      requireApproval: boolean;
      autoStampOnApprove: boolean;
      allowGeneratorSelfApprove: boolean;
      isConfidential: boolean;
      confidentialityLabel?: string;
      showVerificationQr: boolean;
      publicVerifiable: boolean;
    }> = [
      {
        code: 'ID_CARD_STUDENT',
        name: 'Student Identity Cards',
        description: 'Official CR80 student identification cards & QR printouts.',
        defaultDepartmentLabel: adminDeptLabel,
        defaultStampCode: 'OFFICIAL_SCHOOL_SEAL',
        defaultPlacement: 'CARD_BACK_RIGHT',
        requireReview: false,
        requireApproval: false,
        autoStampOnApprove: true,
        allowGeneratorSelfApprove: true,
        isConfidential: false,
        showVerificationQr: true,
        publicVerifiable: false,
      },
      {
        code: 'ID_CARD_STAFF',
        name: 'Staff Identity Cards',
        description: 'Official CR80 teaching, boarding, clinic & administrative ID cards.',
        defaultDepartmentLabel: adminDeptLabel,
        defaultStampCode: 'OFFICIAL_SCHOOL_SEAL',
        defaultPlacement: 'CARD_BACK_RIGHT',
        requireReview: false,
        requireApproval: false,
        autoStampOnApprove: true,
        allowGeneratorSelfApprove: true,
        isConfidential: false,
        showVerificationQr: true,
        publicVerifiable: false,
      },
      {
        code: 'REPORT_CARD',
        name: 'Academic Reports & Result Sheets',
        description: 'Published termly academic report card snapshots.',
        defaultDepartmentLabel: academicDeptLabel,
        defaultStampCode: 'ACADEMIC_OFFICE',
        defaultPlacement: 'SIGNATURE_AREA',
        requireReview: false,
        requireApproval: true,
        autoStampOnApprove: true,
        allowGeneratorSelfApprove: false,
        isConfidential: false,
        showVerificationQr: true,
        publicVerifiable: true,
      },
      {
        code: 'EXAM_PAPER',
        name: 'Examination Documents & Sheets',
        description: 'Approved examination question papers and confidential marking sheets.',
        defaultDepartmentLabel: 'Examination Office',
        defaultStampCode: 'EXAMINATION_OFFICE',
        defaultPlacement: 'TOP_RIGHT',
        requireReview: true,
        requireApproval: true,
        autoStampOnApprove: true,
        allowGeneratorSelfApprove: false,
        isConfidential: true,
        confidentialityLabel: 'CONFIDENTIAL — AUTHORISED EXAMINATION STAFF ONLY',
        showVerificationQr: true,
        publicVerifiable: true,
      },
      {
        code: 'BIRTHDAY_CARD_STUDENT',
        name: 'Student Birthday Cards',
        description: 'Celebratory student birthday keepsakes with institutional school seal.',
        defaultDepartmentLabel: adminDeptLabel,
        defaultStampCode: 'OFFICIAL_SCHOOL_SEAL',
        defaultPlacement: 'BOTTOM_RIGHT',
        requireReview: false,
        requireApproval: false,
        autoStampOnApprove: true,
        allowGeneratorSelfApprove: true,
        isConfidential: false,
        showVerificationQr: false,
        publicVerifiable: false,
      },
      {
        code: 'BIRTHDAY_CARD_STAFF',
        name: 'Staff Birthday Cards',
        description: 'Celebratory faculty & staff tribute cards with institutional seal.',
        defaultDepartmentLabel: adminDeptLabel,
        defaultStampCode: 'OFFICIAL_SCHOOL_SEAL',
        defaultPlacement: 'BOTTOM_RIGHT',
        requireReview: false,
        requireApproval: false,
        autoStampOnApprove: true,
        allowGeneratorSelfApprove: true,
        isConfidential: false,
        showVerificationQr: false,
        publicVerifiable: false,
      },
      {
        code: 'OFFICIAL_LETTER',
        name: 'Official School Letters & Reports',
        description: 'Official attestation letters, transfer letters & administrative memos.',
        defaultDepartmentLabel: adminDeptLabel,
        defaultStampCode: 'ADMINISTRATIVE_APPROVAL',
        defaultPlacement: 'SIGNATURE_AREA',
        requireReview: false,
        requireApproval: true,
        autoStampOnApprove: true,
        allowGeneratorSelfApprove: false,
        isConfidential: false,
        showVerificationQr: true,
        publicVerifiable: true,
      },
      {
        code: 'CERTIFICATE',
        name: 'Official Certificates & Testimonials',
        description: 'School testimonials, completion certificates & merit awards.',
        defaultDepartmentLabel: 'Office of the Principal',
        defaultStampCode: 'PRINCIPAL_APPROVAL',
        defaultPlacement: 'BOTTOM_RIGHT',
        requireReview: true,
        requireApproval: true,
        autoStampOnApprove: true,
        allowGeneratorSelfApprove: false,
        isConfidential: false,
        showVerificationQr: true,
        publicVerifiable: true,
      },
    ];

    await prisma.documentAuthorityCategory.createMany({
      data: categories.map((c) => ({
        schoolId,
        code: c.code,
        name: c.name,
        description: c.description,
        defaultDepartmentLabel: c.defaultDepartmentLabel,
        requiresStamp: true,
        defaultStampId: byCode.get(c.defaultStampCode) ?? null,
        defaultPlacement: c.defaultPlacement,
        requireReview: c.requireReview,
        requireApproval: c.requireApproval,
        autoStampOnApprove: c.autoStampOnApprove,
        allowGeneratorSelfApprove: c.allowGeneratorSelfApprove,
        isConfidential: c.isConfidential,
        confidentialityLabel: c.confidentialityLabel ?? null,
        showVerificationQr: c.showVerificationQr,
        publicVerifiable: c.publicVerifiable,
        active: true,
      })),
      skipDuplicates: true,
    });
  }

  // Ensure existing Super Admin has an active baseline signatory record if none exist yet
  const signatoryCount = await prisma.authoritySignatory.count({ where: { schoolId } });
  if (signatoryCount === 0 && superAdmins.length > 0) {
    for (const sa of superAdmins) {
      await prisma.authoritySignatory.createMany({
        data: [
          {
            schoolId,
            staffId: sa.id,
            designationTitle: sa.jobTitle || 'School Super Admin & Principal',
            departmentLabel: sa.department?.name || adminDeptLabel,
            canReview: true,
            canApprove: true,
            canStamp: true,
            allowedCategoryCodesJson: JSON.stringify(['*']),
            allowedStampIdsJson: JSON.stringify(['*']),
            status: 'ACTIVE',
            assignedById: actor?.id ?? sa.id,
          },
        ],
        skipDuplicates: true,
      });
    }
  }
}

export interface SignatoryCheckResult {
  allowed: boolean;
  reason?: string;
  signatory?: {
    id: string;
    staffId: string;
    designationTitle: string;
    departmentLabel: string | null;
    signatureStorageKey: string | null;
    signatureMimeType: string | null;
    canReview: boolean;
    canApprove: boolean;
    canStamp: boolean;
  };
}

/**
 * Strictly verifies whether an authenticated user holds an ACTIVE signatory record
 * with explicit rights for the target action, category, and stamp mark.
 * Ordinary document generation permissions NEVER bypass this matrix.
 */
export async function verifySignatoryAuthority(params: {
  schoolId: string;
  staffId: string;
  action: 'REVIEW' | 'APPROVE' | 'STAMP';
  categoryCode: string;
  stampId?: string | null;
}): Promise<SignatoryCheckResult> {
  const sig = await prisma.authoritySignatory.findUnique({
    where: {
      schoolId_staffId: {
        schoolId: params.schoolId,
        staffId: params.staffId,
      },
    },
    include: {
      staff: { select: { active: true, role: true } },
    },
  });

  if (!sig || !sig.staff.active) {
    return {
      allowed: false,
      reason: 'Forbidden: You are not registered as an authorised signatory.',
    };
  }
  if (sig.status !== 'ACTIVE') {
    return {
      allowed: false,
      reason: `Forbidden: Your signatory authority is currently ${sig.status.toLowerCase()}.`,
    };
  }

  if (params.action === 'REVIEW' && !sig.canReview) {
    return {
      allowed: false,
      reason: 'Forbidden: Document review privilege is not assigned to your signatory profile.',
    };
  }
  if (params.action === 'APPROVE' && !sig.canApprove) {
    return {
      allowed: false,
      reason: 'Forbidden: Formal document approval privilege is not assigned to your signatory profile.',
    };
  }
  if (params.action === 'STAMP' && !sig.canStamp) {
    return {
      allowed: false,
      reason: 'Forbidden: Authority stamping privilege is not assigned to your signatory profile.',
    };
  }

  const allowedCats = parseJsonStringArray(sig.allowedCategoryCodesJson);
  if (!allowedCats.includes('*') && !allowedCats.includes(params.categoryCode)) {
    return {
      allowed: false,
      reason: `Forbidden: Your signatory authority does not cover category "${params.categoryCode}".`,
    };
  }

  if (params.stampId) {
    const allowedStamps = parseJsonStringArray(sig.allowedStampIdsJson);
    if (!allowedStamps.includes('*') && !allowedStamps.includes(params.stampId)) {
      return {
        allowed: false,
        reason: 'Forbidden: You are not authorised to apply the selected authority stamp.',
      };
    }
  }

  return {
    allowed: true,
    signatory: {
      id: sig.id,
      staffId: sig.staffId,
      designationTitle: sig.designationTitle,
      departmentLabel: sig.departmentLabel,
      signatureStorageKey: sig.signatureStorageKey,
      signatureMimeType: sig.signatureMimeType,
      canReview: sig.canReview,
      canApprove: sig.canApprove,
      canStamp: sig.canStamp,
    },
  };
}

export async function recordAuthorityEvent(params: {
  schoolId: string;
  documentId?: string | null;
  versionId?: string | null;
  stampId?: string | null;
  signatoryId?: string | null;
  eventType: string;
  documentRef?: string | null;
  categoryCode?: string | null;
  previousStatus?: string | null;
  newStatus?: string | null;
  actorId?: string | null;
  actorName: string;
  actorRole: string;
  reason?: string | null;
  metadata?: Record<string, unknown>;
  ipAddress?: string | null;
}): Promise<void> {
  await prisma.authorityDocumentEvent.create({
    data: {
      schoolId: params.schoolId,
      documentId: params.documentId ?? null,
      versionId: params.versionId ?? null,
      stampId: params.stampId ?? null,
      signatoryId: params.signatoryId ?? null,
      eventType: params.eventType,
      documentRef: params.documentRef ?? null,
      categoryCode: params.categoryCode ?? null,
      previousStatus: params.previousStatus ?? null,
      newStatus: params.newStatus ?? null,
      actorId: params.actorId ?? null,
      actorName: params.actorName,
      actorRole: params.actorRole,
      reason: params.reason ?? null,
      metadataJson: params.metadata ? JSON.stringify(params.metadata).slice(0, 3500) : null,
      ipAddress: params.ipAddress ?? null,
    },
  });

  await recordAuditLog({
    schoolId: params.schoolId,
    actorId: params.actorId ?? null,
    actorName: params.actorName,
    actorRole: params.actorRole,
    action: `AUTHORITY_${params.eventType}`,
    targetType: params.documentId ? 'AuthorityDocument' : 'AuthorityStamp',
    targetId: params.documentId ?? params.stampId ?? null,
    summary: `[${params.documentRef || params.categoryCode || 'STAMP'}] ${params.eventType}${
      params.newStatus ? ` -> ${params.newStatus}` : ''
    }`,
    metadata: params.metadata,
    ipAddress: params.ipAddress,
  });
}

export async function allocateDocumentReference(
  schoolId: string,
  schoolCode: string
): Promise<string> {
  const year = new Date().getFullYear();
  const cleanCode =
    schoolCode
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '')
      .slice(0, 6) || 'VSW';
  const prefix = `${cleanCode}-DOC-${year}-`;

  const existing = await prisma.authorityDocument.findMany({
    where: { schoolId, documentRef: { startsWith: prefix } },
    select: { documentRef: true },
  });

  let maxSeq = 0;
  for (const row of existing) {
    const seq = Number.parseInt(row.documentRef.slice(prefix.length), 10);
    if (Number.isFinite(seq) && seq > maxSeq) maxSeq = seq;
  }

  return `${prefix}${String(maxSeq + 1).padStart(4, '0')}`;
}

export function computeDocumentContentHash(params: {
  schoolId: string;
  documentRef: string;
  categoryCode: string;
  issuingDepartment: string;
  versionNumber: number;
  title: string;
  recipientLabel?: string | null;
  officialSchoolNameSnapshot: string;
  payloadJson: string;
}): string {
  const canonical = JSON.stringify([
    params.schoolId,
    params.documentRef,
    params.categoryCode,
    params.issuingDepartment,
    params.versionNumber,
    params.title,
    params.recipientLabel ?? '',
    params.officialSchoolNameSnapshot,
    params.payloadJson,
  ]);
  return crypto.createHash('sha256').update(canonical).digest('hex');
}

/**
 * Resolves the currently active visual stamp asset for module templates
 * (ID cards, birthday cards, report cards, exam papers) without exposing private storage keys.
 */
export async function resolveStampVisualForCategory(
  schoolId: string,
  categoryCode: string,
  preferredStampId?: string | null
): Promise<RenderedStampSnapshot | null> {
  await ensureSchoolAuthoritySetup(schoolId);

  const schoolInfo = await getConfiguredOfficialSchoolName(schoolId);
  let targetStampId = preferredStampId?.trim() || null;

  const category = await prisma.documentAuthorityCategory.findUnique({
    where: { schoolId_code: { schoolId, code: categoryCode } },
    select: {
      requiresStamp: true,
      defaultStampId: true,
      defaultPlacement: true,
    },
  });

  if (category && !category.requiresStamp && !preferredStampId) {
    return null;
  }

  if (!targetStampId) {
    targetStampId = category?.defaultStampId ?? null;
  }

  let stamp = targetStampId
    ? await prisma.authorityStamp.findFirst({
        where: { id: targetStampId, schoolId, status: 'ACTIVE' },
      })
    : null;

  if (!stamp) {
    stamp = await prisma.authorityStamp.findFirst({
      where: { schoolId, status: 'ACTIVE', code: 'OFFICIAL_SCHOOL_SEAL' },
    });
  }
  if (!stamp) {
    stamp = await prisma.authorityStamp.findFirst({
      where: { schoolId, status: 'ACTIVE' },
      orderBy: { createdAt: 'asc' },
    });
  }
  if (!stamp) return null;

  const version = stamp.activeVersionId
    ? await prisma.authorityStampVersion.findUnique({
        where: { id: stamp.activeVersionId },
      })
    : await prisma.authorityStampVersion.findFirst({
        where: { stampId: stamp.id, status: 'ACTIVE' },
        orderBy: { versionNumber: 'desc' },
      });

  if (!version) return null;

  const placement =
    category?.defaultPlacement &&
    typeof category.defaultPlacement === 'string'
      ? (category.defaultPlacement as StampPlacementType)
      : undefined;

  return buildRenderedStampSnapshot({
    stamp,
    version,
    schoolLogoStorageKey: schoolInfo.logoStorageKey,
    schoolLogoMimeType: schoolInfo.logoMimeType,
    placementOverride: placement,
    idPrefix: `cat_${categoryCode.toLowerCase()}`,
  });
}

/**
 * Seals an approved document version with the immutable active stamp version,
 * verification QR token, cryptographic digest, and signatory snapshot.
 */
export async function applyStampToDocumentVersion(params: {
  schoolId: string;
  documentId: string;
  versionId: string;
  stampId?: string | null;
  placement?: StampPlacementType | null;
  signatory: {
    id: string;
    staffId: string;
    staffName: string;
    designationTitle: string;
  };
  actor: { id: string; name: string; role: string };
  markApprovedAlso?: boolean;
  ipAddress?: string | null;
}): Promise<{
  versionId: string;
  documentRef: string;
  verificationCode: string;
  qrSvg: string;
  renderedStamp: RenderedStampSnapshot;
}> {
  const [schoolInfo, doc, version] = await Promise.all([
    getConfiguredOfficialSchoolName(params.schoolId),
    prisma.authorityDocument.findFirst({
      where: { id: params.documentId, schoolId: params.schoolId },
    }),
    prisma.authorityDocumentVersion.findUnique({
      where: { id: params.versionId },
    }),
  ]);

  if (!doc || !version || version.documentId !== doc.id) {
    throw new Error('Document version not found.');
  }
  if (version.status === 'REVOKED' || version.status === 'SUPERSEDED') {
    throw new Error(`Cannot stamp a ${version.status.toLowerCase()} document version.`);
  }

  const category = await prisma.documentAuthorityCategory.findUnique({
    where: { schoolId_code: { schoolId: params.schoolId, code: doc.categoryCode } },
  });

  const resolvedStampId = params.stampId || version.stampId || category?.defaultStampId;
  const stamp = resolvedStampId
    ? await prisma.authorityStamp.findFirst({
        where: { id: resolvedStampId, schoolId: params.schoolId },
      })
    : await prisma.authorityStamp.findFirst({
        where: { schoolId: params.schoolId, status: 'ACTIVE' },
      });

  if (!stamp || stamp.status !== 'ACTIVE') {
    throw new Error('Selected authority stamp is missing or not active.');
  }

  const activeStampVersion = stamp.activeVersionId
    ? await prisma.authorityStampVersion.findUnique({ where: { id: stamp.activeVersionId } })
    : await prisma.authorityStampVersion.findFirst({
        where: { stampId: stamp.id, status: 'ACTIVE' },
        orderBy: { versionNumber: 'desc' },
      });

  if (!activeStampVersion) {
    throw new Error('Authority stamp does not have an active version.');
  }

  const finalPlacement =
    params.placement ||
    (version.stampPlacement as StampPlacementType) ||
    (category?.defaultPlacement as StampPlacementType) ||
    'BOTTOM_RIGHT';

  const renderedStamp = await buildRenderedStampSnapshot({
    stamp,
    version: activeStampVersion,
    schoolLogoStorageKey: schoolInfo.logoStorageKey,
    schoolLogoMimeType: schoolInfo.logoMimeType,
    placementOverride: finalPlacement,
    idPrefix: `doc_${version.id.slice(-8)}`,
  });

  const { rawToken, tokenHash, tokenCiphertext } = generateOpaqueQrToken('vsw1doc');
  const contentHash = computeDocumentContentHash({
    schoolId: params.schoolId,
    documentRef: doc.documentRef,
    categoryCode: doc.categoryCode,
    issuingDepartment: doc.issuingDepartment,
    versionNumber: version.versionNumber,
    title: doc.title,
    recipientLabel: doc.recipientLabel,
    officialSchoolNameSnapshot: version.officialSchoolNameSnapshot,
    payloadJson: version.payloadJson,
  });
  const verificationCode = deriveDocumentVerificationCode(
    doc.documentRef,
    contentHash,
    version.versionNumber
  );

  const qrSvg = await renderQrSvg(
    `ref=${encodeURIComponent(doc.documentRef)}&token=${encodeURIComponent(rawToken)}`,
    { width: 132 }
  );

  const now = new Date();
  const prevStatus = version.status;

  await prisma.$transaction([
    // Supersede any previously active stamped/approved versions on the same document
    prisma.authorityDocumentVersion.updateMany({
      where: {
        documentId: doc.id,
        id: { not: version.id },
        status: { in: ['STAMPED', 'APPROVED'] },
      },
      data: {
        status: 'SUPERSEDED',
      },
    }),
    prisma.authorityDocumentVersion.update({
      where: { id: version.id },
      data: {
        status: 'STAMPED',
        contentHash,
        tokenHash,
        tokenCiphertext,
        verificationCode,
        stampId: stamp.id,
        stampVersionId: activeStampVersion.id,
        stampPlacement: finalPlacement,
        stampSnapshotJson: JSON.stringify(renderedStamp),
        signatoryId: params.signatory.id,
        signatoryNameSnapshot: params.signatory.staffName,
        signatoryTitleSnapshot: params.signatory.designationTitle,
        ...(params.markApprovedAlso && !version.approvedById
          ? {
              approvedById: params.actor.id,
              approvedByName: params.actor.name,
              approvedAt: now,
            }
          : {}),
        stampedById: params.actor.id,
        stampedByName: params.actor.name,
        stampedAt: now,
      },
    }),
    prisma.authorityDocument.update({
      where: { id: doc.id },
      data: {
        status: 'STAMPED',
        currentVersionNumber: version.versionNumber,
      },
    }),
  ]);

  await recordAuthorityEvent({
    schoolId: params.schoolId,
    documentId: doc.id,
    versionId: version.id,
    stampId: stamp.id,
    signatoryId: params.signatory.id,
    eventType: 'STAMPED',
    documentRef: doc.documentRef,
    categoryCode: doc.categoryCode,
    previousStatus: prevStatus,
    newStatus: 'STAMPED',
    actorId: params.actor.id,
    actorName: params.actor.name,
    actorRole: params.actor.role,
    metadata: {
      versionNumber: version.versionNumber,
      stampCode: stamp.code,
      stampVersionNumber: activeStampVersion.versionNumber,
      officialSchoolNameSnapshot: version.officialSchoolNameSnapshot,
      verificationCode,
    },
    ipAddress: params.ipAddress,
  });

  return {
    versionId: version.id,
    documentRef: doc.documentRef,
    verificationCode,
    qrSvg,
    renderedStamp,
  };
}

/**
 * Verifies an official document cleanly by scanned QR token or Document Ref + Verification Code.
 * Returns ONLY sanitized non-confidential institutional authenticity metadata (never PII,
 * medical details, grades, or confidential exam questions).
 */
export async function verifyAuthorityDocumentLookup(input: {
  token?: string | null;
  documentRef?: string | null;
  verificationCode?: string | null;
  ipAddress?: string | null;
  actor?: {
    id?: string | null;
    name?: string;
    role?: string;
    schoolId?: string | null;
    isAuthorisedStaff?: boolean;
  } | null;
}) {
  const rawToken = normalizeScannedQrInput(input.token || '');
  const cleanRef = (input.documentRef || '').trim().toUpperCase();
  const cleanCode = (input.verificationCode || '').trim().toUpperCase();
  const isAuthorisedStaff = Boolean(input.actor?.id && input.actor?.isAuthorisedStaff);

  let version = null;
  if (rawToken.startsWith('vsw1doc.')) {
    const tokenHash = hashQrToken(rawToken);
    version = await prisma.authorityDocumentVersion.findUnique({
      where: { tokenHash },
      include: {
        document: true,
        stamp: { select: { code: true, name: true, markType: true } },
        stampVersion: { select: { versionNumber: true } },
      },
    });
  } else if (cleanRef && cleanCode) {
    const doc = await prisma.authorityDocument.findUnique({
      where: { documentRef: cleanRef },
      include: {
        versions: {
          orderBy: { versionNumber: 'desc' },
          include: {
            stamp: { select: { code: true, name: true, markType: true } },
            stampVersion: { select: { versionNumber: true } },
          },
        },
      },
    });
    if (doc) {
      const matched =
        doc.versions.find((v) => v.verificationCode?.toUpperCase() === cleanCode) ?? null;
      if (matched) {
        version = { ...matched, document: doc };
      }
    }
  } else if (cleanRef && isAuthorisedStaff && input.actor?.schoolId) {
    // Ref-only lookup without verification code is strictly limited to authorised staff in the same school
    const doc = await prisma.authorityDocument.findFirst({
      where: { documentRef: cleanRef, schoolId: input.actor.schoolId },
      include: {
        versions: {
          orderBy: { versionNumber: 'desc' },
          take: 1,
          include: {
            stamp: { select: { code: true, name: true, markType: true } },
            stampVersion: { select: { versionNumber: true } },
          },
        },
      },
    });
    if (doc && doc.versions[0]) {
      version = { ...doc.versions[0], document: doc };
    }
  }

  if (!version) {
    return {
      found: false as const,
      validityStatus: 'NOT_FOUND' as const,
      message:
        'No matching official school document was found for the provided reference or verification token.',
    };
  }

  const doc = version.document;
  const sameSchoolAuthorisedStaff = Boolean(
    isAuthorisedStaff && input.actor?.schoolId && input.actor.schoolId === doc.schoolId
  );

  const category = await prisma.documentAuthorityCategory.findUnique({
    where: { schoolId_code: { schoolId: doc.schoolId, code: doc.categoryCode } },
    select: { name: true, publicVerifiable: true, isConfidential: true },
  });

  if (!sameSchoolAuthorisedStaff && category && !category.publicVerifiable) {
    return {
      found: false as const,
      validityStatus: 'RESTRICTED' as const,
      message:
        'This document category requires authorized staff authentication to verify.',
    };
  }

  const expectedHash = computeDocumentContentHash({
    schoolId: doc.schoolId,
    documentRef: doc.documentRef,
    categoryCode: doc.categoryCode,
    issuingDepartment: doc.issuingDepartment,
    versionNumber: version.versionNumber,
    title: doc.title,
    recipientLabel: doc.recipientLabel,
    officialSchoolNameSnapshot: version.officialSchoolNameSnapshot,
    payloadJson: version.payloadJson,
  });

  const integrityValid = expectedHash === version.contentHash;
  const isLatestVersion = version.versionNumber === doc.currentVersionNumber;

  let validityStatus:
    | 'VALID'
    | 'REVOKED'
    | 'SUPERSEDED'
    | 'TAMPERED'
    | 'NOT_YET_STAMPED' = 'NOT_YET_STAMPED';

  if (!integrityValid) {
    validityStatus = 'TAMPERED';
  } else if (version.status === 'REVOKED' || doc.status === 'REVOKED') {
    validityStatus = 'REVOKED';
  } else if (version.status === 'SUPERSEDED' || !isLatestVersion) {
    validityStatus = 'SUPERSEDED';
  } else if (version.status === 'STAMPED') {
    validityStatus = 'VALID';
  }

  await prisma.authorityDocumentVersion
    .update({
      where: { id: version.id },
      data: {
        verificationCount: { increment: 1 },
        lastVerifiedAt: new Date(),
      },
    })
    .catch(() => undefined);

  await recordAuthorityEvent({
    schoolId: doc.schoolId,
    documentId: doc.id,
    versionId: version.id,
    stampId: version.stampId,
    signatoryId: version.signatoryId,
    eventType: 'VERIFIED',
    documentRef: doc.documentRef,
    categoryCode: doc.categoryCode,
    previousStatus: version.status,
    newStatus: version.status,
    actorId: input.actor?.id ?? null,
    actorName: input.actor?.name ?? 'Public Document Verification Lookup',
    actorRole: input.actor?.role ?? 'PUBLIC',
    metadata: { validityStatus, versionNumber: version.versionNumber },
    ipAddress: input.ipAddress,
  }).catch(() => undefined);

  const isConfidentialDoc = Boolean(doc.isConfidential || category?.isConfidential);

  return {
    found: true as const,
    validityStatus,
    integrityValid,
    documentRef: doc.documentRef,
    versionNumber: version.versionNumber,
    currentVersionNumber: doc.currentVersionNumber,
    documentType: category?.name || doc.categoryCode,
    categoryCode: doc.categoryCode,
    title: isConfidentialDoc ? `Confidential ${category?.name || 'Examination Record'}` : doc.title,
    officialSchoolName: version.officialSchoolNameSnapshot,
    issuingDepartment: doc.issuingDepartment,
    approvalDate: version.approvedAt ? version.approvedAt.toISOString() : null,
    stampedAt: version.stampedAt ? version.stampedAt.toISOString() : null,
    signatoryName: version.signatoryNameSnapshot,
    signatoryTitle: version.signatoryTitleSnapshot,
    stampReference: version.stamp
      ? `${version.stamp.name} (${version.stamp.code} v${version.stampVersion?.versionNumber ?? 1})`
      : null,
    status: version.status,
    revokedAt: version.revokedAt ? version.revokedAt.toISOString() : null,
    revocationReason: version.revocationReason,
    verificationCode: sameSchoolAuthorisedStaff ? version.verificationCode : null,
    verificationCount: version.verificationCount + 1,
    isConfidential: isConfidentialDoc,
  };
}

export interface ExamBankAuthorityMeta {
  documentRef: string;
  versionNumber: number;
  status: string;
  verificationCode: string | null;
  qrSvg: string | null;
  officialSchoolName: string;
  signatoryId: string | null;
  signatoryName: string | null;
  signatoryTitle: string | null;
  approvedAt: string | null;
  stampSnapshot: RenderedStampSnapshot | null;
}

/**
 * Fetches immutable Examination Office stamp metadata for approved exam question banks.
 * Strictly returns stamped metadata only (draft/unapproved banks always return null).
 */
export async function getExamBankAuthorityMap(
  schoolId: string,
  authorityDocumentIds: Array<string | null | undefined>
): Promise<Map<string, ExamBankAuthorityMeta>> {
  const cleanIds = Array.from(
    new Set(authorityDocumentIds.filter((id): id is string => Boolean(id)))
  );
  const out = new Map<string, ExamBankAuthorityMeta>();
  if (cleanIds.length === 0) return out;

  const { unsealQrToken } = await import('@/lib/qr-tokens');
  const docs = await prisma.authorityDocument.findMany({
    where: { schoolId, id: { in: cleanIds } },
    include: {
      versions: {
        where: { status: { in: ['STAMPED', 'APPROVED'] } },
        orderBy: { versionNumber: 'desc' },
        take: 1,
      },
    },
  });

  await Promise.all(
    docs.map(async (doc) => {
      const ver = doc.versions[0];
      if (!ver) return;
      let qrSvg: string | null = null;
      if (ver.tokenCiphertext && ver.status === 'STAMPED') {
        try {
          const rawToken = unsealQrToken(ver.tokenCiphertext);
          qrSvg = await renderQrSvg(
            `ref=${encodeURIComponent(doc.documentRef)}&token=${encodeURIComponent(rawToken)}`,
            { width: 112 }
          );
        } catch {
          qrSvg = null;
        }
      }
      let parsedStamp: RenderedStampSnapshot | null = null;
      if (ver.stampSnapshotJson) {
        try {
          parsedStamp = JSON.parse(ver.stampSnapshotJson) as RenderedStampSnapshot;
        } catch {
          parsedStamp = null;
        }
      }
      out.set(doc.id, {
        documentRef: doc.documentRef,
        versionNumber: ver.versionNumber,
        status: ver.status,
        verificationCode: ver.verificationCode,
        qrSvg,
        officialSchoolName: ver.officialSchoolNameSnapshot,
        signatoryId: ver.signatoryId,
        signatoryName: ver.signatoryNameSnapshot,
        signatoryTitle: ver.signatoryTitleSnapshot,
        approvedAt: ver.approvedAt ? ver.approvedAt.toISOString() : null,
        stampSnapshot: parsedStamp,
      });
    })
  );

  return out;
}

