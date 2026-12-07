'use client';

import React from 'react';
import {
  CheckCircle2,
  Download,
  History,
  ImagePlus,
  PauseCircle,
  Printer,
  RefreshCw,
  RotateCcw,
  ShieldOff,
  Trash2,
  X,
} from 'lucide-react';
import type { IdCardTemplateView } from '@/lib/id-cards';
import {
  getIdCardStatusBadgeClass,
  IdCardVisual,
  type IdCardRecordView,
} from '@/components/id-cards/IdCardVisual';
import type { StampSnapshotView } from '@/components/authority-stamps/AuthorityStampMark';
import { formatDisplayDateTime, getStatusLabel, pluralise } from '@/lib/ui-badges';

export type CardLifecycleAction =
  | 'ACTIVATE'
  | 'MARK_GENERATED'
  | 'SUSPEND'
  | 'REVOKE'
  | 'REPLACE'
  | 'RENEW';

export function IdCardInspectModal({
  card,
  schoolName,
  schoolCode,
  schoolAddress,
  schoolLogoUrl,
  templates,
  fallbackAuthoritySeal,
  busy,
  onClose,
  onSelectCardId,
  onAction,
  onUploadPhoto,
  onRemovePhoto,
  onPrintSingle,
  onDownloadHtml,
}: {
  card: IdCardRecordView;
  schoolName: string;
  schoolCode: string;
  schoolAddress?: string;
  schoolLogoUrl?: string | null;
  templates: IdCardTemplateView[];
  fallbackAuthoritySeal?: StampSnapshotView | null;
  busy: boolean;
  onClose: () => void;
  onSelectCardId: (cardId: string) => void;
  onAction: (cardId: string, action: CardLifecycleAction) => void;
  onUploadPhoto: (cardId: string, file: File) => void;
  onRemovePhoto: (cardId: string) => void;
  onPrintSingle: (card: IdCardRecordView) => void;
  onDownloadHtml: (card: IdCardRecordView) => void;
}) {
  const matchedTemplate =
    (card.templateId ? templates.find((t) => t.id === card.templateId) : undefined) ??
    templates.find((t) => t.holderType === card.holderType && t.isDefault) ??
    null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="id-card-inspect-title"
      className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
    >
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-4xl w-full p-5 space-y-5 my-6 shadow-xl">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <h3 id="id-card-inspect-title" className="text-base font-bold text-slate-900 dark:text-white">
                {card.cardNumber}
              </h3>
              <span
                className={`px-2 py-0.5 rounded-full text-[11px] font-bold border ${getIdCardStatusBadgeClass(
                  card.status
                )}`}
              >
                {getStatusLabel(card.status)}
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
              Issued {formatDisplayDateTime(card.issuedAt)} by {card.issuedBy.name} &bull; Scanned{' '}
              {pluralise(card.verificationCount, 'time')}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <button
              type="button"
              onClick={() => onDownloadHtml(card)}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              Download printable
            </button>
            <button
              type="button"
              onClick={() => onPrintSingle(card)}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-pearl-800 text-white font-semibold"
            >
              <Printer className="h-3.5 w-3.5" aria-hidden="true" />
              Print card
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
              aria-label="Close card preview"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <IdCardVisual
          card={card}
          schoolName={schoolName}
          schoolCode={schoolCode}
          schoolAddress={schoolAddress}
          schoolLogoUrl={schoolLogoUrl}
          template={matchedTemplate}
          fallbackAuthoritySeal={fallbackAuthoritySeal}
        />

        {/* Portrait & Lifecycle Actions */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-200 dark:border-slate-800 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 cursor-pointer font-semibold hover:bg-slate-50 dark:hover:bg-slate-800">
              <ImagePlus className="h-3.5 w-3.5 text-pearl-700 dark:text-pearl-300" />
              {card.photoUrl ? 'Change Portrait' : 'Upload Portrait'}
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="sr-only"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void onUploadPhoto(card.id, f);
                  e.target.value = '';
                }}
              />
            </label>
            {card.photoUrl && (
              <button
                type="button"
                disabled={busy}
                onClick={() => onRemovePhoto(card.id)}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Remove Portrait
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {card.status === 'DRAFT' && (
              <button
                type="button"
                disabled={busy}
                onClick={() => onAction(card.id, 'MARK_GENERATED')}
                className="px-3 py-1.5 rounded-lg border border-blue-300 text-blue-700 dark:text-blue-300 font-semibold"
              >
                Mark Generated
              </button>
            )}
            {['DRAFT', 'GENERATED', 'SUSPENDED'].includes(card.status) && (
              <button
                type="button"
                disabled={busy}
                onClick={() => onAction(card.id, 'ACTIVATE')}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-700 text-white font-semibold"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                {card.status === 'SUSPENDED' ? 'Reactivate' : 'Activate'}
              </button>
            )}
            {['ACTIVE', 'GENERATED'].includes(card.status) && (
              <button
                type="button"
                disabled={busy}
                onClick={() => onAction(card.id, 'SUSPEND')}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-amber-300 text-amber-800 dark:text-amber-300 font-semibold"
              >
                <PauseCircle className="h-3.5 w-3.5" />
                Suspend
              </button>
            )}
            {['GENERATED', 'ACTIVE', 'EXPIRED'].includes(card.status) && (
              <button
                type="button"
                disabled={busy}
                onClick={() => onAction(card.id, 'RENEW')}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Renew
              </button>
            )}
            {!['REVOKED', 'REPLACED'].includes(card.status) && (
              <button
                type="button"
                disabled={busy}
                onClick={() => onAction(card.id, 'REVOKE')}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-red-300 text-red-700 dark:text-red-300 font-semibold"
              >
                <ShieldOff className="h-3.5 w-3.5" />
                Revoke
              </button>
            )}
            <button
              type="button"
              disabled={busy}
              onClick={() => onAction(card.id, 'REPLACE')}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-900 text-white dark:bg-slate-700 font-semibold"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Replace Card
            </button>
          </div>
        </div>

        {/* Version Lineage & Lifecycle Event History */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-slate-200 dark:border-slate-800 text-xs">
          <div className="space-y-2">
            <div className="font-bold text-slate-800 dark:text-slate-100">
              Card Version Chain &amp; Reasons
            </div>
            {card.revokedReason && (
              <div className="p-2.5 rounded-lg bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 text-red-700 dark:text-red-300">
                Revocation/Replacement Reason: {card.revokedReason}
              </div>
            )}
            {card.suspendedReason && (
              <div className="p-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 text-amber-800 dark:text-amber-300">
                Suspension Reason: {card.suspendedReason}
              </div>
            )}
            {card.replacedFromCard && (
              <button
                type="button"
                onClick={() => onSelectCardId(card.replacedFromCard!.id)}
                className="text-left w-full p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                Replaces Previous Version:{' '}
                <strong className="font-mono">{card.replacedFromCard.cardNumber}</strong> (
                {card.replacedFromCard.status})
              </button>
            )}
            {(card.replacementCards ?? []).map((rep) => (
              <button
                key={rep.id}
                type="button"
                onClick={() => onSelectCardId(rep.id)}
                className="text-left w-full p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                Superseded By:{' '}
                <strong className="font-mono">{rep.cardNumber}</strong> ({rep.status})
              </button>
            ))}
            {!card.replacedFromCard &&
              (card.replacementCards?.length ?? 0) === 0 &&
              !card.revokedReason &&
              !card.suspendedReason && (
                <div className="text-slate-500">Original active version with no replacements.</div>
              )}
          </div>

          <div className="space-y-2">
            <div className="font-bold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
              <History className="h-3.5 w-3.5" />
              Lifecycle Timeline
            </div>
            <div className="max-h-40 overflow-y-auto space-y-1.5 pr-1">
              {(card.events ?? []).length === 0 ? (
                <div className="text-slate-500">No recorded lifecycle events yet.</div>
              ) : (
                (card.events ?? []).map((ev) => (
                  <div
                    key={ev.id}
                    className="p-2 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700"
                  >
                    <div className="flex items-center justify-between font-semibold">
                      <span>{getStatusLabel(ev.eventType)}</span>
                      <span className="text-[10px] text-slate-500 tabular-nums">
                        {formatDisplayDateTime(ev.createdAt)}
                      </span>
                    </div>
                    {ev.reason && <div className="text-slate-600 dark:text-slate-300 mt-0.5">{ev.reason}</div>}
                    <div className="text-[10px] text-slate-400">By {ev.actorName}</div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
