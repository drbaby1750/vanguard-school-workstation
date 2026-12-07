'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  Download,
  Eye,
  GraduationCap,
  History,
  ImagePlus,
  Layers,
  LayoutDashboard,
  Palette,
  PlusCircle,
  Printer,
  QrCode,
  RefreshCw,
  Search,
  Settings,
  Trash2,
  Users,
  X,
  ArrowRight,
} from 'lucide-react';
import { downloadCsvFile, toCsv } from '@/lib/csv-utils';
import {
  formatDisplayDate,
  formatDisplayDateTime,
  getRoleDisplayLabel,
  getStatusLabel,
  pluralise,
} from '@/lib/ui-badges';
import { downloadPrintableIdCardsHtml } from '@/lib/id-card-print';
import { parseClassFromArmLabel, type IdCardTemplateView } from '@/lib/id-card-constants';
import {
  getIdCardStatusBadgeClass,
  IdCardVisual,
  type IdCardRecordView,
} from '@/components/id-cards/IdCardVisual';
import {
  IdCardTemplateEditor,
  type IdCardAuthoritySealsConfig,
} from '@/components/id-cards/IdCardTemplateEditor';
import {
  IdCardBulkGenerator,
  type BatchSummaryReport,
  type GeneratorStaffOption,
  type GeneratorStudentOption,
} from '@/components/id-cards/IdCardBulkGenerator';
import {
  IdCardInspectModal,
  type CardLifecycleAction,
} from '@/components/id-cards/IdCardInspectModal';
import { QrVerifierWidget } from '@/components/id-cards/QrVerifierWidget';

type IdSection =
  | 'OVERVIEW'
  | 'STUDENTS'
  | 'STAFF'
  | 'GENERATE'
  | 'TEMPLATES'
  | 'ISSUED'
  | 'DEACTIVATED'
  | 'HISTORY'
  | 'SETTINGS'
  | 'VERIFY';

interface HistoryEventRow {
  id: string;
  cardId: string;
  cardNumber: string;
  holderType: string;
  holderName: string;
  eventType: string;
  reason: string | null;
  actorName: string;
  createdAt: string;
}

interface BatchHistoryRow extends BatchSummaryReport {
  holderType: string;
  sessionId: string | null;
  filterSummary: string | null;
  createdBy: { id: string; name: string };
  createdAt: string;
}

interface SchoolConfigState {
  id: string;
  name: string;
  officialSchoolName?: string;
  code: string;
  address: string;
  hasLogo: boolean;
  logoUrl: string | null;
  idCardDefaultValidityDays: number;
  autoDeactivateCardsOnExit: boolean;
}

const NAV_TABS: Array<{
  key: IdSection;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { key: 'OVERVIEW', label: 'Overview', icon: LayoutDashboard },
  { key: 'STUDENTS', label: 'Student ID Cards', icon: GraduationCap },
  { key: 'STAFF', label: 'Staff ID Cards', icon: Users },
  { key: 'GENERATE', label: 'Generate Cards', icon: PlusCircle },
  { key: 'TEMPLATES', label: 'Card Templates', icon: Palette },
  { key: 'ISSUED', label: 'Issued Cards', icon: CheckCircle2 },
  { key: 'DEACTIVATED', label: 'Deactivated Cards', icon: Archive },
  { key: 'HISTORY', label: 'Generation History', icon: History },
  { key: 'SETTINGS', label: 'Settings', icon: Settings },
  { key: 'VERIFY', label: 'QR Scanner', icon: QrCode },
];

export function IdCardManager() {
  const [activeTab, setActiveTab] = useState<IdSection>('OVERVIEW');
  const [school, setSchool] = useState<SchoolConfigState | null>(null);
  const [cards, setCards] = useState<IdCardRecordView[]>([]);
  const [templates, setTemplates] = useState<IdCardTemplateView[]>([]);
  const [authoritySeals, setAuthoritySeals] = useState<IdCardAuthoritySealsConfig | null>(null);
  const [batches, setBatches] = useState<BatchHistoryRow[]>([]);
  const [historyEvents, setHistoryEvents] = useState<HistoryEventRow[]>([]);
  const [sessions, setSessions] = useState<Array<{ id: string; label: string }>>([]);
  const [students, setStudents] = useState<GeneratorStudentOption[]>([]);
  const [staffMembers, setStaffMembers] = useState<GeneratorStaffOption[]>([]);
  const [classArms, setClassArms] = useState<
    Array<{ id: string; label?: string; classPrefix?: string }>
  >([]);
  const [departments, setDepartments] = useState<Array<{ id: string; name?: string }>>([]);

  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Filters shared cleanly across card registry tabs
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [classPrefixFilter, setClassPrefixFilter] = useState('');
  const [classArmFilter, setClassArmFilter] = useState('');
  const [sessionFilter, setSessionFilter] = useState('');
  const [studentCategoryFilter, setStudentCategoryFilter] = useState<'ALL' | 'DAY' | 'BOARDER'>('ALL');
  const [departmentFilter, setDepartmentFilter] = useState('');
  const [staffTypeFilter, setStaffTypeFilter] = useState('');

  // Print & Modal state
  const [inspectedCardId, setInspectedCardId] = useState<string | null>(null);
  const [printCardsQueue, setPrintCardsQueue] = useState<IdCardRecordView[] | null>(null);
  const [selectedPrintIds, setSelectedPrintIds] = useState<string[]>([]);
  const [selectedBatchModal, setSelectedBatchModal] = useState<BatchHistoryRow | null>(null);
  const [cardActionModal, setCardActionModal] = useState<{
    cardId: string;
    action: 'REVOKE' | 'SUSPEND' | 'REPLACE';
    reason: string;
  } | null>(null);

  // Settings form state
  const [validityDaysInput, setValidityDaysInput] = useState('365');
  const [autoDeactivateInput, setAutoDeactivateInput] = useState(true);
  const [soonThresholdMs] = useState(() => Date.now() + 30 * 86400000);

  const applyPayload = useCallback(
    (data: {
      school?: SchoolConfigState | null;
      cards?: IdCardRecordView[];
      templates?: IdCardTemplateView[];
      authoritySeals?: IdCardAuthoritySealsConfig | null;
      batches?: BatchHistoryRow[];
      historyEvents?: HistoryEventRow[];
      sessions?: Array<{ id: string; label: string }>;
      students?: GeneratorStudentOption[];
      staff?: GeneratorStaffOption[];
      classArms?: Array<{ id: string; label?: string; classPrefix?: string }>;
      departments?: Array<{ id: string; name?: string }>;
    }) => {
      if (data.school) {
        setSchool(data.school);
        setValidityDaysInput(String(data.school.idCardDefaultValidityDays ?? 365));
        setAutoDeactivateInput(Boolean(data.school.autoDeactivateCardsOnExit));
      }
      setCards(data.cards ?? []);
      setTemplates(data.templates ?? []);
      setAuthoritySeals(data.authoritySeals ?? null);
      setBatches(data.batches ?? []);
      setHistoryEvents(data.historyEvents ?? []);
      setSessions(data.sessions ?? []);
      setStudents(data.students ?? []);
      setStaffMembers(data.staff ?? []);
      setClassArms(data.classArms ?? []);
      setDepartments(data.departments ?? []);
    },
    []
  );

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/id-cards', { cache: 'no-store' });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data) {
        setError(data?.error || 'Could not load ID cards.');
      } else {
        applyPayload(data);
      }
    } catch {
      setError('Network error while loading ID card records.');
    } finally {
      setLoading(false);
    }
  }, [applyPayload]);

  useEffect(() => {
    let active = true;
    fetch('/api/id-cards', { cache: 'no-store' })
      .then(async (res) => {
        const data = await res.json().catch(() => null);
        if (!active) return;
        if (!res.ok || !data) {
          setError(data?.error || 'Could not load ID cards.');
        } else {
          applyPayload(data);
        }
        setLoading(false);
      })
      .catch(() => {
        if (active) {
          setError('Network error while loading ID card records.');
          setLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, [applyPayload]);

  const classPrefixes = useMemo(
    () =>
      Array.from(
        new Set(classArms.map((a) => a.classPrefix).filter((x): x is string => Boolean(x)))
      ),
    [classArms]
  );

  const inspectedCard = useMemo(
    () => cards.find((c) => c.id === inspectedCardId) ?? null,
    [cards, inspectedCardId]
  );

  const stats = useMemo(() => {
    const active = cards.filter((c) => c.status === 'ACTIVE');
    const generatedOrDraft = cards.filter((c) => c.status === 'GENERATED' || c.status === 'DRAFT');
    const deactivated = cards.filter((c) =>
      ['SUSPENDED', 'REVOKED', 'REPLACED', 'EXPIRED'].includes(c.status)
    );
    const expiringSoon = active.filter((c) => new Date(c.expiresAt).getTime() <= soonThresholdMs);
    const inactiveHolderCards = cards.filter(
      (c) =>
        ['ACTIVE', 'GENERATED', 'DRAFT'].includes(c.status) &&
        ((c.holderType === 'STUDENT' && c.student?.status !== 'ACTIVE') ||
          (c.holderType === 'STAFF' && c.staff && !c.staff.active))
    );
    return {
      total: cards.length,
      activeCount: active.length,
      studentActive: active.filter((c) => c.holderType === 'STUDENT').length,
      staffActive: active.filter((c) => c.holderType === 'STAFF').length,
      pendingCount: generatedOrDraft.length,
      deactivatedCount: deactivated.length,
      expiringSoonCount: expiringSoon.length,
      inactiveHolderCards,
    };
  }, [cards, soonThresholdMs]);

  const matchesSearch = useCallback(
    (c: IdCardRecordView) => {
      const q = search.trim().toLowerCase();
      if (!q) return true;
      const haystack = [
        c.cardNumber,
        c.student?.firstName,
        c.student?.lastName,
        c.student?.regNumber,
        c.student?.classArm.label,
        c.staff?.name,
        c.staff?.email,
        c.staff?.staffCode,
        c.staff?.jobTitle,
        c.staff?.department?.name,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    },
    [search]
  );

  const studentCardsList = useMemo(
    () =>
      cards.filter((c) => {
        if (c.holderType !== 'STUDENT') return false;
        if (statusFilter && c.status !== statusFilter) return false;
        if (classPrefixFilter && c.student) {
          if (parseClassFromArmLabel(c.student.classArm.label) !== classPrefixFilter) return false;
        }
        if (classArmFilter && c.student?.classArmId !== classArmFilter) return false;
        if (sessionFilter && c.sessionId !== sessionFilter) return false;
        if (studentCategoryFilter === 'DAY' && c.student?.isBoarder) return false;
        if (studentCategoryFilter === 'BOARDER' && !c.student?.isBoarder) return false;
        return matchesSearch(c);
      }),
    [
      cards,
      statusFilter,
      classPrefixFilter,
      classArmFilter,
      sessionFilter,
      studentCategoryFilter,
      matchesSearch,
    ]
  );

  const staffCardsList = useMemo(
    () =>
      cards.filter((c) => {
        if (c.holderType !== 'STAFF') return false;
        if (statusFilter && c.status !== statusFilter) return false;
        if (departmentFilter && c.staff?.departmentId !== departmentFilter) return false;
        if (staffTypeFilter && c.staff?.staffType !== staffTypeFilter) return false;
        return matchesSearch(c);
      }),
    [cards, statusFilter, departmentFilter, staffTypeFilter, matchesSearch]
  );

  const issuedCardsList = useMemo(
    () =>
      cards.filter(
        (c) => (c.status === 'ACTIVE' || c.status === 'GENERATED') && matchesSearch(c)
      ),
    [cards, matchesSearch]
  );

  const deactivatedCardsList = useMemo(
    () =>
      cards.filter((c) => {
        if (!['SUSPENDED', 'REVOKED', 'REPLACED', 'EXPIRED'].includes(c.status)) return false;
        if (statusFilter && c.status !== statusFilter) return false;
        return matchesSearch(c);
      }),
    [cards, statusFilter, matchesSearch]
  );

  const handleCardAction = async (cardId: string, action: CardLifecycleAction) => {
    if (action === 'REVOKE') {
      setCardActionModal({ cardId, action, reason: 'Lost, damaged, or left school' });
      return;
    }
    if (action === 'SUSPEND') {
      setCardActionModal({ cardId, action, reason: 'Temporary administrative hold' });
      return;
    }
    if (action === 'REPLACE') {
      setCardActionModal({ cardId, action, reason: 'Lost or physically damaged ID card' });
      return;
    }
    await executeCardAction(cardId, action);
  };

  const submitCardActionModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cardActionModal) return;
    const defaultReasons: Record<'REVOKE' | 'SUSPEND' | 'REPLACE', string> = {
      REVOKE: 'Revoked by school administration',
      SUSPEND: 'Suspended by school administration',
      REPLACE: 'Replacement ID card issued',
    };
    const finalReason = cardActionModal.reason.trim() || defaultReasons[cardActionModal.action];
    const target = cardActionModal;
    setCardActionModal(null);
    await executeCardAction(target.cardId, target.action, finalReason);
  };

  const executeCardAction = async (
    cardId: string,
    action: CardLifecycleAction,
    reason?: string
  ) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(`/api/id-cards/${cardId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, reason }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(data?.error || 'Could not update ID card.');
      } else {
        setNotice(
          action === 'REPLACE'
            ? `Replaced with new card ${data.idCard?.cardNumber ?? ''}. Previous card permanently disabled.`
            : `Updated ID card (${action.toLowerCase()}).`
        );
        await loadData();
        if (action === 'REPLACE' && data.idCard?.id) {
          setInspectedCardId(data.idCard.id);
        }
      }
    } catch {
      setError('Network error while updating ID card.');
    } finally {
      setBusy(false);
    }
  };

  const handlePhotoUpload = async (cardId: string, file: File) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const fd = new FormData();
      fd.append('photo', file);
      const res = await fetch(`/api/id-cards/${cardId}/photo`, { method: 'POST', body: fd });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(data?.error || 'Could not upload portrait photo.');
      } else {
        setNotice('Portrait photo saved.');
        await loadData();
      }
    } catch {
      setError('Network error while uploading portrait.');
    } finally {
      setBusy(false);
    }
  };

  const handleRemovePhoto = async (cardId: string) => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/id-cards/${cardId}/photo`, { method: 'DELETE' });
      if (res.ok) {
        setNotice('Portrait photo removed.');
        await loadData();
      }
    } catch {
      setError('Network error removing photo.');
    } finally {
      setBusy(false);
    }
  };

  const handleLogoUpload = async (file: File) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const fd = new FormData();
      fd.append('logo', file);
      const res = await fetch('/api/school/logo', { method: 'POST', body: fd });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(data?.error || 'Could not upload school logo.');
      } else {
        setNotice('School logo updated cleanly.');
        await loadData();
      }
    } catch {
      setError('Network error uploading school logo.');
    } finally {
      setBusy(false);
    }
  };

  const handleRemoveLogo = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/school/logo', { method: 'DELETE' });
      if (res.ok) {
        setNotice('School logo removed.');
        await loadData();
      }
    } catch {
      setError('Network error removing school logo.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch('/api/id-cards/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          idCardDefaultValidityDays: Number(validityDaysInput),
          autoDeactivateCardsOnExit: autoDeactivateInput,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(data?.error || 'Could not save ID card settings.');
      } else {
        setNotice('ID Card module settings saved.');
        await loadData();
      }
    } catch {
      setError('Network error saving settings.');
    } finally {
      setBusy(false);
    }
  };

  const recordPrintsAndOpen = async (targetCards: IdCardRecordView[]) => {
    if (targetCards.length === 0) return;
    if (targetCards.length <= 15) {
      void Promise.all(
        targetCards.map((c) =>
          fetch(`/api/id-cards/${c.id}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'RECORD_PRINT' }),
          }).catch(() => undefined)
        )
      );
    }
    setPrintCardsQueue(targetCards);
    window.setTimeout(() => {
      window.print();
    }, 150);
  };

  const handleDownloadCards = async (targetCards: IdCardRecordView[]) => {
    if (targetCards.length === 0) return;
    setBusy(true);
    try {
      await downloadPrintableIdCardsHtml({
        cards: targetCards,
        schoolName:
          school?.officialSchoolName ??
          school?.name ??
          'PEARLVILLE SECONDARY SCHOOL',
        schoolCode: school?.code ?? 'VSW',
        schoolAddress: school?.address,
        schoolLogoUrl: school?.logoUrl,
        templates,
        fallbackSeals: authoritySeals ?? undefined,
        filename: `id-cards-printable-${new Date().toISOString().slice(0, 10)}.html`,
      });
      if (targetCards.length === 1) {
        await fetch(`/api/id-cards/${targetCards[0].id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'RECORD_PRINT', reason: 'Downloaded printable card HTML' }),
        }).catch(() => undefined);
      }
      setNotice(`Downloaded printable CR80 card sheet (${pluralise(targetCards.length, 'card')}).`);
    } finally {
      setBusy(false);
    }
  };

  const exportCsv = (subset: IdCardRecordView[], label: string) => {
    const csv = toCsv(
      [
        'Card Number',
        'Holder Type',
        'Full Name',
        'Reg No / Staff ID',
        'Class / Department',
        'Academic Session',
        'Status',
        'Issued At',
        'Expires At',
        'Scans',
      ],
      subset.map((c) => [
        c.cardNumber,
        c.holderType,
        c.holderType === 'STUDENT' && c.student
          ? `${c.student.firstName} ${c.student.lastName}`
          : c.staff?.name ?? '',
        c.holderType === 'STUDENT' && c.student
          ? c.student.regNumber
          : c.staff?.staffCode || c.cardNumber,
        c.holderType === 'STUDENT' && c.student
          ? c.student.classArm.label
          : c.staff?.department?.name || c.staff?.staffType || '',
        c.session?.label ?? '',
        c.status,
        c.issuedAt.slice(0, 10),
        c.expiresAt.slice(0, 10),
        c.verificationCount,
      ])
    );
    downloadCsvFile(`id-cards-${label}-${new Date().toISOString().slice(0, 10)}.csv`, csv);
  };

  // Dedicated Print Sheet View
  if (printCardsQueue) {
    return (
      <div className="space-y-6">
        <div className="no-print flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">
            Print preview: {pluralise(printCardsQueue.length, 'ID card')} &bull; Standard CR80 double-sided sheets
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <button
              type="button"
              onClick={() => void handleDownloadCards(printCardsQueue)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold"
            >
              <Download className="h-3.5 w-3.5" />
              Download Printable HTML
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-pearl-800 text-white font-semibold"
            >
              <Printer className="h-3.5 w-3.5" />
              Print Now
            </button>
            <button
              type="button"
              onClick={() => setPrintCardsQueue(null)}
              className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold"
            >
              Close Print Preview
            </button>
          </div>
        </div>

        <div className="space-y-6">
          {printCardsQueue.map((c) => {
            const tpl =
              (c.templateId ? templates.find((t) => t.id === c.templateId) : undefined) ??
              templates.find((t) => t.holderType === c.holderType && t.isDefault) ??
              null;
            return (
              <IdCardVisual
                key={c.id}
                card={c}
                schoolName={
                  school?.officialSchoolName ??
                  school?.name ??
                  'PEARLVILLE SECONDARY SCHOOL'
                }
                schoolCode={school?.code ?? 'VSW'}
                schoolAddress={school?.address}
                schoolLogoUrl={school?.logoUrl}
                template={tpl}
                fallbackAuthoritySeal={
                  (tpl?.id ? authoritySeals?.templateSeals?.[tpl.id] : null) ??
                  (c.holderType === 'STAFF'
                    ? authoritySeals?.defaultStaffSeal
                    : authoritySeals?.defaultStudentSeal) ??
                  null
                }
              />
            );
          })}
        </div>
      </div>
    );
  }

  const renderCardsTable = (
    rows: IdCardRecordView[],
    exportLabel: string,
    selectableForPrint = false
  ) => {
    const selectedSet = new Set(selectedPrintIds);
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="font-semibold text-slate-700 dark:text-slate-200">
            Showing {pluralise(rows.length, 'record')}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {selectableForPrint && selectedSet.size > 0 && (
              <>
                <button
                  type="button"
                  onClick={() =>
                    void handleDownloadCards(rows.filter((r) => selectedSet.has(r.id)))
                  }
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download Selected ({selectedSet.size})
                </button>
                <button
                  type="button"
                  onClick={() =>
                    void recordPrintsAndOpen(rows.filter((r) => selectedSet.has(r.id)))
                  }
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-pearl-800 text-white font-semibold"
                >
                  <Printer className="h-3.5 w-3.5" />
                  Print Selected ({selectedSet.size})
                </button>
              </>
            )}
            <button
              type="button"
              disabled={rows.length === 0}
              onClick={() => void handleDownloadCards(rows)}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 disabled:opacity-50 font-semibold"
            >
              <Download className="h-3.5 w-3.5" />
              Download Sheet
            </button>
            <button
              type="button"
              disabled={rows.length === 0}
              onClick={() => void recordPrintsAndOpen(rows)}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-700 text-white disabled:opacity-50 font-semibold"
            >
              <Printer className="h-3.5 w-3.5" />
              Print All Visible
            </button>
            <button
              type="button"
              onClick={() => exportCsv(rows, exportLabel)}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold"
            >
              Export CSV
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300">
              <tr>
                {selectableForPrint && (
                  <th className="p-3 w-8">
                    <input
                      type="checkbox"
                      checked={rows.length > 0 && rows.every((r) => selectedSet.has(r.id))}
                      onChange={() => {
                        if (rows.length > 0 && rows.every((r) => selectedSet.has(r.id))) {
                          setSelectedPrintIds([]);
                        } else {
                          setSelectedPrintIds(rows.map((r) => r.id));
                        }
                      }}
                    />
                  </th>
                )}
                <th className="p-3">Card No.</th>
                <th className="p-3">Holder</th>
                <th className="p-3">Class / Department &amp; ID</th>
                <th className="p-3">Portrait</th>
                <th className="p-3">Status</th>
                <th className="p-3">Validity</th>
                <th className="p-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {loading ? (
                <tr>
                  <td colSpan={selectableForPrint ? 8 : 7} className="p-8 text-center text-slate-500">
                    Loading ID cards...
                  </td>
                </tr>
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={selectableForPrint ? 8 : 7} className="p-8 text-center text-slate-500">
                    No ID cards match current filters.
                  </td>
                </tr>
              ) : (
                rows.map((card) => {
                  const isStudent = card.holderType === 'STUDENT';
                  const name =
                    isStudent && card.student
                      ? `${card.student.firstName} ${card.student.lastName}`
                      : card.staff?.name ?? 'Unknown';
                  const idCode =
                    isStudent && card.student
                      ? card.student.regNumber
                      : card.staff?.staffCode || card.cardNumber;
                  const meta =
                    isStudent && card.student
                      ? `${card.student.classArm.label}${card.session?.label ? ` • ${card.session.label}` : ''} • ${card.student.isBoarder ? 'Boarder' : 'Day'}`
                      : `${card.staff?.jobTitle || (card.staff?.role ? getRoleDisplayLabel(card.staff.role) : '')} • ${card.staff?.department?.name || (card.staff?.staffType ? getStatusLabel(card.staff.staffType) : '')}`;
                  const inactiveHolder =
                    (isStudent && card.student?.status !== 'ACTIVE') ||
                    (!isStudent && card.staff && !card.staff.active);

                  return (
                    <tr
                      key={card.id}
                      className="hover:bg-slate-50 dark:hover:bg-slate-800/40"
                    >
                      {selectableForPrint && (
                        <td className="p-3">
                          <input
                            type="checkbox"
                            checked={selectedSet.has(card.id)}
                            onChange={() =>
                              setSelectedPrintIds((prev) =>
                                prev.includes(card.id)
                                  ? prev.filter((x) => x !== card.id)
                                  : [...prev, card.id]
                              )
                            }
                          />
                        </td>
                      )}
                      <td className="p-3 font-mono font-semibold whitespace-nowrap">
                        {card.cardNumber}
                      </td>
                      <td className="p-3">
                        <div className="font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                          <span>{name}</span>
                          {inactiveHolder && (
                            <span className="px-1.5 py-0.5 rounded bg-red-100 text-red-700 text-[10px]">
                              Holder Inactive
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] font-mono text-slate-500">{idCode}</div>
                      </td>
                      <td className="p-3 text-slate-600 dark:text-slate-300">{meta}</td>
                      <td className="p-3">
                        {card.photoUrl ? (
                          <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
                            Uploaded
                          </span>
                        ) : (
                          <span className="text-amber-700 dark:text-amber-300 font-semibold">
                            Placeholder
                          </span>
                        )}
                      </td>
                      <td className="p-3">
                        <span
                          className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-bold border ${getIdCardStatusBadgeClass(
                            card.status
                          )}`}
                        >
                          {getStatusLabel(card.status)}
                        </span>
                      </td>
                      <td className="p-3 whitespace-nowrap text-[11px] text-slate-600 dark:text-slate-300">
                        <div>Issued: {formatDisplayDate(card.issuedAt)}</div>
                        <div>Expires: {formatDisplayDate(card.expiresAt)}</div>
                      </td>
                      <td className="p-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setInspectedCardId(card.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
                          >
                            <Eye className="h-3 w-3" />
                            Manage
                          </button>
                          <button
                            type="button"
                            onClick={() => void recordPrintsAndOpen([card])}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-pearl-800 text-white font-semibold"
                          >
                            <Printer className="h-3 w-3" />
                            Print
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {/* Navigation Sub-Header */}
      <div className="no-print bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1">
          {NAV_TABS.map(({ key, label, icon: Icon }) => (
            <button
              key={key}
              type="button"
              onClick={() => {
                setActiveTab(key);
                setStatusFilter('');
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold transition-colors ${
                activeTab === key
                  ? 'bg-pearl-800 text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => void loadData()}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {error && (
        <div className="no-print p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300 font-medium">
          {error}
        </div>
      )}
      {notice && (
        <div className="no-print p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-800 dark:text-emerald-200 font-medium">
          {notice}
        </div>
      )}

      {/* 1. OVERVIEW */}
      {activeTab === 'OVERVIEW' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
              <div className="text-[11px] font-semibold text-slate-500">Active Total</div>
              <div className="mt-1 text-2xl font-bold text-slate-900 dark:text-white">
                {stats.activeCount}
              </div>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
              <div className="text-[11px] font-semibold text-slate-500">Active Student Cards</div>
              <div className="mt-1 text-2xl font-bold text-pearl-800 dark:text-pearl-300">
                {stats.studentActive}
              </div>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
              <div className="text-[11px] font-semibold text-slate-500">Active Staff Cards</div>
              <div className="mt-1 text-2xl font-bold text-emerald-700 dark:text-emerald-400">
                {stats.staffActive}
              </div>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
              <div className="text-[11px] font-semibold text-slate-500">Draft / Generated</div>
              <div className="mt-1 text-2xl font-bold text-sky-700 dark:text-sky-400">
                {stats.pendingCount}
              </div>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
              <div className="text-[11px] font-semibold text-slate-500">Expiring &le; 30d</div>
              <div className="mt-1 text-2xl font-bold text-amber-700 dark:text-amber-400">
                {stats.expiringSoonCount}
              </div>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
              <div className="text-[11px] font-semibold text-slate-500">Deactivated / Replaced</div>
              <div className="mt-1 text-2xl font-bold text-slate-700 dark:text-slate-300">
                {stats.deactivatedCount}
              </div>
            </div>
          </div>

          {stats.inactiveHolderCards.length > 0 && (
            <div className="p-4 rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2 text-red-800 dark:text-red-200 font-semibold">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                {pluralise(stats.inactiveHolderCards.length, 'active or generated card')} belong to inactive or withdrawn holders.
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  const first = stats.inactiveHolderCards[0];
                  if (first) setInspectedCardId(first.id);
                }}
                className="px-3 py-1.5 rounded-lg bg-red-700 text-white font-semibold"
              >
                Inspect &amp; Revoke
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3 text-xs">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Operational Quick Actions
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setActiveTab('GENERATE')}
                  className="p-3 rounded-lg border border-slate-200 dark:border-slate-700 text-left hover:bg-slate-50 dark:hover:bg-slate-800 font-semibold flex items-center justify-between gap-2"
                >
                  <span>Generate single or bulk cards</span>
                  <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('TEMPLATES')}
                  className="p-3 rounded-lg border border-slate-200 dark:border-slate-700 text-left hover:bg-slate-50 dark:hover:bg-slate-800 font-semibold flex items-center justify-between gap-2"
                >
                  <span>Customise card templates</span>
                  <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('VERIFY')}
                  className="p-3 rounded-lg border border-slate-200 dark:border-slate-700 text-left hover:bg-slate-50 dark:hover:bg-slate-800 font-semibold flex items-center justify-between gap-2"
                >
                  <span>Scan and verify QR code</span>
                  <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
                </button>
                <Link
                  href="/dashboard/verify-id"
                  className="p-3 rounded-lg border border-slate-200 dark:border-slate-700 text-left hover:bg-slate-50 dark:hover:bg-slate-800 font-semibold flex items-center justify-between gap-2"
                >
                  <span>Open gate scanner</span>
                  <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
                </Link>
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Recent generation runs
                </h3>
                <button
                  type="button"
                  onClick={() => setActiveTab('HISTORY')}
                  className="text-pearl-700 dark:text-pearl-300 font-semibold"
                >
                  View all
                </button>
              </div>
              {batches.length === 0 ? (
                <div className="text-slate-500 py-4">No bulk generation batches run yet.</div>
              ) : (
                <div className="space-y-2">
                  {batches.slice(0, 4).map((b) => (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => setSelectedBatchModal(b)}
                      className="w-full p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-left flex items-center justify-between hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      <div>
                        <div className="font-semibold">
                          {getStatusLabel(b.holderType)} batch ({b.generatedCount} generated,{' '}
                          {b.skippedCount} skipped)
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {formatDisplayDateTime(b.createdAt)} &bull; {b.createdBy.name}
                        </div>
                      </div>
                      <span className="inline-flex items-center gap-1 text-pearl-700 font-semibold">
                        Report <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 2. STUDENT ID CARDS */}
      {activeTab === 'STUDENTS' && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 text-xs">
            <div className="relative lg:col-span-2">
              <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" aria-hidden="true" />
              <input
                type="search"
                aria-label="Search student ID cards"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search student name, reg no, card no..."
                className="w-full pl-8 pr-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
              />
            </div>
            <select
              aria-label="Filter student cards by class level"
              value={classPrefixFilter}
              onChange={(e) => setClassPrefixFilter(e.target.value)}
              className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
            >
              <option value="">All classes</option>
              {classPrefixes.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
            <select
              aria-label="Filter student cards by class arm"
              value={classArmFilter}
              onChange={(e) => setClassArmFilter(e.target.value)}
              className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
            >
              <option value="">All class arms</option>
              {classArms.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.label}
                </option>
              ))}
            </select>
            <select
              aria-label="Filter student cards by academic session"
              value={sessionFilter}
              onChange={(e) => setSessionFilter(e.target.value)}
              className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
            >
              <option value="">All sessions</option>
              {sessions.map((sess) => (
                <option key={sess.id} value={sess.id}>
                  {sess.label}
                </option>
              ))}
            </select>
            <div className="grid grid-cols-2 gap-2">
              <select
                aria-label="Filter by day or boarder status"
                value={studentCategoryFilter}
                onChange={(e) =>
                  setStudentCategoryFilter(e.target.value as 'ALL' | 'DAY' | 'BOARDER')
                }
                className="px-2 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
              >
                <option value="ALL">Day and boarder</option>
                <option value="DAY">Day</option>
                <option value="BOARDER">Boarder</option>
              </select>
              <select
                aria-label="Filter student cards by status"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="px-2 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
              >
                <option value="">All status</option>
                <option value="ACTIVE">Active</option>
                <option value="GENERATED">Generated</option>
                <option value="DRAFT">Draft</option>
                <option value="SUSPENDED">Suspended</option>
                <option value="EXPIRED">Expired</option>
                <option value="REVOKED">Revoked</option>
                <option value="REPLACED">Replaced</option>
              </select>
            </div>
          </div>
          {renderCardsTable(studentCardsList, 'students', true)}
        </div>
      )}

      {/* 3. STAFF ID CARDS */}
      {activeTab === 'STAFF' && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 text-xs">
            <div className="relative lg:col-span-2">
              <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" aria-hidden="true" />
              <input
                type="search"
                aria-label="Search staff ID cards"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search staff name, staff ID, job title..."
                className="w-full pl-8 pr-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
              />
            </div>
            <select
              aria-label="Filter staff cards by department"
              value={departmentFilter}
              onChange={(e) => setDepartmentFilter(e.target.value)}
              className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
            >
              <option value="">All departments</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
            <select
              aria-label="Filter staff cards by staff type"
              value={staffTypeFilter}
              onChange={(e) => setStaffTypeFilter(e.target.value)}
              className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
            >
              <option value="">All staff types</option>
              <option value="TEACHING">Teaching staff</option>
              <option value="NON_TEACHING">Non-teaching staff</option>
              <option value="ADMINISTRATION">Administration</option>
            </select>
            <select
              aria-label="Filter staff cards by status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
            >
              <option value="">All status</option>
              <option value="ACTIVE">Active</option>
              <option value="GENERATED">Generated</option>
              <option value="DRAFT">Draft</option>
              <option value="SUSPENDED">Suspended</option>
              <option value="EXPIRED">Expired</option>
              <option value="REVOKED">Revoked</option>
              <option value="REPLACED">Replaced</option>
            </select>
          </div>
          {renderCardsTable(staffCardsList, 'staff', true)}
        </div>
      )}

      {/* 4. GENERATE CARDS */}
      {activeTab === 'GENERATE' && (
        <IdCardBulkGenerator
          students={students}
          staffMembers={staffMembers}
          classArms={classArms}
          departments={departments}
          sessions={sessions}
          templates={templates}
          schoolName={
            school?.officialSchoolName ??
            school?.name ??
            'PEARLVILLE SECONDARY SCHOOL'
          }
          schoolCode={school?.code ?? 'VSW'}
          schoolAddress={school?.address}
          schoolLogoUrl={school?.logoUrl}
          defaultValidityDays={school?.idCardDefaultValidityDays ?? 365}
          onGenerated={loadData}
          onInspectNewCard={(cardId) => setInspectedCardId(cardId)}
          onPrintBatchIds={(ids) => {
            const set = new Set(ids);
            void recordPrintsAndOpen(cards.filter((c) => set.has(c.id)));
          }}
          onDownloadBatchIds={(ids) => {
            const set = new Set(ids);
            void handleDownloadCards(cards.filter((c) => set.has(c.id)));
          }}
        />
      )}

      {/* 5. CARD TEMPLATES */}
      {activeTab === 'TEMPLATES' && (
        <IdCardTemplateEditor
          templates={templates}
          schoolName={
            school?.officialSchoolName ??
            school?.name ??
            'PEARLVILLE SECONDARY SCHOOL'
          }
          schoolCode={school?.code ?? 'VSW'}
          schoolAddress={school?.address}
          schoolLogoUrl={school?.logoUrl}
          sampleStudentCard={cards.find((c) => c.holderType === 'STUDENT') ?? null}
          sampleStaffCard={cards.find((c) => c.holderType === 'STAFF') ?? null}
          authoritySeals={authoritySeals}
          onSaved={loadData}
        />
      )}

      {/* 6. ISSUED CARDS */}
      {activeTab === 'ISSUED' && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="relative w-full sm:w-80">
              <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" aria-hidden="true" />
              <input
                type="search"
                aria-label="Filter issued ID cards"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter issued cards by name, card number, ID..."
                className="w-full pl-8 pr-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
              />
            </div>
            <div className="text-slate-500">
              Includes <strong>active</strong> and <strong>generated</strong> cards ready for reprint or download.
            </div>
          </div>
          {renderCardsTable(issuedCardsList, 'issued', true)}
        </div>
      )}

      {/* 7. DEACTIVATED CARDS */}
      {activeTab === 'DEACTIVATED' && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-wrap items-center gap-3 text-xs">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" aria-hidden="true" />
              <input
                type="search"
                aria-label="Search deactivated ID cards"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search revoked, suspended, replaced, or expired cards..."
                className="w-full pl-8 pr-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
              />
            </div>
            <select
              aria-label="Filter deactivated cards by status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
            >
              <option value="">All deactivated states</option>
              <option value="SUSPENDED">Suspended</option>
              <option value="REVOKED">Revoked</option>
              <option value="REPLACED">Replaced</option>
              <option value="EXPIRED">Expired</option>
            </select>
          </div>
          {renderCardsTable(deactivatedCardsList, 'deactivated', false)}
        </div>
      )}

      {/* 8. CARD GENERATION HISTORY & LIFECYCLE EVENTS */}
      {activeTab === 'HISTORY' && (
        <div className="space-y-6">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs font-bold">
              <span>Bulk Generation Runs ({batches.length})</span>
              <Layers className="h-4 w-4 text-slate-400" />
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-800/70">
                  <tr>
                    <th className="p-3">Run Date</th>
                    <th className="p-3">Category &amp; Filter</th>
                    <th className="p-3">Generated</th>
                    <th className="p-3">Skipped</th>
                    <th className="p-3">Missing Photos</th>
                    <th className="p-3">Missing Info</th>
                    <th className="p-3">Actor</th>
                    <th className="p-3 text-right">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {batches.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="p-6 text-center text-slate-500">
                        No batch generation history recorded yet.
                      </td>
                    </tr>
                  ) : (
                    batches.map((b) => (
                      <tr key={b.id}>
                        <td className="p-3 whitespace-nowrap">
                          {formatDisplayDateTime(b.createdAt)}
                        </td>
                        <td className="p-3">{b.filterSummary || getStatusLabel(b.holderType)}</td>
                        <td className="p-3 font-bold text-emerald-700">{b.generatedCount}</td>
                        <td className="p-3">{b.skippedCount}</td>
                        <td className="p-3 text-amber-700">{b.missingPhotoCount}</td>
                        <td className="p-3 text-red-700">{b.missingInfoCount}</td>
                        <td className="p-3">{b.createdBy.name}</td>
                        <td className="p-3 text-right">
                          <button
                            type="button"
                            onClick={() => setSelectedBatchModal(b)}
                            className="px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold"
                          >
                            View report
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs font-bold">
              <span>Card Lifecycle Event Log ({historyEvents.length})</span>
              <History className="h-4 w-4 text-slate-400" />
            </div>
            <div className="overflow-x-auto max-h-96 overflow-y-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-800/70 sticky top-0">
                  <tr>
                    <th className="p-3">Time</th>
                    <th className="p-3">Card No.</th>
                    <th className="p-3">Holder</th>
                    <th className="p-3">Event</th>
                    <th className="p-3">Details / Reason</th>
                    <th className="p-3">Actor</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {historyEvents.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="p-6 text-center text-slate-500">
                        No lifecycle events logged yet.
                      </td>
                    </tr>
                  ) : (
                    historyEvents.map((ev) => (
                      <tr key={ev.id}>
                        <td className="p-3 whitespace-nowrap text-slate-500">
                          {formatDisplayDateTime(ev.createdAt)}
                        </td>
                        <td className="p-3 font-mono font-semibold">{ev.cardNumber}</td>
                        <td className="p-3">
                          {ev.holderName} ({getStatusLabel(ev.holderType)})
                        </td>
                        <td className="p-3 font-semibold">{getStatusLabel(ev.eventType)}</td>
                        <td className="p-3 text-slate-600 dark:text-slate-300">
                          {ev.reason || '—'}
                        </td>
                        <td className="p-3">{ev.actorName}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* 9. SETTINGS */}
      {activeTab === 'SETTINGS' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 text-xs">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              School Crest / Logo for Printed ID Cards
            </h3>
            <p className="text-slate-500">
              Upload an official PNG, JPEG, or WebP school logo stored privately in encrypted school storage. Shown on front/back card headers when enabled in templates.
            </p>
            <div className="flex items-center gap-4">
              <div className="h-20 w-20 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 flex items-center justify-center overflow-hidden">
                {school?.logoUrl ? (
                  <img
                    src={school.logoUrl}
                    alt="School logo preview"
                    className="h-full w-full object-contain p-1"
                  />
                ) : (
                  <span className="font-bold text-slate-400">{school?.code ?? 'VSW'}</span>
                )}
              </div>
              <div className="space-y-2">
                <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-pearl-800 text-white font-semibold cursor-pointer">
                  <ImagePlus className="h-3.5 w-3.5" />
                  {school?.logoUrl ? 'Replace School Logo' : 'Upload School Logo'}
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="sr-only"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void handleLogoUpload(f);
                      e.target.value = '';
                    }}
                  />
                </label>
                {school?.logoUrl && (
                  <div>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleRemoveLogo()}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-red-300 text-red-600 font-semibold"
                    >
                      <Trash2 className="h-3 w-3" />
                      Remove Logo
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>

          <form
            onSubmit={handleSaveSettings}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4"
          >
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              ID Card Defaults &amp; Deactivation Rules
            </h3>
            <div>
              <label
                htmlFor="id-card-default-validity-days"
                className="block font-semibold text-slate-600 dark:text-slate-300 mb-1"
              >
                Default card validity period (days)
              </label>
              <input
                id="id-card-default-validity-days"
                type="number"
                min={30}
                max={1825}
                required
                value={validityDaysInput}
                onChange={(e) => setValidityDaysInput(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
              />
            </div>

            <label className="flex items-start gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={autoDeactivateInput}
                onChange={(e) => setAutoDeactivateInput(e.target.checked)}
                className="mt-0.5 rounded border-slate-300"
              />
              <span>
                <strong>Auto-deactivate cards on departure/suspension</strong> — Automatically revoke or suspend ID cards whenever a student is marked Withdrawn/Graduated/Suspended or a staff account is deactivated.
              </span>
            </label>

            <button
              type="submit"
              disabled={busy}
              className="px-4 py-2 rounded-lg bg-pearl-800 hover:bg-pearl-700 disabled:opacity-50 text-white font-semibold"
            >
              {busy ? 'Saving...' : 'Save Settings'}
            </button>
          </form>
        </div>
      )}

      {/* 10. QR SCANNER TAB */}
      {activeTab === 'VERIFY' && <QrVerifierWidget />}

      {/* Inspect / Lifecycle Modal */}
      {inspectedCard && (
        <IdCardInspectModal
          card={inspectedCard}
          schoolName={
            school?.officialSchoolName ??
            school?.name ??
            'PEARLVILLE SECONDARY SCHOOL'
          }
          schoolCode={school?.code ?? 'VSW'}
          schoolAddress={school?.address}
          schoolLogoUrl={school?.logoUrl}
          templates={templates}
          fallbackAuthoritySeal={
            (inspectedCard.templateId
              ? authoritySeals?.templateSeals?.[inspectedCard.templateId]
              : null) ??
            (inspectedCard.holderType === 'STAFF'
              ? authoritySeals?.defaultStaffSeal
              : authoritySeals?.defaultStudentSeal) ??
            null
          }
          busy={busy}
          onClose={() => setInspectedCardId(null)}
          onSelectCardId={(nextId) => setInspectedCardId(nextId)}
          onAction={handleCardAction}
          onUploadPhoto={handlePhotoUpload}
          onRemovePhoto={handleRemovePhoto}
          onPrintSingle={(c) => void recordPrintsAndOpen([c])}
          onDownloadHtml={(c) => void handleDownloadCards([c])}
        />
      )}

      {/* Batch Report Drill-Down Modal */}
      {selectedBatchModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="id-batch-report-title"
          className="fixed inset-0 z-50 bg-slate-950/70 flex items-center justify-center p-4"
        >
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-3xl w-full p-5 space-y-4 max-h-[85vh] flex flex-col">
            <div className="flex items-center justify-between">
              <div>
                <h3
                  id="id-batch-report-title"
                  className="text-sm font-bold text-slate-900 dark:text-white"
                >
                  {getStatusLabel(selectedBatchModal.holderType)} generation batch report
                </h3>
                <p className="text-xs text-slate-500">
                  {formatDisplayDateTime(selectedBatchModal.createdAt)} &bull; Run by{' '}
                  {selectedBatchModal.createdBy.name}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedBatchModal(null)}
                className="px-3 py-1 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold"
              >
                Close
              </button>
            </div>
            <div className="overflow-auto border border-slate-200 dark:border-slate-800 rounded-xl flex-1">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-800 sticky top-0">
                  <tr>
                    <th className="p-2.5">Holder</th>
                    <th className="p-2.5">Group</th>
                    <th className="p-2.5">Outcome</th>
                    <th className="p-2.5">Card No.</th>
                    <th className="p-2.5">Reason / Warnings</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {selectedBatchModal.report.map((r) => (
                    <tr key={r.holderId}>
                      <td className="p-2.5 font-medium">
                        {r.holderName} ({r.identifier})
                      </td>
                      <td className="p-2.5">{r.groupLabel}</td>
                      <td className="p-2.5 font-semibold">{getStatusLabel(r.outcome)}</td>
                      <td className="p-2.5 font-mono">{r.cardNumber || '—'}</td>
                      <td className="p-2.5 text-slate-600 dark:text-slate-300">
                        {r.reason}
                        {r.warnings?.length ? ` • ${r.warnings.join('; ')}` : ''}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {cardActionModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="id-card-action-title"
          className="fixed inset-0 z-50 bg-slate-950/70 flex items-center justify-center p-4"
        >
          <form
            onSubmit={submitCardActionModal}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-md w-full p-5 space-y-4 shadow-xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3
                  id="id-card-action-title"
                  className="text-sm font-bold text-slate-900 dark:text-white"
                >
                  {cardActionModal.action === 'REVOKE'
                    ? 'Revoke ID card'
                    : cardActionModal.action === 'SUSPEND'
                    ? 'Suspend ID card'
                    : 'Issue replacement ID card'}
                </h3>
                <p className="text-xs text-slate-500 mt-1">
                  {cardActionModal.action === 'REPLACE'
                    ? 'The existing QR code stops working immediately.'
                    : 'This reason is recorded in the card audit trail.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCardActionModal(null)}
                aria-label="Close modal"
                className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <div>
              <label
                htmlFor="id-card-action-reason"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
              >
                Reason
              </label>
              <input
                id="id-card-action-reason"
                type="text"
                required
                value={cardActionModal.reason}
                onChange={(e) =>
                  setCardActionModal({ ...cardActionModal, reason: e.target.value })
                }
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCardActionModal(null)}
                className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-1.5 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold disabled:opacity-50"
              >
                {cardActionModal.action === 'REVOKE'
                  ? 'Revoke card'
                  : cardActionModal.action === 'SUSPEND'
                  ? 'Suspend card'
                  : 'Issue replacement'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
