'use client';

import React from 'react';
import { ShieldCheck, UserRound } from 'lucide-react';
import type { IdCardTemplateView } from '@/lib/id-cards';
import {
  AuthorityStampMark,
  type StampSnapshotView,
} from '@/components/authority-stamps/AuthorityStampMark';
import { formatDisplayDate, getRoleDisplayLabel, getStatusLabel } from '@/lib/ui-badges';

export interface IdCardRecordView {
  id: string;
  holderType: 'STUDENT' | 'STAFF' | string;
  cardNumber: string;
  status: string;
  sessionId?: string | null;
  session?: { id: string; label: string } | null;
  templateId?: string | null;
  templateName?: string | null;
  authoritySeal?: StampSnapshotView | null;
  batchId?: string | null;
  replacedFromCardId?: string | null;
  replacedFromCard?: { id: string; cardNumber: string; status: string } | null;
  replacementCards?: Array<{ id: string; cardNumber: string; status: string; issuedAt: string }>;
  events?: Array<{
    id: string;
    eventType: string;
    reason: string | null;
    actorName: string;
    createdAt: string;
  }>;
  issuedAt: string;
  expiresAt: string;
  suspendedAt?: string | null;
  suspendedReason?: string | null;
  suspendedBy?: { id: string; name: string } | null;
  revokedAt: string | null;
  revokedReason: string | null;
  photoUrl: string | null;
  verificationCount: number;
  lastVerifiedAt: string | null;
  qrSvg: string | null;
  issuedBy: { id: string; name: string };
  revokedBy: { id: string; name: string } | null;
  student: {
    id: string;
    firstName: string;
    lastName: string;
    regNumber: string;
    isBoarder: boolean;
    status: string;
    classArmId: string;
    classArm: { id: string; label: string };
    hostelAssignment: { house: { name: string } } | null;
  } | null;
  staff: {
    id: string;
    name: string;
    email: string;
    staffCode?: string | null;
    role: string;
    staffType: string;
    jobTitle: string | null;
    active: boolean;
    departmentId: string | null;
    department: { id: string; name: string } | null;
  } | null;
}

export function getIdCardStatusBadgeClass(status: string): string {
  switch (status) {
    case 'ACTIVE':
      return 'bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800';
    case 'GENERATED':
      return 'bg-blue-100 text-blue-800 border-blue-200 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800';
    case 'DRAFT':
      return 'bg-slate-100 text-slate-700 border-slate-300 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700';
    case 'SUSPENDED':
      return 'bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800';
    case 'EXPIRED':
      return 'bg-orange-100 text-orange-800 border-orange-200 dark:bg-orange-950/60 dark:text-orange-300 dark:border-orange-800';
    case 'REVOKED':
    case 'REPLACED':
      return 'bg-red-100 text-red-800 border-red-200 dark:bg-red-950/60 dark:text-red-300 dark:border-red-800';
    default:
      return 'bg-slate-100 text-slate-700 border-slate-200';
  }
}

export function IdCardVisual({
  card,
  schoolName,
  schoolCode,
  schoolAddress,
  schoolLogoUrl,
  template,
  fallbackAuthoritySeal,
}: {
  card: IdCardRecordView;
  schoolName: string;
  schoolCode: string;
  schoolAddress?: string;
  schoolLogoUrl?: string | null;
  template?: IdCardTemplateView | null;
  fallbackAuthoritySeal?: StampSnapshotView | null;
}) {
  const isStudent = card.holderType === 'STUDENT';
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

  const primaryMeta =
    isStudent && card.student
      ? card.student.regNumber
      : card.staff?.staffCode || card.cardNumber;

  const secondaryLine =
    isStudent && card.student
      ? [
          template?.fieldsConfig.showClassArm !== false ? card.student.classArm.label : null,
          template?.fieldsConfig.showCategory !== false
            ? card.student.isBoarder
              ? card.student.hostelAssignment?.house.name ?? 'Boarder'
              : 'Day Student'
            : null,
        ]
          .filter(Boolean)
          .join(' • ')
      : [
          template?.fieldsConfig.showDesignation !== false
            ? card.staff?.jobTitle || (card.staff?.role ? getRoleDisplayLabel(card.staff.role) : null)
            : null,
          template?.fieldsConfig.showDepartment !== false
            ? card.staff?.department?.name || (card.staff?.staffType ? getStatusLabel(card.staff.staffType) : null)
            : null,
        ]
          .filter(Boolean)
          .join(' • ');

  const sessionLine =
    isStudent && card.session?.label && template?.fieldsConfig.showSession !== false
      ? `Session: ${card.session.label}`
      : null;

  const effectiveSeal =
    card.authoritySeal ?? (template?.showAuthoritySeal !== false ? fallbackAuthoritySeal ?? null : null);
  const sealPlacement =
    effectiveSeal?.placement || template?.sealPlacement || 'BACK_RIGHT';
  const isDefaultTemplateTitle =
    !template?.schoolName || template.schoolName === schoolName;
  const headerSchoolName = isDefaultTemplateTitle
    ? effectiveSeal?.officialSchoolNameSnapshot || schoolName
    : card.authoritySeal?.officialSchoolNameSnapshot || template.schoolName;
  const headerSubtitle =
    template?.subtitle || (isStudent ? 'Official Student ID' : 'Official Personnel ID');
  const primaryColor = template?.primaryColor || (isStudent ? '#0d3091' : '#064e3b');
  const accentColor = template?.accentColor || (isStudent ? '#d97706' : '#0d9488');
  const backgroundColor = template?.backgroundColor || '#ffffff';
  const textColor = template?.textColor || '#0f172a';
  const fontClass =
    template?.fontFamily === 'SERIF'
      ? 'font-serif'
      : template?.fontFamily === 'MONO'
        ? 'font-mono'
        : 'font-sans';

  const issuedDate = formatDisplayDate(card.issuedAt);
  const expiresDate = formatDisplayDate(card.expiresAt);
  const qrDataUrl = card.qrSvg
    ? `data:image/svg+xml;utf8,${encodeURIComponent(card.qrSvg)}`
    : null;

  const photoFlexClass =
    template?.photoPlacement === 'RIGHT'
      ? 'flex-row-reverse'
      : template?.photoPlacement === 'TOP'
        ? 'flex-col items-center text-center'
        : 'flex-row';

  const backFlexClass =
    template?.qrPlacement === 'BACK_CENTER' ? 'flex-col text-center justify-center' : 'flex-row';

  const showFrontSeal =
    Boolean(effectiveSeal) &&
    (sealPlacement === 'FRONT_TOP_RIGHT' || sealPlacement === 'FRONT_BOTTOM_RIGHT');
  const showBackSeal =
    Boolean(effectiveSeal) && !showFrontSeal;

  return (
    <div
      className={`grid grid-cols-1 md:grid-cols-2 gap-4 print:grid-cols-2 print:gap-4 print:break-inside-avoid ${fontClass}`}
    >
      {/* FRONT FACE (CR80 Print-Safe Layout) */}
      <div
        className="rounded-2xl border border-slate-300 dark:border-slate-700 shadow-sm overflow-hidden flex flex-col justify-between min-h-[228px] print:min-h-[54mm]"
        style={{ backgroundColor, color: textColor }}
      >
        <div
          className="text-white px-4 py-3 flex items-center justify-between gap-2"
          style={{
            background: `linear-gradient(120deg, ${primaryColor} 0%, ${primaryColor}ee 75%, ${accentColor}cc 100%)`,
          }}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            {template?.fieldsConfig.showLogo !== false &&
              (schoolLogoUrl ? (
                <div className="h-9 w-9 rounded-lg bg-white p-0.5 flex items-center justify-center shrink-0 overflow-hidden shadow-sm">
                  <img
                    src={schoolLogoUrl}
                    alt={`${headerSchoolName} logo`}
                    className="h-full w-full object-contain"
                  />
                </div>
              ) : (
                <div
                  className="h-9 w-9 rounded-lg text-white font-bold text-xs flex items-center justify-center shrink-0 shadow-sm"
                  style={{ backgroundColor: accentColor }}
                >
                  {schoolCode || 'VSW'}
                </div>
              ))}
            <div className="min-w-0">
              <div className="text-xs font-bold truncate leading-tight">
                {headerSchoolName}
              </div>
              <div className="text-[10px] text-white/85 uppercase tracking-wider truncate">
                {headerSubtitle}
              </div>
            </div>
          </div>

          <span
            className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
              card.status === 'ACTIVE'
                ? 'bg-emerald-400/25 text-emerald-50 border border-emerald-200/40'
                : card.status === 'GENERATED' || card.status === 'DRAFT'
                  ? 'bg-sky-400/25 text-sky-50 border border-sky-200/40'
                  : 'bg-red-500/35 text-red-50 border border-red-200/40'
            }`}
          >
            {getStatusLabel(card.status)}
          </span>
        </div>

        <div className={`p-4 flex items-center gap-4 flex-1 ${photoFlexClass}`}>
          <div className="h-24 w-20 rounded-xl border border-slate-200 bg-slate-50 flex flex-col items-center justify-center overflow-hidden shrink-0">
            {card.photoUrl ? (
              <img
                src={card.photoUrl}
                alt={`${holderName} portrait`}
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex flex-col items-center justify-center text-center p-1">
                <UserRound className="h-6 w-6 opacity-40" style={{ color: primaryColor }} />
                <span className="text-xs font-bold mt-0.5" style={{ color: primaryColor }}>
                  {initials}
                </span>
                <span className="text-[8px] uppercase tracking-wider opacity-60">Photo</span>
              </div>
            )}
          </div>

          <div className="min-w-0 space-y-1 flex-1">
            <div className="text-base font-bold truncate leading-tight">{holderName}</div>
            <div className="text-xs font-bold truncate" style={{ color: primaryColor }}>
              {primaryMeta}
            </div>
            {secondaryLine && (
              <div className="text-xs opacity-80 truncate">{secondaryLine}</div>
            )}
            {sessionLine && (
              <div className="text-[11px] font-semibold opacity-75 truncate">
                {sessionLine}
              </div>
            )}

            <div className="pt-1.5 grid grid-cols-2 gap-2 text-[10px] opacity-80">
              {template?.fieldsConfig.showIssueDate !== false && (
                <div>
                  <div className="uppercase tracking-wider opacity-70">Issued</div>
                  <div className="font-semibold">{issuedDate}</div>
                </div>
              )}
              {template?.fieldsConfig.showExpiryDate !== false && (
                <div>
                  <div className="uppercase tracking-wider opacity-70">Valid Thru</div>
                  <div className="font-semibold">{expiresDate}</div>
                </div>
              )}
            </div>
          </div>

          {showFrontSeal && effectiveSeal && (
            <div
              className={`shrink-0 ${
                sealPlacement === 'FRONT_TOP_RIGHT' ? 'self-start' : 'self-end'
              }`}
            >
              <AuthorityStampMark
                snapshot={effectiveSeal}
                maxWidthPx={52}
                maxHeightPx={52}
                alt="Official School Seal"
              />
            </div>
          )}

          {(template?.qrPlacement === 'FRONT_BOTTOM' || template?.fieldsConfig.showQrOnFront) &&
            qrDataUrl && (
              <div className="h-14 w-14 rounded-lg bg-white border border-slate-200 p-1 shrink-0">
                <img
                  src={qrDataUrl}
                  alt={`QR for ${card.cardNumber}`}
                  className="h-full w-full object-contain"
                />
              </div>
            )}
        </div>

        <div className="px-4 py-2 bg-slate-100/80 border-t border-slate-200 flex items-center justify-between text-[10px] text-slate-600">
          <span className="truncate">Property of {headerSchoolName}</span>
          <span className="font-mono font-semibold shrink-0">{card.cardNumber}</span>
        </div>
      </div>

      {/* BACK FACE (QR SECURITY VERIFICATION) */}
      <div className="rounded-2xl border border-slate-300 dark:border-slate-700 bg-slate-50 text-slate-900 shadow-sm overflow-hidden flex flex-col justify-between min-h-[228px] print:min-h-[54mm]">
        <div className="px-4 py-2.5 bg-slate-900 text-white flex items-center justify-between text-[11px]">
          <span className="font-semibold flex items-center gap-1.5 truncate">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
            {template?.backHeader || 'OFFICIAL VERIFICATION'}
          </span>
          <span className="font-mono text-slate-300 shrink-0">{card.cardNumber}</span>
        </div>

        <div className={`p-4 flex items-center gap-4 flex-1 ${backFlexClass}`}>
          <div className="h-28 w-28 rounded-xl bg-white border border-slate-200 p-1.5 flex items-center justify-center shrink-0">
            {qrDataUrl ? (
              <img
                src={qrDataUrl}
                alt={`QR verification code for ${card.cardNumber}`}
                className="h-full w-full object-contain"
              />
            ) : (
              <div className="text-[10px] text-center text-slate-400 px-2">
                QR disabled ({card.status})
              </div>
            )}
          </div>

          <div className="text-[11px] text-slate-600 space-y-1.5 leading-snug min-w-0 flex-1">
            <p className="font-semibold text-slate-800">
              Scan inside the authorised staff portal to verify identity and status.
            </p>
            <p>
              {template?.backFooterNote ||
                'No personal data is stored in this QR code. If found, return to school administration.'}
            </p>
            {schoolAddress && template?.fieldsConfig.showSchoolAddress !== false && (
              <p className="text-[10px] text-slate-500 truncate">{schoolAddress}</p>
            )}
          </div>

          {showBackSeal && effectiveSeal && (
            <div
              className={`shrink-0 ${
                sealPlacement === 'BACK_BOTTOM' ? 'self-end' : 'self-center'
              }`}
            >
              <AuthorityStampMark
                snapshot={effectiveSeal}
                maxWidthPx={64}
                maxHeightPx={64}
                alt="Official School Authority Seal"
              />
            </div>
          )}
        </div>

        <div className="px-4 py-2 bg-white border-t border-slate-200 flex items-center justify-between text-[10px] text-slate-500">
          <span>Issued {issuedDate}</span>
          <span>Holder: {isStudent ? 'Student' : 'Staff'}</span>
        </div>
      </div>
    </div>
  );
}
