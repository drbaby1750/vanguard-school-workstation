export const DEFAULT_OFFICIAL_SCHOOL_NAME = 'PEARLVILLE SECONDARY SCHOOL';

export type StampLayoutType =
  | 'CIRCULAR_DOUBLE_RING'
  | 'CIRCULAR_SINGLE_RING'
  | 'OVAL_SEAL'
  | 'RECTANGULAR_BOX'
  | 'RECTANGULAR_BAR';

export type StampFontFamily = 'SERIF' | 'SANS' | 'MONO';
export type StampCenterMode = 'SCHOOL_LOGO' | 'CUSTOM_EMBLEM' | 'TEXT_ONLY';
export type StampPlacementType =
  | 'TOP_RIGHT'
  | 'BOTTOM_RIGHT'
  | 'FOOTER'
  | 'SIGNATURE_AREA'
  | 'CARD_FRONT_CORNER'
  | 'CARD_BACK_RIGHT';

export interface StampDesignConfig {
  officialSchoolName: string;
  useOfficialSchoolNameForUpperArc: boolean;
  upperArcText: string;
  lowerArcText: string;
  centerMode: StampCenterMode;
  centerBadgeText: string;
  officeDesignation: string;
  establishedText: string;
  layoutType: StampLayoutType;
  stampColor: string;
  borderThickness: number;
  fontFamily: StampFontFamily;
  letterSpacing: number;
  widthPx: number;
  heightPx: number;
  opacity: number;
  transparentBackground: boolean;
  defaultPlacement: StampPlacementType;
}

export const STAMP_LAYOUT_LABELS: Record<StampLayoutType, string> = {
  CIRCULAR_DOUBLE_RING: 'Circular Double-Ring Official Seal',
  CIRCULAR_SINGLE_RING: 'Circular Single-Ring Stamp',
  OVAL_SEAL: 'Oval Institutional Office Seal',
  RECTANGULAR_BOX: 'Rectangular Formal Approval Box',
  RECTANGULAR_BAR: 'Horizontal Document Endorsement Bar',
};

export const STAMP_PLACEMENT_LABELS: Record<StampPlacementType, string> = {
  TOP_RIGHT: 'Top-Right Corner',
  BOTTOM_RIGHT: 'Bottom-Right Approval Zone',
  FOOTER: 'Document Footer Strip',
  SIGNATURE_AREA: 'Designated Signatory Block',
  CARD_FRONT_CORNER: 'ID Card Front Corner (Safe Zone)',
  CARD_BACK_RIGHT: 'ID Card Back Verification Zone',
};

export const DEFAULT_STAMP_DESIGN: StampDesignConfig = {
  officialSchoolName: DEFAULT_OFFICIAL_SCHOOL_NAME,
  useOfficialSchoolNameForUpperArc: true,
  upperArcText: DEFAULT_OFFICIAL_SCHOOL_NAME,
  lowerArcText: 'OFFICIAL SCHOOL SEAL',
  centerMode: 'SCHOOL_LOGO',
  centerBadgeText: 'OFFICIAL',
  officeDesignation: 'Office of the Principal',
  establishedText: '',
  layoutType: 'CIRCULAR_DOUBLE_RING',
  stampColor: '#0d3091',
  borderThickness: 3.5,
  fontFamily: 'SERIF',
  letterSpacing: 1.5,
  widthPx: 210,
  heightPx: 210,
  opacity: 0.92,
  transparentBackground: true,
  defaultPlacement: 'BOTTOM_RIGHT',
};

function escapeXml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function sanitizeHexColor(raw: unknown, fallback = '#0d3091'): string {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  return /^#[0-9a-fA-F]{6}$/.test(trimmed) ? trimmed : fallback;
}

function clampNum(val: unknown, min: number, max: number, fallback: number): number {
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, num));
}

export function parseStampDesignConfig(
  raw: string | Partial<StampDesignConfig> | null | undefined,
  schoolNameFallback?: string | null
): StampDesignConfig {
  const cleanSchoolFallback =
    schoolNameFallback?.trim() || DEFAULT_OFFICIAL_SCHOOL_NAME;

  let parsed: Partial<StampDesignConfig> = {};
  if (typeof raw === 'string' && raw.trim()) {
    try {
      const obj = JSON.parse(raw);
      if (obj && typeof obj === 'object' && !Array.isArray(obj)) {
        parsed = obj as Partial<StampDesignConfig>;
      }
    } catch {
      parsed = {};
    }
  } else if (raw && typeof raw === 'object') {
    parsed = raw;
  }

  const officialSchoolName =
    typeof parsed.officialSchoolName === 'string' && parsed.officialSchoolName.trim()
      ? parsed.officialSchoolName.trim().slice(0, 80)
      : cleanSchoolFallback.slice(0, 80);

  const useOfficialSchoolNameForUpperArc =
    parsed.useOfficialSchoolNameForUpperArc !== false;

  const upperArcText = useOfficialSchoolNameForUpperArc
    ? officialSchoolName
    : typeof parsed.upperArcText === 'string' && parsed.upperArcText.trim()
      ? parsed.upperArcText.trim().slice(0, 80)
      : officialSchoolName;

  const layoutType: StampLayoutType =
    parsed.layoutType && parsed.layoutType in STAMP_LAYOUT_LABELS
      ? parsed.layoutType
      : DEFAULT_STAMP_DESIGN.layoutType;

  const defaultPlacement: StampPlacementType =
    parsed.defaultPlacement && parsed.defaultPlacement in STAMP_PLACEMENT_LABELS
      ? parsed.defaultPlacement
      : DEFAULT_STAMP_DESIGN.defaultPlacement;

  const fontFamily: StampFontFamily =
    parsed.fontFamily === 'SANS' || parsed.fontFamily === 'MONO' || parsed.fontFamily === 'SERIF'
      ? parsed.fontFamily
      : 'SERIF';

  const centerMode: StampCenterMode =
    parsed.centerMode === 'SCHOOL_LOGO' ||
    parsed.centerMode === 'CUSTOM_EMBLEM' ||
    parsed.centerMode === 'TEXT_ONLY'
      ? parsed.centerMode
      : 'SCHOOL_LOGO';

  const isWideLayout =
    layoutType === 'RECTANGULAR_BOX' ||
    layoutType === 'RECTANGULAR_BAR' ||
    layoutType === 'OVAL_SEAL';

  return {
    officialSchoolName,
    useOfficialSchoolNameForUpperArc,
    upperArcText,
    lowerArcText:
      typeof parsed.lowerArcText === 'string'
        ? parsed.lowerArcText.trim().slice(0, 60)
        : DEFAULT_STAMP_DESIGN.lowerArcText,
    centerMode,
    centerBadgeText:
      typeof parsed.centerBadgeText === 'string'
        ? parsed.centerBadgeText.trim().slice(0, 36)
        : DEFAULT_STAMP_DESIGN.centerBadgeText,
    officeDesignation:
      typeof parsed.officeDesignation === 'string'
        ? parsed.officeDesignation.trim().slice(0, 60)
        : DEFAULT_STAMP_DESIGN.officeDesignation,
    establishedText:
      typeof parsed.establishedText === 'string'
        ? parsed.establishedText.trim().slice(0, 24)
        : '',
    layoutType,
    stampColor: sanitizeHexColor(parsed.stampColor, DEFAULT_STAMP_DESIGN.stampColor),
    borderThickness: clampNum(parsed.borderThickness, 1.5, 7, DEFAULT_STAMP_DESIGN.borderThickness),
    fontFamily,
    letterSpacing: clampNum(parsed.letterSpacing, 0, 5, DEFAULT_STAMP_DESIGN.letterSpacing),
    widthPx: clampNum(parsed.widthPx, 100, 480, isWideLayout ? 250 : 200),
    heightPx: clampNum(
      parsed.heightPx,
      70,
      480,
      layoutType === 'RECTANGULAR_BAR'
        ? 86
        : layoutType === 'RECTANGULAR_BOX'
          ? 128
          : layoutType === 'OVAL_SEAL'
            ? 150
            : 200
    ),
    opacity: clampNum(parsed.opacity, 0.25, 1, DEFAULT_STAMP_DESIGN.opacity),
    transparentBackground: parsed.transparentBackground !== false,
    defaultPlacement,
  };
}

function getFontStack(fontFamily: StampFontFamily): string {
  switch (fontFamily) {
    case 'SANS':
      return 'system-ui, -apple-system, "Segoe UI", Arial, sans-serif';
    case 'MONO':
      return '"Courier New", Consolas, monospace';
    case 'SERIF':
    default:
      return 'Georgia, "Times New Roman", Cambria, serif';
  }
}

/**
 * Scales curved font size smoothly so even long school names remain legible
 * along circular/elliptical arcs without truncation or clipping.
 */
function fitTextSizeForWidth(
  text: string,
  availableWidth: number,
  maxFontSize: number,
  minFontSize: number,
  letterSpacing: number
): number {
  const clean = text.trim();
  if (!clean) return maxFontSize;
  const effectiveLen = clean.length;
  for (let fs = maxFontSize; fs >= minFontSize; fs -= 0.5) {
    const estimated = effectiveLen * (fs * 0.62 + letterSpacing);
    if (estimated <= availableWidth * 0.9) {
      return fs;
    }
  }
  return minFontSize;
}

function wrapRectangularLines(text: string, maxCharsPerLine: number): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length <= maxCharsPerLine) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines.slice(0, 2);
}

function deriveSchoolInitials(name: string): string {
  const words = name
    .trim()
    .split(/\s+/)
    .filter((w) => w.length > 0 && !/^(OF|THE|AND|FOR)$/i.test(w));
  const chars = words
    .slice(0, 3)
    .map((w) => w[0]?.toUpperCase() || '')
    .join('');
  return chars || 'PVS';
}

function buildSafeCenterGraphic(params: {
  design: StampDesignConfig;
  emblemDataUrl?: string | null;
  cx: number;
  cy: number;
  boxSize: number;
  clipId: string;
}): string {
  const { design, emblemDataUrl, cx, cy, boxSize, clipId } = params;
  const color = design.stampColor;
  const font = getFontStack(design.fontFamily);
  const badge = design.centerBadgeText.toUpperCase();
  const office = design.officeDesignation;
  const est = design.establishedText.toUpperCase();

  // Only render genuine admin-supplied logo/emblem asset (never arbitrary decorative icons)
  const canRenderImage =
    design.centerMode !== 'TEXT_ONLY' &&
    typeof emblemDataUrl === 'string' &&
    emblemDataUrl.startsWith('data:image/');

  if (canRenderImage) {
    const imgSize = Math.round(boxSize * 0.58);
    const imgY = badge || office ? cy - imgSize / 2 - 12 : cy - imgSize / 2;
    const textY = imgY + imgSize + 18;
    return `
      <defs>
        <clipPath id="${clipId}-img">
          <circle cx="${cx}" cy="${imgY + imgSize / 2}" r="${imgSize / 2}" />
        </clipPath>
      </defs>
      <image href="${emblemDataUrl}" x="${cx - imgSize / 2}" y="${imgY}" width="${imgSize}" height="${imgSize}" preserveAspectRatio="xMidYMid meet" clip-path="url(#${clipId}-img)" />
      ${
        badge
          ? `<text x="${cx}" y="${textY}" text-anchor="middle" font-family="${font}" font-size="${fitTextSizeForWidth(badge, boxSize * 1.15, 16, 10, 1)}" font-weight="700" letter-spacing="1.8" fill="${color}">${escapeXml(badge)}</text>`
          : ''
      }
      ${
        est || office
          ? `<text x="${cx}" y="${textY + (badge ? 16 : 0)}" text-anchor="middle" font-family="${font}" font-size="11" font-weight="600" letter-spacing="0.8" fill="${color}">${escapeXml(est || office)}</text>`
          : ''
      }
    `;
  }

  // Clean typographic institutional center (monogram + keyword + designation + EST.)
  const initials = deriveSchoolInitials(design.officialSchoolName);
  const badgeFs = fitTextSizeForWidth(badge || initials, boxSize * 1.1, 22, 12, 1.5);
  const officeLines = wrapRectangularLines(office, 22);
  const hasTopLine = Boolean(est || officeLines.length > 0);
  const badgeY = hasTopLine ? cy - 2 : cy + 6;

  return `
    ${
      !badge
        ? `<text x="${cx}" y="${cy + 10}" text-anchor="middle" font-family="${font}" font-size="34" font-weight="700" letter-spacing="3" fill="${color}">${escapeXml(initials)}</text>`
        : `
          <line x1="${cx - boxSize * 0.42}" y1="${badgeY - 22}" x2="${cx + boxSize * 0.42}" y2="${badgeY - 22}" stroke="${color}" stroke-width="1.2" opacity="0.7" />
          <text x="${cx}" y="${badgeY}" text-anchor="middle" font-family="${font}" font-size="${badgeFs}" font-weight="800" letter-spacing="2" fill="${color}">${escapeXml(badge)}</text>
          <line x1="${cx - boxSize * 0.42}" y1="${badgeY + 10}" x2="${cx + boxSize * 0.42}" y2="${badgeY + 10}" stroke="${color}" stroke-width="1.2" opacity="0.7" />
        `
    }
    ${officeLines
      .map(
        (line, idx) =>
          `<text x="${cx}" y="${badgeY + 26 + idx * 14}" text-anchor="middle" font-family="${font}" font-size="${fitTextSizeForWidth(line, boxSize * 1.1, 12.5, 9, 0.5)}" font-weight="600" fill="${color}">${escapeXml(line)}</text>`
      )
      .join('')}
    ${
      est
        ? `<text x="${cx}" y="${badgeY + 28 + officeLines.length * 14}" text-anchor="middle" font-family="${font}" font-size="11" font-weight="700" letter-spacing="1.4" fill="${color}">${escapeXml(est)}</text>`
        : ''
    }
  `;
}

/**
 * Renders a crisp, proportional, transparent-background institutional SVG stamp
 * dynamically incorporating the configured Official School Name.
 */
export function buildAuthorityStampSvg(
  rawDesign: Partial<StampDesignConfig> | StampDesignConfig,
  options?: {
    emblemDataUrl?: string | null;
    idPrefix?: string;
    includeOpacity?: boolean;
  }
): string {
  const design = parseStampDesignConfig(rawDesign, rawDesign.officialSchoolName);
  const prefix = (options?.idPrefix || 'pvstamp').replace(/[^a-zA-Z0-9_-]/g, '');
  const color = design.stampColor;
  const stroke = design.borderThickness;
  const font = getFontStack(design.fontFamily);
  const tracking = design.letterSpacing;
  const opacityAttr = options?.includeOpacity === false ? 1 : design.opacity;

  const upperText = (design.upperArcText || design.officialSchoolName).toUpperCase();
  const lowerText = (design.lowerArcText || '').toUpperCase();

  if (
    design.layoutType === 'CIRCULAR_DOUBLE_RING' ||
    design.layoutType === 'CIRCULAR_SINGLE_RING'
  ) {
    const isDouble = design.layoutType === 'CIRCULAR_DOUBLE_RING';
    // ViewBox 400x400, center (200,200)
    // Upper arc radius 143 sweeps 186..354 deg (168 deg clockwise strictly above y=200 side dots)
    // Lower arc radius 160 sweeps 168..12 deg (156 deg counter-clockwise strictly below y=200 side dots, upright)
    const rUpper = 143;
    const uStartX = (200 + rUpper * Math.cos((186 * Math.PI) / 180)).toFixed(2);
    const uStartY = (200 + rUpper * Math.sin((186 * Math.PI) / 180)).toFixed(2);
    const uEndX = (200 + rUpper * Math.cos((354 * Math.PI) / 180)).toFixed(2);
    const uEndY = (200 + rUpper * Math.sin((354 * Math.PI) / 180)).toFixed(2);
    const upperArcLen = rUpper * ((168 * Math.PI) / 180);

    const rLower = 160;
    const lStartX = (200 + rLower * Math.cos((168 * Math.PI) / 180)).toFixed(2);
    const lStartY = (200 + rLower * Math.sin((168 * Math.PI) / 180)).toFixed(2);
    const lEndX = (200 + rLower * Math.cos((12 * Math.PI) / 180)).toFixed(2);
    const lEndY = (200 + rLower * Math.sin((12 * Math.PI) / 180)).toFixed(2);
    const lowerArcLen = rLower * ((156 * Math.PI) / 180);

    const upperFs = fitTextSizeForWidth(upperText, upperArcLen, 20.5, 10, tracking);
    const lowerFs = fitTextSizeForWidth(lowerText, lowerArcLen, 16, 9.5, tracking);

    const centerSvg = buildSafeCenterGraphic({
      design,
      emblemDataUrl: options?.emblemDataUrl,
      cx: 200,
      cy: 200,
      boxSize: 184,
      clipId: prefix,
    });

    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400" width="${design.widthPx}" height="${design.heightPx}" role="img" aria-label="${escapeXml(`${design.officialSchoolName} ${lowerText}`.trim())}">
  <defs>
    <path id="${prefix}-top" d="M ${uStartX} ${uStartY} A ${rUpper} ${rUpper} 0 0 1 ${uEndX} ${uEndY}" />
    <path id="${prefix}-bot" d="M ${lStartX} ${lStartY} A ${rLower} ${rLower} 0 0 0 ${lEndX} ${lEndY}" />
  </defs>
  <g opacity="${opacityAttr}">
    <circle cx="200" cy="200" r="188" fill="none" stroke="${color}" stroke-width="${stroke}" />
    ${isDouble ? `<circle cx="200" cy="200" r="178" fill="none" stroke="${color}" stroke-width="${Math.max(1, stroke * 0.45)}" />` : ''}
    <circle cx="200" cy="200" r="118" fill="none" stroke="${color}" stroke-width="${Math.max(1.2, stroke * 0.55)}" />
    <circle cx="52" cy="200" r="3" fill="${color}" />
    <circle cx="348" cy="200" r="3" fill="${color}" />
    <text font-family="${font}" font-size="${upperFs}" font-weight="700" letter-spacing="${tracking}" fill="${color}">
      <textPath href="#${prefix}-top" startOffset="50%" text-anchor="middle">${escapeXml(upperText)}</textPath>
    </text>
    ${
      lowerText
        ? `<text font-family="${font}" font-size="${lowerFs}" font-weight="700" letter-spacing="${tracking}" fill="${color}">
      <textPath href="#${prefix}-bot" startOffset="50%" text-anchor="middle">${escapeXml(lowerText)}</textPath>
    </text>`
        : ''
    }
    ${centerSvg}
  </g>
</svg>`;
  }

  if (design.layoutType === 'OVAL_SEAL') {
    const upperFs = fitTextSizeForWidth(upperText, 410, 19, 10, tracking);
    const lowerFs = fitTextSizeForWidth(lowerText, 320, 15, 9.5, tracking);
    const centerSvg = buildSafeCenterGraphic({
      design,
      emblemDataUrl: options?.emblemDataUrl,
      cx: 230,
      cy: 150,
      boxSize: 150,
      clipId: prefix,
    });

    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 460 300" width="${design.widthPx}" height="${design.heightPx}" role="img" aria-label="${escapeXml(`${design.officialSchoolName} ${lowerText}`.trim())}">
  <defs>
    <path id="${prefix}-top" d="M 62 138 A 170 96 0 0 1 398 138" />
    <path id="${prefix}-bot" d="M 68 172 A 170 108 0 0 0 392 172" />
  </defs>
  <g opacity="${opacityAttr}">
    <ellipse cx="230" cy="150" rx="216" ry="136" fill="none" stroke="${color}" stroke-width="${stroke}" />
    <ellipse cx="230" cy="150" rx="207" ry="127" fill="none" stroke="${color}" stroke-width="${Math.max(1, stroke * 0.42)}" />
    <ellipse cx="230" cy="150" rx="142" ry="74" fill="none" stroke="${color}" stroke-width="${Math.max(1.2, stroke * 0.55)}" />
    <circle cx="52" cy="150" r="3" fill="${color}" />
    <circle cx="408" cy="150" r="3" fill="${color}" />
    <text font-family="${font}" font-size="${upperFs}" font-weight="700" letter-spacing="${tracking}" fill="${color}">
      <textPath href="#${prefix}-top" startOffset="50%" text-anchor="middle">${escapeXml(upperText)}</textPath>
    </text>
    ${
      lowerText
        ? `<text font-family="${font}" font-size="${lowerFs}" font-weight="700" letter-spacing="${tracking}" fill="${color}">
      <textPath href="#${prefix}-bot" startOffset="50%" text-anchor="middle">${escapeXml(lowerText)}</textPath>
    </text>`
        : ''
    }
    ${centerSvg}
  </g>
</svg>`;
  }

  if (design.layoutType === 'RECTANGULAR_BAR') {
    const nameLines = wrapRectangularLines(upperText, 38);
    const hasImage =
      design.centerMode !== 'TEXT_ONLY' &&
      typeof options?.emblemDataUrl === 'string' &&
      options.emblemDataUrl.startsWith('data:image/');
    const textCenterX = hasImage ? 275 : 230;
    const textAvailW = hasImage ? 330 : 410;
    const nameFs = fitTextSizeForWidth(nameLines[0] || upperText, textAvailW, 18, 10, tracking);
    const subLine = [design.centerBadgeText || lowerText, design.officeDesignation, design.establishedText]
      .filter(Boolean)
      .join(' • ')
      .toUpperCase();
    const subFs = fitTextSizeForWidth(subLine, textAvailW, 12.5, 9, Math.max(0.5, tracking * 0.7));

    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 460 128" width="${design.widthPx}" height="${design.heightPx}" role="img" aria-label="${escapeXml(design.officialSchoolName)}">
  <g opacity="${opacityAttr}">
    <rect x="6" y="6" width="448" height="116" rx="10" fill="none" stroke="${color}" stroke-width="${stroke}" />
    <rect x="13" y="13" width="434" height="102" rx="6" fill="none" stroke="${color}" stroke-width="${Math.max(1, stroke * 0.45)}" />
    ${
      hasImage
        ? `<image href="${options!.emblemDataUrl}" x="24" y="24" width="76" height="76" preserveAspectRatio="xMidYMid meet" />`
        : ''
    }
    ${nameLines
      .map(
        (line, i) =>
          `<text x="${textCenterX}" y="${nameLines.length > 1 ? 42 + i * 20 : 48}" text-anchor="middle" font-family="${font}" font-size="${nameFs}" font-weight="800" letter-spacing="${tracking}" fill="${color}">${escapeXml(line)}</text>`
      )
      .join('')}
    <line x1="${hasImage ? 116 : 36}" y1="${nameLines.length > 1 ? 74 : 64}" x2="424" y2="${nameLines.length > 1 ? 74 : 64}" stroke="${color}" stroke-width="1.2" opacity="0.65" />
    ${
      subLine
        ? `<text x="${textCenterX}" y="${nameLines.length > 1 ? 98 : 92}" text-anchor="middle" font-family="${font}" font-size="${subFs}" font-weight="700" letter-spacing="1.2" fill="${color}">${escapeXml(subLine)}</text>`
        : ''
    }
  </g>
</svg>`;
  }

  // RECTANGULAR_BOX
  const nameLines = wrapRectangularLines(upperText, 30);
  const hasImage =
    design.centerMode !== 'TEXT_ONLY' &&
    typeof options?.emblemDataUrl === 'string' &&
    options.emblemDataUrl.startsWith('data:image/');
  const textX = hasImage ? 268 : 220;
  const availW = hasImage ? 290 : 390;
  const nameFs = fitTextSizeForWidth(nameLines[0] || upperText, availW, 18, 10, tracking);
  const keyword = (design.centerBadgeText || 'APPROVED').toUpperCase();
  const keyFs = fitTextSizeForWidth(keyword, availW, 28, 14, Math.max(1.5, tracking));
  const footerLine = [design.officeDesignation, lowerText !== keyword ? lowerText : '', design.establishedText]
    .filter(Boolean)
    .join(' • ')
    .toUpperCase();
  const footFs = fitTextSizeForWidth(footerLine, availW, 12.5, 9, 0.8);

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 440 200" width="${design.widthPx}" height="${design.heightPx}" role="img" aria-label="${escapeXml(`${design.officialSchoolName} ${keyword}`)}">
  <g opacity="${opacityAttr}">
    <rect x="8" y="8" width="424" height="184" rx="12" fill="none" stroke="${color}" stroke-width="${stroke}" />
    <rect x="16" y="16" width="408" height="168" rx="8" fill="none" stroke="${color}" stroke-width="${Math.max(1, stroke * 0.45)}" />
    ${
      hasImage
        ? `<image href="${options!.emblemDataUrl}" x="28" y="46" width="96" height="96" preserveAspectRatio="xMidYMid meet" />`
        : ''
    }
    ${nameLines
      .map(
        (line, i) =>
          `<text x="${textX}" y="${nameLines.length > 1 ? 46 + i * 18 : 52}" text-anchor="middle" font-family="${font}" font-size="${nameFs}" font-weight="700" letter-spacing="${tracking}" fill="${color}">${escapeXml(line)}</text>`
      )
      .join('')}
    <line x1="${hasImage ? 140 : 40}" y1="${nameLines.length > 1 ? 74 : 68}" x2="404" y2="${nameLines.length > 1 ? 74 : 68}" stroke="${color}" stroke-width="1.3" opacity="0.7" />
    <text x="${textX}" y="${nameLines.length > 1 ? 114 : 110}" text-anchor="middle" font-family="${font}" font-size="${keyFs}" font-weight="900" letter-spacing="${Math.max(2, tracking + 1)}" fill="${color}">${escapeXml(keyword)}</text>
    <line x1="${hasImage ? 140 : 40}" y1="130" x2="404" y2="130" stroke="${color}" stroke-width="1.3" opacity="0.7" />
    ${
      footerLine
        ? `<text x="${textX}" y="156" text-anchor="middle" font-family="${font}" font-size="${footFs}" font-weight="700" letter-spacing="0.9" fill="${color}">${escapeXml(footerLine)}</text>`
        : ''
    }
    <text x="${textX}" y="174" text-anchor="middle" font-family="${font}" font-size="10.5" font-weight="600" letter-spacing="0.6" opacity="0.75" fill="${color}">DATE / AUTH REF</text>
  </g>
</svg>`;
}
