import type { IdCardRecordView } from '@/components/id-cards/IdCardVisual';
import type { IdCardTemplateView } from '@/lib/id-cards';
import type { StampSnapshotView } from '@/components/authority-stamps/AuthorityStampMark';
import {
  formatDisplayDate,
  getRoleDisplayLabel,
  getStatusLabel,
  pluralise,
} from '@/lib/ui-badges';

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

async function fetchAsDataUrl(url: string | null | undefined): Promise<string | null> {
  if (!url) return null;
  try {
    const res = await fetch(url, { credentials: 'include' });
    if (!res.ok) return null;
    const blob = await res.blob();
    return await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
      reader.onerror = () => reject(new Error('read failed'));
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

/**
 * Builds and downloads a self-contained CR80 printable HTML bundle containing
 * front & back faces, embedded portrait data URLs, school logo, and vector QR SVGs.
 */
export async function downloadPrintableIdCardsHtml(params: {
  cards: IdCardRecordView[];
  schoolName: string;
  schoolCode: string;
  schoolAddress?: string;
  schoolLogoUrl?: string | null;
  templates: IdCardTemplateView[];
  fallbackSeals?: {
    defaultStudentSeal?: StampSnapshotView | null;
    defaultStaffSeal?: StampSnapshotView | null;
    templateSeals?: Record<string, StampSnapshotView | null>;
  };
  filename?: string;
}): Promise<void> {
  const logoDataUrl = await fetchAsDataUrl(params.schoolLogoUrl);

  const renderedBlocks = await Promise.all(
    params.cards.map(async (card) => {
      const isStudent = card.holderType === 'STUDENT';
      const tpl =
        (card.templateId ? params.templates.find((t) => t.id === card.templateId) : undefined) ??
        params.templates.find((t) => t.holderType === card.holderType && t.isDefault) ??
        params.templates[0];

      const headerBg = tpl?.primaryColor ?? (isStudent ? '#0d3091' : '#064e3b');
      const accent = tpl?.accentColor ?? '#d97706';
      const cardBg = tpl?.backgroundColor ?? '#ffffff';
      const textCol = tpl?.textColor ?? '#0f172a';
      const fontCss =
        tpl?.fontFamily === 'SERIF'
          ? 'Georgia, Cambria, "Times New Roman", serif'
          : tpl?.fontFamily === 'MONO'
            ? '"Courier New", Consolas, monospace'
            : 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

      const holderName =
        isStudent && card.student
          ? `${card.student.firstName} ${card.student.lastName}`
          : card.staff?.name ?? 'Unknown Holder';
      const initials =
        holderName
          .split(' ')
          .filter(Boolean)
          .slice(0, 2)
          .map((p) => p[0]?.toUpperCase())
          .join('') || 'VS';

      const identifier =
        isStudent && card.student
          ? card.student.regNumber
          : card.staff?.staffCode || card.cardNumber;
      const meta1 =
        isStudent && card.student
          ? `${card.student.classArm.label}${
              tpl?.fieldsConfig.showCategory !== false
                ? card.student.isBoarder
                  ? ` • ${card.student.hostelAssignment?.house.name ?? 'Boarder'}`
                  : ' • Day'
                : ''
            }`
          : `${card.staff?.jobTitle || (card.staff?.role ? getRoleDisplayLabel(card.staff.role) : 'Staff')}`;
      const meta2 =
        isStudent && card.student
          ? card.session?.label
            ? `Session: ${card.session.label}`
            : ''
          : card.staff?.department?.name || (card.staff?.staffType ? getStatusLabel(card.staff.staffType) : '');

      const photoDataUrl = await fetchAsDataUrl(card.photoUrl);
      const qrDataUrl = card.qrSvg
        ? `data:image/svg+xml;utf8,${encodeURIComponent(card.qrSvg)}`
        : null;

      const templateFallbackSeal = tpl?.id
        ? params.fallbackSeals?.templateSeals?.[tpl.id]
        : null;
      const roleFallbackSeal = isStudent
        ? params.fallbackSeals?.defaultStudentSeal
        : params.fallbackSeals?.defaultStaffSeal;
      const effectiveSeal =
        card.authoritySeal ??
        (tpl?.showAuthoritySeal !== false ? templateFallbackSeal ?? roleFallbackSeal ?? null : null);
      const sealSrc =
        effectiveSeal?.imageDataUrl ||
        (effectiveSeal?.renderedSvg
          ? `data:image/svg+xml;utf8,${encodeURIComponent(effectiveSeal.renderedSvg)}`
          : null);
      const sealPlacement =
        effectiveSeal?.placement || tpl?.sealPlacement || 'BACK_RIGHT';
      const showFrontSeal =
        Boolean(sealSrc) &&
        (sealPlacement === 'FRONT_TOP_RIGHT' || sealPlacement === 'FRONT_BOTTOM_RIGHT');
      const frontSealHtml = showFrontSeal && sealSrc
        ? `<img src="${sealSrc}" alt="Official Seal" style="height:44px;width:44px;object-fit:contain;flex-shrink:0;opacity:${effectiveSeal?.opacity ?? 0.9};align-self:${sealPlacement === 'FRONT_TOP_RIGHT' ? 'flex-start' : 'flex-end'};" />`
        : '';
      const backSealHtml = !showFrontSeal && sealSrc
        ? `<img src="${sealSrc}" alt="Official Seal" style="height:54px;width:54px;object-fit:contain;flex-shrink:0;opacity:${effectiveSeal?.opacity ?? 0.9};align-self:${sealPlacement === 'BACK_BOTTOM' ? 'flex-end' : 'center'};" />`
        : '';

      const isDefaultTplTitle =
        !tpl?.schoolName || tpl.schoolName === params.schoolName;
      const displaySchoolName = isDefaultTplTitle
        ? effectiveSeal?.officialSchoolNameSnapshot || params.schoolName
        : card.authoritySeal?.officialSchoolNameSnapshot || tpl.schoolName;
      const subtitle =
        tpl?.subtitle || (isStudent ? 'Official Student ID' : 'Official Staff ID');

      const logoHtml = logoDataUrl
        ? `<img src="${logoDataUrl}" alt="School Logo" style="height:28px;width:28px;border-radius:6px;object-fit:contain;background:#fff;padding:2px;" />`
        : `<div style="height:28px;width:28px;border-radius:6px;background:${escapeHtml(accent)};color:#fff;font-weight:700;font-size:10px;display:flex;align-items:center;justify-content:center;">${escapeHtml(params.schoolCode || 'VSW')}</div>`;

      const photoHtml = photoDataUrl
        ? `<img src="${photoDataUrl}" alt="${escapeHtml(holderName)}" style="width:100%;height:100%;object-fit:cover;" />`
        : `<span style="font-size:18px;font-weight:700;color:${escapeHtml(headerBg)};">${escapeHtml(initials)}</span>`;

      const qrHtml = qrDataUrl
        ? `<img src="${qrDataUrl}" alt="QR Code" style="height:86px;width:86px;" />`
        : `<span style="font-size:10px;color:#64748b;">NO ACTIVE QR</span>`;

      return `
        <div class="card-pair">
          <div class="card" style="background:${escapeHtml(cardBg)};color:${escapeHtml(textCol)};font-family:${fontCss};">
            <div class="card-header" style="background:${escapeHtml(headerBg)};">
              <div style="display:flex;align-items:center;gap:8px;min-width:0;">
                ${tpl?.fieldsConfig.showLogo !== false ? logoHtml : ''}
                <div style="min-width:0;">
                  <div style="font-size:10px;font-weight:700;line-height:1.15;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(displaySchoolName)}</div>
                  <div style="font-size:8px;opacity:0.85;text-transform:uppercase;letter-spacing:0.06em;">${escapeHtml(subtitle)}</div>
                </div>
              </div>
              <span class="badge">${escapeHtml(card.status)}</span>
            </div>
            <div class="card-body ${tpl?.photoPlacement === 'RIGHT' ? 'row-rev' : ''}">
              <div class="photo-box">${photoHtml}</div>
              <div style="flex:1;min-width:0;">
                <div style="font-size:12px;font-weight:700;line-height:1.2;margin-bottom:2px;">${escapeHtml(holderName)}</div>
                <div style="font-size:10px;font-weight:700;color:${escapeHtml(headerBg)};margin-bottom:2px;">${escapeHtml(identifier)}</div>
                <div style="font-size:9px;opacity:0.85;">${escapeHtml(meta1)}</div>
                ${meta2 ? `<div style="font-size:8.5px;opacity:0.75;">${escapeHtml(meta2)}</div>` : ''}
                <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-top:8px;font-size:8px;">
                  <div><div style="opacity:0.65;text-transform:uppercase;">Issued</div><strong>${escapeHtml(formatDisplayDate(card.issuedAt))}</strong></div>
                  <div><div style="opacity:0.65;text-transform:uppercase;">Expires</div><strong>${escapeHtml(formatDisplayDate(card.expiresAt))}</strong></div>
                </div>
              </div>
              ${frontSealHtml}
            </div>
            <div class="card-footer">
              <span>${escapeHtml(card.cardNumber)}</span>
              <span>${escapeHtml(params.schoolCode || 'VSW')}</span>
            </div>
          </div>

          <div class="card" style="background:#f8fafc;color:#0f172a;font-family:${fontCss};">
            <div class="card-header" style="background:#0f172a;padding:7px 12px;">
              <span style="font-size:9px;font-weight:700;letter-spacing:0.06em;">${escapeHtml(tpl?.backHeader || 'OFFICIAL VERIFICATION')}</span>
              <span style="font-size:9px;font-family:monospace;opacity:0.8;">${escapeHtml(card.cardNumber)}</span>
            </div>
            <div style="padding:10px 12px;display:flex;align-items:center;gap:12px;flex:1;">
              <div style="background:#fff;padding:5px;border:1px solid #cbd5e1;border-radius:8px;flex-shrink:0;">
                ${qrHtml}
              </div>
              <div style="font-size:8.5px;line-height:1.4;color:#334155;flex:1;min-width:0;">
                <div style="font-weight:700;color:#0f172a;margin-bottom:3px;">Authorised Verification</div>
                <div>${escapeHtml(tpl?.backFooterNote || `Property of ${displaySchoolName}.`)}</div>
                ${params.schoolAddress ? `<div style="margin-top:4px;opacity:0.75;">${escapeHtml(params.schoolAddress)}</div>` : ''}
              </div>
              ${backSealHtml}
            </div>
            <div class="card-footer">
              <span>${escapeHtml(displaySchoolName)}</span>
              <span>Encrypted QR Reference</span>
            </div>
          </div>
        </div>
      `;
    })
  );

  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>ID Cards Print Sheet — ${escapeHtml(params.schoolName)}</title>
<style>
  @page { size: A4; margin: 10mm; }
  * { box-sizing: border-box; }
  body { margin: 0; padding: 16px; background: #f1f5f9; font-family: system-ui, sans-serif; color: #0f172a; }
  .toolbar { display:flex; justify-content:space-between; align-items:center; background:#fff; padding:12px 16px; border:1px solid #cbd5e1; border-radius:10px; margin-bottom:16px; }
  .btn { background:#0d3091; color:#fff; border:none; padding:8px 14px; border-radius:8px; font-weight:600; font-size:12px; cursor:pointer; }
  .card-pair { display:grid; grid-template-columns: repeat(2, 85.6mm); gap: 8mm; justify-content: center; margin-bottom: 8mm; page-break-inside: avoid; }
  .card { width: 85.6mm; height: 53.98mm; border: 1px solid #cbd5e1; border-radius: 3mm; overflow: hidden; display:flex; flex-direction:column; justify-content:space-between; box-shadow: 0 1px 3px rgba(0,0,0,0.08); }
  .card-header { color:#fff; padding:6px 10px; display:flex; align-items:center; justify-content:space-between; gap:8px; }
  .badge { font-size:8px; font-weight:700; padding:2px 6px; border-radius:999px; background:rgba(255,255,255,0.2); border:1px solid rgba(255,255,255,0.35); }
  .card-body { padding:8px 10px; display:flex; align-items:center; gap:10px; flex:1; min-height:0; }
  .card-body.row-rev { flex-direction: row-reverse; }
  .photo-box { width: 20mm; height: 24mm; border:1px solid #cbd5e1; border-radius:2mm; overflow:hidden; display:flex; align-items:center; justify-content:center; background:#f8fafc; flex-shrink:0; }
  .card-footer { padding:4px 10px; background:#f1f5f9; border-top:1px solid #e2e8f0; display:flex; justify-content:space-between; font-size:7.5px; color:#475569; font-family:monospace; }
  @media print { body { background:#fff; padding:0; } .toolbar { display:none; } .card { box-shadow:none; -webkit-print-color-adjust:exact; print-color-adjust:exact; } }
</style>
</head>
<body>
  <div class="toolbar">
    <div><strong>${escapeHtml(params.schoolName)}</strong> — ${escapeHtml(pluralise(params.cards.length, 'printable CR80 ID card'))}</div>
    <button class="btn" onclick="window.print()">Print / Save PDF</button>
  </div>
  ${renderedBlocks.join('\n')}
</body>
</html>`;

  const blob = new Blob([html], { type: 'text/html;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = params.filename || `id-cards-print-${new Date().toISOString().slice(0, 10)}.html`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
