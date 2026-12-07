'use client';

import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Layers,
  PlusCircle,
  Printer,
} from 'lucide-react';
import type { IdCardTemplateView } from '@/lib/id-cards';
import { IdCardVisual, type IdCardRecordView } from '@/components/id-cards/IdCardVisual';

export interface GeneratorStudentOption {
  id: string;
  firstName: string;
  lastName: string;
  regNumber: string;
  status: string;
  isBoarder: boolean;
  classArmId: string;
  classArm: { id: string; label: string };
  classPrefix: string;
  hasActiveCard: boolean;
  activeCardNumber: string | null;
  hasPhoto: boolean;
  reusablePhotoUrl: string | null;
}

export interface GeneratorStaffOption {
  id: string;
  name: string;
  email: string;
  staffCode: string;
  role: string;
  staffType: string;
  jobTitle: string | null;
  active: boolean;
  departmentId: string | null;
  department: { id: string; name: string } | null;
  hasActiveCard: boolean;
  activeCardNumber: string | null;
  hasPhoto: boolean;
  reusablePhotoUrl: string | null;
}

export interface BatchSummaryReport {
  id: string;
  totalSelected: number;
  generatedCount: number;
  skippedCount: number;
  missingPhotoCount: number;
  missingInfoCount: number;
  errorCount: number;
  report: Array<{
    holderId: string;
    holderName: string;
    identifier: string;
    groupLabel: string;
    outcome: string;
    missingPhoto: boolean;
    warnings: string[];
    reason: string;
    cardNumber?: string;
    cardId?: string;
  }>;
}

function defaultExpiryFromDays(days: number): string {
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

export function IdCardBulkGenerator({
  students,
  staffMembers,
  classArms,
  departments,
  sessions,
  templates,
  schoolName,
  schoolCode,
  schoolAddress,
  schoolLogoUrl,
  defaultValidityDays,
  onGenerated,
  onInspectNewCard,
  onPrintBatchIds,
  onDownloadBatchIds,
}: {
  students: GeneratorStudentOption[];
  staffMembers: GeneratorStaffOption[];
  classArms: Array<{ id: string; label?: string; classPrefix?: string }>;
  departments: Array<{ id: string; name?: string }>;
  sessions: Array<{ id: string; label: string }>;
  templates: IdCardTemplateView[];
  schoolName: string;
  schoolCode: string;
  schoolAddress?: string;
  schoolLogoUrl?: string | null;
  defaultValidityDays: number;
  onGenerated: () => Promise<void> | void;
  onInspectNewCard: (cardId: string) => void;
  onPrintBatchIds: (cardIds: string[]) => void;
  onDownloadBatchIds: (cardIds: string[]) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Single issue controls
  const [singleType, setSingleType] = useState<'STUDENT' | 'STAFF'>('STUDENT');
  const [singleStudentId, setSingleStudentId] = useState(
    () => students.find((s) => s.status === 'ACTIVE')?.id ?? ''
  );
  const [singleStaffId, setSingleStaffId] = useState(
    () => staffMembers.find((s) => s.active)?.id ?? ''
  );
  const [singleSessionId, setSingleSessionId] = useState(() => sessions[0]?.id ?? '');
  const [singleInitialStatus, setSingleInitialStatus] = useState<'ACTIVE' | 'GENERATED' | 'DRAFT'>(
    'ACTIVE'
  );
  const [singleExpiresAt, setSingleExpiresAt] = useState(() =>
    defaultExpiryFromDays(defaultValidityDays)
  );
  const [replaceSingleExisting, setReplaceSingleExisting] = useState(true);

  // Bulk generator controls
  const [bulkType, setBulkType] = useState<'STUDENT' | 'STAFF'>('STUDENT');
  const [bulkClassPrefix, setBulkClassPrefix] = useState('');
  const [bulkClassArmId, setBulkClassArmId] = useState('');
  const [bulkCategoryFilter, setBulkCategoryFilter] = useState<'ALL' | 'DAY' | 'BOARDER'>('ALL');
  const [bulkDeptId, setBulkDeptId] = useState('');
  const [bulkStaffTypeFilter, setBulkStaffTypeFilter] = useState('');
  const [bulkSessionId, setBulkSessionId] = useState(() => sessions[0]?.id ?? '');
  const [bulkInitialStatus, setBulkInitialStatus] = useState<'ACTIVE' | 'GENERATED' | 'DRAFT'>(
    'ACTIVE'
  );
  const [bulkExpiresAt, setBulkExpiresAt] = useState(() =>
    defaultExpiryFromDays(defaultValidityDays)
  );
  const [skipExistingActive, setSkipExistingActive] = useState(true);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [latestReport, setLatestReport] = useState<{
    report: BatchSummaryReport;
    createdCardIds: string[];
  } | null>(null);

  const classPrefixes = useMemo(
    () =>
      Array.from(
        new Set(classArms.map((a) => a.classPrefix).filter((x): x is string => Boolean(x)))
      ),
    [classArms]
  );

  const studentTemplate = useMemo(
    () => templates.find((t) => t.holderType === 'STUDENT' && t.isDefault) ?? null,
    [templates]
  );
  const staffTemplate = useMemo(
    () => templates.find((t) => t.holderType === 'STAFF' && t.isDefault) ?? null,
    [templates]
  );

  const singlePreviewCard: IdCardRecordView | null = useMemo(() => {
    const stu = students.find((s) => s.id === singleStudentId);
    const stf = staffMembers.find((s) => s.id === singleStaffId);
    if (singleType === 'STUDENT' && !stu) return null;
    if (singleType === 'STAFF' && !stf) return null;

    const sessLabel = sessions.find((s) => s.id === singleSessionId)?.label ?? null;
    return {
      id: 'pre-generation-preview',
      holderType: singleType,
      cardNumber: `${schoolCode}-${singleType === 'STUDENT' ? 'STU' : 'STF'}-PREVIEW`,
      status: singleInitialStatus,
      session: sessLabel && singleType === 'STUDENT' ? { id: singleSessionId, label: sessLabel } : null,
      templateId: singleType === 'STUDENT' ? studentTemplate?.id : staffTemplate?.id,
      issuedAt: new Date().toISOString(),
      expiresAt: new Date(singleExpiresAt).toISOString(),
      revokedAt: null,
      revokedReason: null,
      photoUrl: singleType === 'STUDENT' ? stu?.reusablePhotoUrl ?? null : stf?.reusablePhotoUrl ?? null,
      verificationCount: 0,
      lastVerifiedAt: null,
      qrSvg:
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 36 36" role="img" aria-label="Sample QR code"><rect width="36" height="36" fill="#fff"/><rect x="4" y="4" width="10" height="10" fill="#0d3091"/><rect x="22" y="4" width="10" height="10" fill="#0d3091"/><rect x="4" y="22" width="10" height="10" fill="#0d3091"/><rect x="16" y="16" width="6" height="6" fill="#0d3091"/></svg>',
      issuedBy: { id: 'me', name: 'Preview' },
      revokedBy: null,
      student:
        singleType === 'STUDENT' && stu
          ? {
              id: stu.id,
              firstName: stu.firstName,
              lastName: stu.lastName,
              regNumber: stu.regNumber,
              isBoarder: stu.isBoarder,
              status: stu.status,
              classArmId: stu.classArmId,
              classArm: stu.classArm,
              hostelAssignment: null,
            }
          : null,
      staff:
        singleType === 'STAFF' && stf
          ? {
              id: stf.id,
              name: stf.name,
              email: stf.email,
              staffCode: stf.staffCode,
              role: stf.role,
              staffType: stf.staffType,
              jobTitle: stf.jobTitle,
              active: stf.active,
              departmentId: stf.departmentId,
              department: stf.department,
            }
          : null,
    };
  }, [
    singleType,
    singleStudentId,
    singleStaffId,
    singleSessionId,
    singleInitialStatus,
    singleExpiresAt,
    students,
    staffMembers,
    sessions,
    schoolCode,
    studentTemplate,
    staffTemplate,
  ]);

  const filteredCandidates = useMemo(() => {
    if (bulkType === 'STUDENT') {
      return students.filter((s) => {
        if (bulkClassPrefix && s.classPrefix !== bulkClassPrefix) return false;
        if (bulkClassArmId && s.classArmId !== bulkClassArmId) return false;
        if (bulkCategoryFilter === 'DAY' && s.isBoarder) return false;
        if (bulkCategoryFilter === 'BOARDER' && !s.isBoarder) return false;
        return true;
      });
    }
    return staffMembers.filter((st) => {
      if (bulkDeptId && st.departmentId !== bulkDeptId) return false;
      if (bulkStaffTypeFilter && st.staffType !== bulkStaffTypeFilter) return false;
      return true;
    });
  }, [
    bulkType,
    students,
    staffMembers,
    bulkClassPrefix,
    bulkClassArmId,
    bulkCategoryFilter,
    bulkDeptId,
    bulkStaffTypeFilter,
  ]);

  const effectiveSelectedSet = useMemo(() => {
    const validIds = new Set(filteredCandidates.map((c) => c.id));
    return new Set(selectedIds.filter((id) => validIds.has(id)));
  }, [filteredCandidates, selectedIds]);

  const preflightStats = useMemo(() => {
    const chosen = filteredCandidates.filter((c) => effectiveSelectedSet.has(c.id));
    let missingPhotos = 0;
    let inactiveOrMissing = 0;
    let existingActive = 0;
    for (const c of chosen) {
      if (!c.hasPhoto) missingPhotos++;
      const isActiveHolder = 'status' in c ? c.status === 'ACTIVE' : c.active;
      if (!isActiveHolder) inactiveOrMissing++;
      if (c.hasActiveCard) existingActive++;
    }
    return {
      totalChosen: chosen.length,
      missingPhotos,
      inactiveOrMissing,
      existingActive,
    };
  }, [filteredCandidates, effectiveSelectedSet]);

  const toggleAllVisible = () => {
    if (effectiveSelectedSet.size === filteredCandidates.length && filteredCandidates.length > 0) {
      setSelectedIds([]);
    } else {
      setSelectedIds(filteredCandidates.map((c) => c.id));
    }
  };

  const toggleOne = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleIssueSingle = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch('/api/id-cards', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'ISSUE_SINGLE',
          holderType: singleType,
          studentId: singleType === 'STUDENT' ? singleStudentId : undefined,
          staffId: singleType === 'STAFF' ? singleStaffId : undefined,
          sessionId: singleType === 'STUDENT' ? singleSessionId || undefined : undefined,
          templateId: singleType === 'STUDENT' ? studentTemplate?.id : staffTemplate?.id,
          initialStatus: singleInitialStatus,
          expiresAt: singleExpiresAt,
          replaceExisting: replaceSingleExisting,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(data?.error || 'Could not generate ID card.');
      } else {
        setNotice(`Created ID card ${data.idCard.cardNumber} (${data.idCard.status}).`);
        await onGenerated();
        onInspectNewCard(data.idCard.id);
      }
    } catch {
      setError('Network error while generating ID card.');
    } finally {
      setBusy(false);
    }
  };

  const handleBulkGenerate = async () => {
    if (effectiveSelectedSet.size === 0) {
      setError('Select at least one record from the filtered list before generating.');
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch('/api/id-cards', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'ISSUE_BATCH',
          holderType: bulkType,
          selectedIds: Array.from(effectiveSelectedSet),
          sessionId: bulkType === 'STUDENT' ? bulkSessionId || undefined : undefined,
          templateId: bulkType === 'STUDENT' ? studentTemplate?.id : staffTemplate?.id,
          initialStatus: bulkInitialStatus,
          expiresAt: bulkExpiresAt,
          skipExistingActive,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(data?.error || 'Bulk card generation failed.');
      } else {
        setNotice(data.message || 'Bulk generation finished.');
        if (data.batchReport) {
          setLatestReport({
            report: data.batchReport,
            createdCardIds: data.createdCardIds ?? [],
          });
        }
        await onGenerated();
      }
    } catch {
      setError('Network error during bulk generation.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {error && (
        <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300 font-medium">
          {error}
        </div>
      )}
      {notice && (
        <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-800 dark:text-emerald-200 font-medium">
          {notice}
        </div>
      )}

      {/* INDIVIDUAL GENERATOR + PRE-GENERATION PREVIEW */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <PlusCircle className="h-4 w-4 text-pearl-700 dark:text-pearl-300" />
              Generate Individual Card (With Pre-Generation Preview)
            </h2>
            <p className="text-xs text-slate-500">
              Inspect holder details and visual card layout before minting a cryptographic QR token.
            </p>
          </div>
        </div>

        <form onSubmit={handleIssueSingle} className="grid grid-cols-1 xl:grid-cols-5 gap-6">
          <div className="xl:col-span-2 space-y-3 text-xs">
            <div className="flex gap-2">
              {(['STUDENT', 'STAFF'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setSingleType(t)}
                  className={`flex-1 py-2 rounded-lg font-semibold border ${
                    singleType === t
                      ? 'bg-pearl-800 text-white border-pearl-800'
                      : 'border-slate-300 dark:border-slate-700'
                  }`}
                >
                  {t === 'STUDENT' ? 'Student Card' : 'Staff Card'}
                </button>
              ))}
            </div>

            {singleType === 'STUDENT' ? (
              <>
                <div>
                  <label htmlFor="id-single-student" className="block font-semibold mb-1">
                    Student
                  </label>
                  <select
                    id="id-single-student"
                    required
                    value={singleStudentId}
                    onChange={(e) => setSingleStudentId(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                  >
                    <option value="">Select active student...</option>
                    {students
                      .filter((s) => s.status === 'ACTIVE')
                      .map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.lastName} {s.firstName} ({s.regNumber} • {s.classArm.label})
                        </option>
                      ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="id-single-session" className="block font-semibold mb-1">
                    Academic session
                  </label>
                  <select
                    id="id-single-session"
                    value={singleSessionId}
                    onChange={(e) => setSingleSessionId(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                  >
                    <option value="">Latest session</option>
                    {sessions.map((sess) => (
                      <option key={sess.id} value={sess.id}>
                        {sess.label}
                      </option>
                    ))}
                  </select>
                </div>
              </>
            ) : (
              <div>
                <label htmlFor="id-single-staff" className="block font-semibold mb-1">
                  Staff member
                </label>
                <select
                  id="id-single-staff"
                  required
                  value={singleStaffId}
                  onChange={(e) => setSingleStaffId(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                >
                  <option value="">Select active staff...</option>
                  {staffMembers
                    .filter((st) => st.active)
                    .map((st) => (
                      <option key={st.id} value={st.id}>
                        {st.name} ({st.staffCode} • {st.department?.name || st.role})
                      </option>
                    ))}
                </select>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="id-single-status" className="block font-semibold mb-1">
                  Initial status
                </label>
                <select
                  id="id-single-status"
                  value={singleInitialStatus}
                  onChange={(e) =>
                    setSingleInitialStatus(e.target.value as 'ACTIVE' | 'GENERATED' | 'DRAFT')
                  }
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                >
                  <option value="ACTIVE">Active (live QR)</option>
                  <option value="GENERATED">Generated (unactivated)</option>
                  <option value="DRAFT">Draft</option>
                </select>
              </div>
              <div>
                <label htmlFor="id-single-expiry" className="block font-semibold mb-1">
                  Expiry date
                </label>
                <input
                  id="id-single-expiry"
                  type="date"
                  required
                  value={singleExpiresAt}
                  onChange={(e) => setSingleExpiresAt(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
              </div>
            </div>

            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={replaceSingleExisting}
                onChange={(e) => setReplaceSingleExisting(e.target.checked)}
                className="rounded border-slate-300"
              />
              <span>Automatically mark any existing active card as Replaced</span>
            </label>

            <button
              type="submit"
              disabled={busy}
              className="w-full py-2.5 rounded-lg bg-pearl-800 hover:bg-pearl-700 disabled:opacity-50 text-white font-semibold"
            >
              {busy ? 'Generating...' : 'Confirm & Generate Single ID Card'}
            </button>
          </div>

          <div className="xl:col-span-3 space-y-2">
            <div className="text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center justify-between">
              <span>Pre-Generation Card Preview</span>
              {singlePreviewCard && !singlePreviewCard.photoUrl && (
                <span className="text-[11px] text-amber-700 dark:text-amber-300 inline-flex items-center gap-1">
                  <AlertTriangle className="h-3.5 w-3.5" />
                  Portrait not yet uploaded — placeholder shown until uploaded
                </span>
              )}
            </div>
            {singlePreviewCard ? (
              <IdCardVisual
                card={singlePreviewCard}
                schoolName={schoolName}
                schoolCode={schoolCode}
                schoolAddress={schoolAddress}
                schoolLogoUrl={schoolLogoUrl}
                template={singleType === 'STUDENT' ? studentTemplate : staffTemplate}
              />
            ) : (
              <div className="p-8 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 text-center text-xs text-slate-500">
                Select an active student or staff member to preview their card.
              </div>
            )}
          </div>
        </form>
      </div>

      {/* BULK CARD GENERATOR (FILTER -> SELECT -> PRE-FLIGHT CHECK -> GENERATE -> REPORT) */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
        <div>
          <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Layers className="h-4 w-4 text-emerald-600" />
            Bulk ID Card Generation
          </h2>
          <p className="text-xs text-slate-500">
            Filter candidates, review missing portraits or active-card conflicts, select targets, generate cleanly, and inspect the generation report.
          </p>
        </div>

        {/* Step 1 & 2: Category & Filters */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
          <div>
            <label htmlFor="id-bulk-category" className="block font-semibold mb-1">
              Category
            </label>
            <select
              id="id-bulk-category"
              value={bulkType}
              onChange={(e) => {
                setBulkType(e.target.value as 'STUDENT' | 'STAFF');
                setSelectedIds([]);
              }}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
            >
              <option value="STUDENT">Students</option>
              <option value="STAFF">Staff (teaching and non-teaching)</option>
            </select>
          </div>

          {bulkType === 'STUDENT' ? (
            <>
              <div>
                <label htmlFor="id-bulk-class-level" className="block font-semibold mb-1">
                  Class level
                </label>
                <select
                  id="id-bulk-class-level"
                  value={bulkClassPrefix}
                  onChange={(e) => {
                    setBulkClassPrefix(e.target.value);
                    setSelectedIds([]);
                  }}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                >
                  <option value="">All classes</option>
                  {classPrefixes.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="id-bulk-class-arm" className="block font-semibold mb-1">
                  Class arm
                </label>
                <select
                  id="id-bulk-class-arm"
                  value={bulkClassArmId}
                  onChange={(e) => {
                    setBulkClassArmId(e.target.value);
                    setSelectedIds([]);
                  }}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                >
                  <option value="">All arms</option>
                  {classArms.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="id-bulk-student-cat" className="block font-semibold mb-1">
                  Student category
                </label>
                <select
                  id="id-bulk-student-cat"
                  value={bulkCategoryFilter}
                  onChange={(e) =>
                    setBulkCategoryFilter(e.target.value as 'ALL' | 'DAY' | 'BOARDER')
                  }
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                >
                  <option value="ALL">Day and boarders</option>
                  <option value="DAY">Day only</option>
                  <option value="BOARDER">Boarders only</option>
                </select>
              </div>
              <div>
                <label htmlFor="id-bulk-session" className="block font-semibold mb-1">
                  Academic session
                </label>
                <select
                  id="id-bulk-session"
                  value={bulkSessionId}
                  onChange={(e) => setBulkSessionId(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                >
                  <option value="">Latest session</option>
                  {sessions.map((sess) => (
                    <option key={sess.id} value={sess.id}>
                      {sess.label}
                    </option>
                  ))}
                </select>
              </div>
            </>
          ) : (
            <>
              <div>
                <label htmlFor="id-bulk-dept" className="block font-semibold mb-1">
                  Department
                </label>
                <select
                  id="id-bulk-dept"
                  value={bulkDeptId}
                  onChange={(e) => {
                    setBulkDeptId(e.target.value);
                    setSelectedIds([]);
                  }}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                >
                  <option value="">All departments</option>
                  {departments.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="id-bulk-staff-type" className="block font-semibold mb-1">
                  Staff classification
                </label>
                <select
                  id="id-bulk-staff-type"
                  value={bulkStaffTypeFilter}
                  onChange={(e) => {
                    setBulkStaffTypeFilter(e.target.value);
                    setSelectedIds([]);
                  }}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                >
                  <option value="">All staff types</option>
                  <option value="TEACHING">Teaching</option>
                  <option value="NON_TEACHING">Non-teaching</option>
                  <option value="ADMINISTRATION">Administration</option>
                </select>
              </div>
            </>
          )}
        </div>

        {/* Step 3 & 4: Select Candidates & Readiness Review */}
        <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 text-xs">
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={toggleAllVisible}
              className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-600 font-semibold bg-white dark:bg-slate-900"
            >
              {effectiveSelectedSet.size === filteredCandidates.length &&
              filteredCandidates.length > 0
                ? 'Clear selection'
                : `Select all matching (${filteredCandidates.length})`}
            </button>
            <span>
              Selected: <strong>{preflightStats.totalChosen}</strong>
            </span>
            <span className="text-amber-700 dark:text-amber-300">
              Missing photos: <strong>{preflightStats.missingPhotos}</strong>
            </span>
            <span className="text-blue-700 dark:text-blue-300">
              Already active: <strong>{preflightStats.existingActive}</strong>
            </span>
            {preflightStats.inactiveOrMissing > 0 && (
              <span className="text-red-700 dark:text-red-300">
                Inactive (will skip): <strong>{preflightStats.inactiveOrMissing}</strong>
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <select
              aria-label="Bulk initial card status"
              value={bulkInitialStatus}
              onChange={(e) =>
                setBulkInitialStatus(e.target.value as 'ACTIVE' | 'GENERATED' | 'DRAFT')
              }
              className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
            >
              <option value="ACTIVE">Activate immediately</option>
              <option value="GENERATED">Generated (awaiting activation)</option>
              <option value="DRAFT">Draft batch</option>
            </select>
            <input
              type="date"
              aria-label="Bulk card expiry date"
              value={bulkExpiresAt}
              onChange={(e) => setBulkExpiresAt(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
            />
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={skipExistingActive}
                onChange={(e) => setSkipExistingActive(e.target.checked)}
                className="rounded border-slate-300"
              />
              <span>Skip holders with active cards</span>
            </label>
          </div>
        </div>

        {/* Selection Table */}
        <div className="max-h-72 overflow-auto border border-slate-200 dark:border-slate-800 rounded-xl">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 sticky top-0">
              <tr>
                <th className="p-2.5 w-8">
                  <input
                    type="checkbox"
                    aria-label="Select all visible holders"
                    checked={
                      filteredCandidates.length > 0 &&
                      effectiveSelectedSet.size === filteredCandidates.length
                    }
                    onChange={toggleAllVisible}
                  />
                </th>
                <th className="p-2.5">Name</th>
                <th className="p-2.5">Identifier</th>
                <th className="p-2.5">Group / Role</th>
                <th className="p-2.5">Portrait</th>
                <th className="p-2.5">Current Card Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {filteredCandidates.length === 0 ? (
                <tr>
                  <td colSpan={6} className="p-6 text-center text-slate-500">
                    No matching records found for selected filters.
                  </td>
                </tr>
              ) : (
                filteredCandidates.map((cand) => {
                  const isStudentCand = 'firstName' in cand;
                  const labelName = isStudentCand
                    ? `${cand.lastName} ${cand.firstName}`
                    : cand.name;
                  const ident = isStudentCand ? cand.regNumber : cand.staffCode;
                  const group = isStudentCand
                    ? `${cand.classArm.label} (${cand.isBoarder ? 'Boarder' : 'Day'})`
                    : cand.department?.name || cand.jobTitle || cand.staffType;
                  const activeFlag = isStudentCand ? cand.status === 'ACTIVE' : cand.active;

                  return (
                    <tr
                      key={cand.id}
                      className="hover:bg-slate-50 dark:hover:bg-slate-800/40"
                    >
                      <td className="p-2.5">
                        <input
                          type="checkbox"
                          checked={effectiveSelectedSet.has(cand.id)}
                          onChange={() => toggleOne(cand.id)}
                        />
                      </td>
                      <td className="p-2.5 font-semibold text-slate-900 dark:text-white">
                        {labelName}
                        {!activeFlag && (
                          <span className="ml-2 px-1.5 py-0.5 rounded bg-red-100 text-red-700 text-[10px]">
                            Inactive
                          </span>
                        )}
                      </td>
                      <td className="p-2.5 font-mono text-[11px]">{ident}</td>
                      <td className="p-2.5 text-slate-600 dark:text-slate-300">{group}</td>
                      <td className="p-2.5">
                        {cand.hasPhoto ? (
                          <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
                            Available
                          </span>
                        ) : (
                          <span className="text-amber-700 dark:text-amber-300 font-semibold">
                            Missing Photo
                          </span>
                        )}
                      </td>
                      <td className="p-2.5">
                        {cand.hasActiveCard ? (
                          <span className="font-mono text-[11px] text-blue-700 dark:text-blue-300">
                            Active ({cand.activeCardNumber})
                          </span>
                        ) : (
                          <span className="text-slate-400">None</span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2">
          <button
            type="button"
            disabled={busy || effectiveSelectedSet.size === 0}
            onClick={() => void handleBulkGenerate()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-600 disabled:opacity-50 text-white text-xs font-semibold"
          >
            <CheckCircle2 className="h-3.5 w-3.5" />
            {busy
              ? 'Generating Batch...'
              : `Generate Cards for Selected (${effectiveSelectedSet.size})`}
          </button>
        </div>

        {/* Batch Result Report */}
        {latestReport && (
          <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/40 space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-bold text-slate-900 dark:text-white">
                Batch Generation Summary Report
              </div>
              {latestReport.createdCardIds.length > 0 && (
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => onDownloadBatchIds(latestReport.createdCardIds)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 font-semibold"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Download Batch Printable
                  </button>
                  <button
                    type="button"
                    onClick={() => onPrintBatchIds(latestReport.createdCardIds)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-pearl-800 text-white font-semibold"
                  >
                    <Printer className="h-3.5 w-3.5" />
                    Print Generated ({latestReport.createdCardIds.length})
                  </button>
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              <div className="p-2 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
                Generated: <strong className="text-emerald-700">{latestReport.report.generatedCount}</strong>
              </div>
              <div className="p-2 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
                Skipped: <strong>{latestReport.report.skippedCount}</strong>
              </div>
              <div className="p-2 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
                Missing Photos: <strong className="text-amber-700">{latestReport.report.missingPhotoCount}</strong>
              </div>
              <div className="p-2 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
                Missing Info: <strong className="text-red-700">{latestReport.report.missingInfoCount}</strong>
              </div>
              <div className="p-2 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
                Errors: <strong>{latestReport.report.errorCount}</strong>
              </div>
            </div>

            <div className="max-h-48 overflow-auto border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900">
              <table className="w-full text-left text-[11px]">
                <thead className="bg-slate-100 dark:bg-slate-800">
                  <tr>
                    <th className="p-2">Person</th>
                    <th className="p-2">Outcome</th>
                    <th className="p-2">Card No.</th>
                    <th className="p-2">Details &amp; Warnings</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {latestReport.report.report.map((row) => (
                    <tr key={row.holderId}>
                      <td className="p-2 font-medium">{row.holderName} ({row.identifier})</td>
                      <td className="p-2 font-bold">{row.outcome}</td>
                      <td className="p-2 font-mono">{row.cardNumber || '—'}</td>
                      <td className="p-2 text-slate-600 dark:text-slate-300">
                        {row.reason}
                        {row.warnings.length > 0 ? ` • ${row.warnings.join('; ')}` : ''}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
