'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Activity,
  AlertOctagon,
  ArrowRight,
  CheckCircle2,
  ClipboardCheck,
  Crown,
  Eye,
  FilePlus2,
  FolderCog,
  History,
  LayoutDashboard,
  RefreshCw,
  Settings,
  ShieldCheck,
  Sliders,
  Stamp,
  UserCheck,
} from 'lucide-react';
import {
  DEFAULT_OFFICIAL_SCHOOL_NAME,
  STAMP_PLACEMENT_LABELS,
  type StampPlacementType,
} from '@/lib/stamp-svg';
import {
  formatDisplayDateTime,
  getRoleDisplayLabel,
  getStatusLabel,
  pluralise,
} from '@/lib/ui-badges';
import {
  AuthorityStampMark,
  parseStampSnapshotJson,
  type StampSnapshotView,
} from './AuthorityStampMark';
import {
  StampDesignerStudio,
  type StudioStampItem,
} from './StampDesignerStudio';
import {
  AuthorityDocumentPrintModal,
  type AuthorityDocumentVersionView,
  type AuthorityDocumentView,
} from './AuthorityDocumentPrintModal';

type WorkspaceTab =
  | 'DASHBOARD'
  | 'STAMP_LIBRARY'
  | 'SIGNATORIES'
  | 'CATEGORIES'
  | 'WORKFLOWS'
  | 'PENDING_APPROVALS'
  | 'STAMPED_DOCUMENTS'
  | 'REVOKED_SUPERSEDED'
  | 'AUDIT_HISTORY'
  | 'SETTINGS';

interface WorkspacePayload {
  school: {
    name: string;
    code: string;
    officialSchoolName: string;
    hasLogo: boolean;
    logoUrl: string | null;
  };
  settings: {
    officialSchoolName: string;
    syncSchoolProfileName: boolean;
    strictDualControlDefault: boolean;
    publicVerificationEnabled: boolean;
    defaultStampOpacity: number;
  };
  caller: {
    userId: string;
    name: string;
    isSuperAdmin: boolean;
    canManageStamps: boolean;
    canIssueDocuments: boolean;
    canViewHistory: boolean;
    signatory: {
      id: string;
      status: string;
      designationTitle: string;
      canReview: boolean;
      canApprove: boolean;
      canStamp: boolean;
      allowedCategoryCodes: string[];
      allowedStampIds: string[];
    } | null;
  };
  stamps: Array<
    StudioStampItem & {
      activeSnapshot: StampSnapshotView | null;
    }
  >;
  signatories: Array<{
    id: string;
    staffId: string;
    designationTitle: string;
    departmentLabel: string | null;
    hasSignature: boolean;
    signatureUrl: string | null;
    canReview: boolean;
    canApprove: boolean;
    canStamp: boolean;
    allowedCategoryCodes: string[];
    allowedStampIds: string[];
    status: string;
    revokedAt: string | null;
    revokeReason: string | null;
    staff: {
      id: string;
      name: string;
      email: string;
      role: string;
      jobTitle: string | null;
      active: boolean;
      department: { name: string } | null;
    };
  }>;
  categories: Array<{
    id: string;
    code: string;
    name: string;
    description: string | null;
    defaultDepartmentLabel: string;
    requiresStamp: boolean;
    defaultStampId: string | null;
    defaultPlacement: string;
    requireReview: boolean;
    requireApproval: boolean;
    autoStampOnApprove: boolean;
    allowGeneratorSelfApprove: boolean;
    isConfidential: boolean;
    confidentialityLabel: string | null;
    showVerificationQr: boolean;
    publicVerifiable: boolean;
    active: boolean;
    defaultStamp: { id: string; code: string; name: string; status: string } | null;
  }>;
  documents: AuthorityDocumentView[];
  events: Array<{
    id: string;
    eventType: string;
    documentRef: string | null;
    categoryCode: string | null;
    previousStatus: string | null;
    newStatus: string | null;
    actorName: string;
    actorRole: string;
    reason: string | null;
    metadataJson: string | null;
    createdAt: string;
  }>;
  staffMembers: Array<{
    id: string;
    name: string;
    email: string;
    role: string;
    isSuperAdmin: boolean;
    jobTitle: string | null;
    department: { name: string } | null;
  }>;
}

const TAB_ITEMS: Array<{
  key: WorkspaceTab;
  label: string;
  icon: React.ComponentType<{ className?: string; 'aria-hidden'?: React.AriaAttributes['aria-hidden'] }>;
}> = [
  { key: 'DASHBOARD', label: 'Overview', icon: LayoutDashboard },
  { key: 'STAMP_LIBRARY', label: 'Stamps and designer', icon: Stamp },
  { key: 'SIGNATORIES', label: 'Signatories', icon: UserCheck },
  { key: 'CATEGORIES', label: 'Categories', icon: FolderCog },
  { key: 'WORKFLOWS', label: 'Issue document', icon: FilePlus2 },
  { key: 'PENDING_APPROVALS', label: 'Pending approval', icon: ClipboardCheck },
  { key: 'STAMPED_DOCUMENTS', label: 'Stamped documents', icon: ShieldCheck },
  { key: 'REVOKED_SUPERSEDED', label: 'Revoked and superseded', icon: History },
  { key: 'AUDIT_HISTORY', label: 'Audit log', icon: Activity },
  { key: 'SETTINGS', label: 'Settings', icon: Settings },
];

function statusBadgeClass(status: string): string {
  switch (status) {
    case 'STAMPED':
    case 'ACTIVE':
      return 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800';
    case 'APPROVED':
    case 'PENDING_APPROVAL':
    case 'PENDING_REVIEW':
      return 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800';
    case 'REVOKED':
    case 'REJECTED':
    case 'SUSPENDED':
      return 'bg-red-50 text-red-800 border-red-200 dark:bg-red-950/40 dark:text-red-300 dark:border-red-800';
    default:
      return 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700';
  }
}

export function AuthorityStampWorkspace() {
  const [data, setData] = useState<WorkspacePayload | null>(null);
  const [tab, setTab] = useState<WorkspaceTab>('DASHBOARD');
  const [selectedStampId, setSelectedStampId] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Settings form state
  const [officialSchoolName, setOfficialSchoolName] = useState(DEFAULT_OFFICIAL_SCHOOL_NAME);
  const [syncSchoolProfileName, setSyncSchoolProfileName] = useState(false);
  const [strictDualControlDefault, setStrictDualControlDefault] = useState(true);
  const [publicVerificationEnabled, setPublicVerificationEnabled] = useState(true);
  const [defaultStampOpacity, setDefaultStampOpacity] = useState(0.92);
  const [confirmIdentityChange, setConfirmIdentityChange] = useState(false);

  // Signatory form state
  const [sigStaffId, setSigStaffId] = useState('');
  const [sigDesignation, setSigDesignation] = useState('');
  const [sigDepartment, setSigDepartment] = useState('');
  const [sigCanReview, setSigCanReview] = useState(true);
  const [sigCanApprove, setSigCanApprove] = useState(true);
  const [sigCanStamp, setSigCanStamp] = useState(true);
  const [sigCategories, setSigCategories] = useState<string[]>(['*']);
  const [sigStamps, setSigStamps] = useState<string[]>(['*']);
  const [sigFile, setSigFile] = useState<File | null>(null);

  // Official document composer state
  const [docCategoryCode, setDocCategoryCode] = useState('OFFICIAL_LETTER');
  const [docTitle, setDocTitle] = useState('');
  const [docRecipient, setDocRecipient] = useState('');
  const [docDept, setDocDept] = useState('');
  const [docBodyText, setDocBodyText] = useState('');
  const [docStampId, setDocStampId] = useState('');
  const [docPlacement, setDocPlacement] = useState<StampPlacementType>('SIGNATURE_AREA');

  // Preview & action modal state
  const [modalPreview, setModalPreview] = useState<{
    document: AuthorityDocumentView;
    version: AuthorityDocumentVersionView;
    isPreStamp: boolean;
  } | null>(null);
  const [actionReasonMap, setActionReasonMap] = useState<Record<string, string>>({});

  const loadWorkspace = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/authority-stamps');
      const payload = await res.json().catch(() => null);
      if (!res.ok) {
        setError(payload?.error || 'Could not load authority stamps.');
        return;
      }
      const typed = payload as WorkspacePayload;
      setData(typed);
      setSelectedStampId((prev) => prev || typed.stamps[0]?.id || '');
      setOfficialSchoolName(typed.settings.officialSchoolName);
      setSyncSchoolProfileName(typed.settings.syncSchoolProfileName);
      setStrictDualControlDefault(typed.settings.strictDualControlDefault);
      setPublicVerificationEnabled(typed.settings.publicVerificationEnabled);
      setDefaultStampOpacity(typed.settings.defaultStampOpacity);
      setSigStaffId((prev) => prev || typed.staffMembers[0]?.id || '');
    } catch {
      setError('Could not connect while loading authority stamps.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch('/api/authority-stamps');
        const payload = await res.json().catch(() => null);
        if (cancelled) return;
        if (!res.ok) {
          setError(payload?.error || 'Could not load authority stamps.');
          return;
        }
        const typed = payload as WorkspacePayload;
        setData(typed);
        setSelectedStampId((prev) => prev || typed.stamps[0]?.id || '');
        setOfficialSchoolName(typed.settings.officialSchoolName);
        setSyncSchoolProfileName(typed.settings.syncSchoolProfileName);
        setStrictDualControlDefault(typed.settings.strictDualControlDefault);
        setPublicVerificationEnabled(typed.settings.publicVerificationEnabled);
        setDefaultStampOpacity(typed.settings.defaultStampOpacity);
        setSigStaffId((prev) => prev || typed.staffMembers[0]?.id || '');
      } catch {
        if (!cancelled) {
          setError('Could not connect while loading authority stamps.');
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!data?.caller.isSuperAdmin) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch('/api/authority-stamps/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          officialSchoolName,
          syncSchoolProfileName,
          strictDualControlDefault,
          publicVerificationEnabled,
          defaultStampOpacity,
          confirmIdentityChange,
          applyToActiveDesignedStamps: true,
        }),
      });
      const out = await res.json().catch(() => null);
      if (!res.ok) {
        setError(out?.error || 'Could not save settings.');
        return;
      }
      setConfirmIdentityChange(false);
      setNotice(
        out.regeneratedStampCount > 0
          ? `Saved identity settings and activated new versions for ${pluralise(out.regeneratedStampCount, 'stamp')}. Existing issued documents keep their original snapshots.`
          : 'Stamp settings updated.'
      );
      await loadWorkspace();
    } finally {
      setBusy(false);
    }
  };

  const handleSaveSignatory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!data?.caller.isSuperAdmin) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const fd = new FormData();
      fd.append('staffId', sigStaffId);
      fd.append('designationTitle', sigDesignation);
      fd.append('departmentLabel', sigDepartment);
      fd.append('canReview', String(sigCanReview));
      fd.append('canApprove', String(sigCanApprove));
      fd.append('canStamp', String(sigCanStamp));
      fd.append('allowedCategoryCodes', JSON.stringify(sigCategories));
      fd.append('allowedStampIds', JSON.stringify(sigStamps));
      if (sigFile) fd.append('signature', sigFile);

      const res = await fetch('/api/authority-stamps/signatories', {
        method: 'POST',
        body: fd,
      });
      const out = await res.json().catch(() => null);
      if (!res.ok) {
        setError(out?.error || 'Could not assign signatory.');
        return;
      }
      setNotice('Authorised signatory profile saved.');
      setSigDesignation('');
      setSigDepartment('');
      setSigFile(null);
      await loadWorkspace();
    } finally {
      setBusy(false);
    }
  };

  const handleSignatoryStatus = async (
    signatoryId: string,
    action: 'SUSPEND' | 'REVOKE' | 'REACTIVATE'
  ) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch('/api/authority-stamps/signatories', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          signatoryId,
          action,
          reason: actionReasonMap[`sig_${signatoryId}`] || `${action} by Super Admin`,
        }),
      });
      const out = await res.json().catch(() => null);
      if (!res.ok) {
        setError(out?.error || 'Could not update signatory status.');
        return;
      }
      setNotice(`Signatory updated (${getStatusLabel(action)}).`);
      await loadWorkspace();
    } finally {
      setBusy(false);
    }
  };

  const handleUpdateCategory = async (
    cat: WorkspacePayload['categories'][number],
    patch: Record<string, unknown>
  ) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch('/api/authority-stamps/categories', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: cat.id, ...patch }),
      });
      const out = await res.json().catch(() => null);
      if (!res.ok) {
        setError(out?.error || 'Could not update category workflow.');
        return;
      }
      setNotice(`Updated workflow rules for ${cat.name}.`);
      await loadWorkspace();
    } finally {
      setBusy(false);
    }
  };

  const handleStampLifecycle = async (
    stampId: string,
    action: 'SUSPEND' | 'ACTIVATE_STAMP' | 'ACTIVATE_VERSION',
    versionId?: string
  ) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch('/api/authority-stamps/stamps', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          stampId,
          action,
          versionId,
          confirmActivation: true,
          changeReason: actionReasonMap[`st_${stampId}`] || `${action} triggered in Library`,
        }),
      });
      const out = await res.json().catch(() => null);
      if (!res.ok) {
        setError(out?.error || 'Could not update stamp.');
        return;
      }
      setNotice(`Authority stamp updated (${getStatusLabel(action)}).`);
      await loadWorkspace();
    } finally {
      setBusy(false);
    }
  };

  const handleCreateOfficialDocument = async (submitImmediately: boolean) => {
    if (!docTitle.trim() || !docBodyText.trim()) {
      setError('Enter document title and content body.');
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch('/api/authority-stamps/documents', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          categoryCode: docCategoryCode,
          title: docTitle,
          recipientLabel: docRecipient,
          issuingDepartment: docDept,
          bodyText: docBodyText,
          stampId: docStampId || undefined,
          stampPlacement: docPlacement,
          submitImmediately,
        }),
      });
      const out = await res.json().catch(() => null);
      if (!res.ok) {
        setError(out?.error || 'Could not create official document.');
        return;
      }
      setDocTitle('');
      setDocRecipient('');
      setDocBodyText('');
      setNotice(
        submitImmediately
          ? `Document ${out.document?.documentRef} submitted into approval workflow.`
          : `Draft ${out.document?.documentRef} saved.`
      );
      await loadWorkspace();
      if (submitImmediately) setTab('PENDING_APPROVALS');
    } finally {
      setBusy(false);
    }
  };

  const handleDocumentAction = async (
    documentId: string,
    versionId: string,
    action: 'SUBMIT' | 'REVIEW' | 'APPROVE' | 'APPLY_STAMP' | 'REJECT' | 'REVOKE' | 'CREATE_NEW_VERSION',
    extra?: Record<string, unknown>
  ) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(`/api/authority-stamps/documents/${documentId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action,
          versionId,
          reason: actionReasonMap[`doc_${versionId}`] || '',
          ...extra,
        }),
      });
      const out = await res.json().catch(() => null);
      if (!res.ok) {
        setError(out?.error || 'Workflow action rejected.');
        return;
      }
      setNotice(`Document action (${getStatusLabel(action)}) completed.`);
      await loadWorkspace();
    } finally {
      setBusy(false);
    }
  };

  if (loading && !data) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 text-sm text-slate-500">
        Loading authority stamps...
      </div>
    );
  }

  if (!data) {
    return (
      <div
        role="alert"
        className="bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 rounded-xl p-6 text-sm text-red-700 dark:text-red-300"
      >
        {error || 'Could not load authority stamps.'}
      </div>
    );
  }

  const selectedStamp = data.stamps.find((s) => s.id === selectedStampId) ?? data.stamps[0] ?? null;
  const pendingDocs = data.documents.filter((d) =>
    ['DRAFT', 'PENDING_REVIEW', 'PENDING_APPROVAL', 'APPROVED'].includes(d.status)
  );
  const stampedDocs = data.documents.filter((d) => d.status === 'STAMPED');
  const revokedOrSupersededDocs = data.documents.filter(
    (d) =>
      d.status === 'REVOKED' ||
      d.versions.some((v) => v.status === 'REVOKED' || v.status === 'SUPERSEDED')
  );

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="bg-gradient-to-r from-pearl-950 via-pearl-900 to-slate-900 text-white rounded-2xl p-5 border border-pearl-800 shadow-sm flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-amber-400/20 border border-amber-300/30 text-amber-200 text-[11px] font-bold uppercase tracking-wider">
            <Crown className="h-3.5 w-3.5" aria-hidden="true" />
            Authority stamps and verification
          </div>
          <h2 className="text-lg font-bold tracking-tight">
            {data.settings.officialSchoolName}
          </h2>
          <p className="text-xs text-pearl-100/80">
            School seals, stamp designer, signatories, and document verification.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <Link
            href="/verify"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 border border-white/15 font-semibold"
          >
            <span>Public verification</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
          <button
            type="button"
            onClick={() => void loadWorkspace()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            Refresh
          </button>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div
        role="tablist"
        aria-label="Authority stamp sections"
        className="flex flex-wrap gap-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-2"
      >
        {TAB_ITEMS.map(({ key, label, icon: Icon }) => {
          const active = tab === key;
          const badge =
            key === 'PENDING_APPROVALS' && pendingDocs.length > 0
              ? ` (${pendingDocs.length})`
              : '';
          return (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(key)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold transition-colors ${
                active
                  ? 'bg-pearl-800 text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <Icon className="h-3.5 w-3.5" aria-hidden="true" />
              {label}
              {badge}
            </button>
          );
        })}
      </div>

      {error && (
        <div
          role="alert"
          className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300"
        >
          {error}
        </div>
      )}
      {notice && (
        <div
          role="status"
          className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-800 dark:text-emerald-200 flex items-center gap-2"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{notice}</span>
        </div>
      )}

      {/* 1. DASHBOARD */}
      {tab === 'DASHBOARD' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
              <div className="text-xs text-slate-500">Active stamps</div>
              <div className="text-2xl font-bold mt-1">
                {data.stamps.filter((s) => s.status === 'ACTIVE').length} / {data.stamps.length}
              </div>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
              <div className="text-xs text-slate-500">Active signatories</div>
              <div className="text-2xl font-bold mt-1">
                {data.signatories.filter((s) => s.status === 'ACTIVE').length}
              </div>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
              <div className="text-xs text-slate-500">Pending approval</div>
              <div className="text-2xl font-bold mt-1 text-amber-600">{pendingDocs.length}</div>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
              <div className="text-xs text-slate-500">Stamped and verified</div>
              <div className="text-2xl font-bold mt-1 text-emerald-600">{stampedDocs.length}</div>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
              <div className="text-xs text-slate-500">Revoked or superseded</div>
              <div className="text-2xl font-bold mt-1 text-red-600">
                {revokedOrSupersededDocs.length}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold">Configured authority marks</h3>
                <button
                  type="button"
                  onClick={() => setTab('STAMP_LIBRARY')}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-pearl-700 dark:text-pearl-300 hover:underline"
                >
                  <span>Open designer</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {data.stamps.map((s) => (
                  <div
                    key={s.id}
                    className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 flex items-center gap-3"
                  >
                    <AuthorityStampMark
                      snapshot={s.activeSnapshot}
                      maxWidthPx={62}
                      maxHeightPx={62}
                    />
                    <div className="min-w-0">
                      <div className="text-xs font-bold truncate">{s.name}</div>
                      <div className="text-[10px] font-mono text-slate-500">{s.code}</div>
                      <span
                        className={`inline-block mt-1 px-2 py-0.5 rounded-full text-[10px] font-semibold border ${statusBadgeClass(
                          s.status
                        )}`}
                      >
                        {getStatusLabel(s.status)} ({pluralise(s.usageCount, 'use')})
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold">Recent activity</h3>
                <button
                  type="button"
                  onClick={() => setTab('AUDIT_HISTORY')}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-pearl-700 dark:text-pearl-300 hover:underline"
                >
                  <span>Full audit log</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
              <div className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
                {data.events.slice(0, 8).map((ev) => (
                  <div key={ev.id} className="py-2 flex items-center justify-between gap-2">
                    <div>
                      <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 mr-2">
                        {getStatusLabel(ev.eventType)}
                      </span>
                      <span className="font-semibold">
                        {ev.documentRef || (ev.categoryCode ? getStatusLabel(ev.categoryCode) : '')}
                      </span>
                      {ev.reason && <span className="text-slate-500 ml-1">— {ev.reason}</span>}
                    </div>
                    <span className="text-[11px] text-slate-400 whitespace-nowrap">
                      {ev.actorName}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 2. STAMP LIBRARY & DYNAMIC DESIGNER */}
      {tab === 'STAMP_LIBRARY' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {data.stamps.map((stamp) => {
              const isSelected = selectedStamp?.id === stamp.id;
              return (
                <div
                  key={stamp.id}
                  onClick={() => setSelectedStampId(stamp.id)}
                  className={`cursor-pointer rounded-2xl border p-4 space-y-3 transition-colors ${
                    isSelected
                      ? 'bg-pearl-50/70 dark:bg-pearl-950/30 border-pearl-700 ring-1 ring-pearl-700'
                      : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-sm font-bold">{stamp.name}</div>
                      <div className="text-[11px] text-slate-500">
                        <span className="font-mono">{stamp.code}</span> &bull; {getStatusLabel(stamp.markType)}
                      </div>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${statusBadgeClass(
                        stamp.status
                      )}`}
                    >
                      {getStatusLabel(stamp.status)}
                    </span>
                  </div>

                  <div className="h-32 rounded-xl bg-slate-50 dark:bg-slate-800/50 flex items-center justify-center p-2">
                    <AuthorityStampMark
                      snapshot={stamp.activeSnapshot}
                      maxWidthPx={115}
                      maxHeightPx={115}
                    />
                  </div>

                  <div className="text-[11px] text-slate-500 flex items-center justify-between">
                    <span>{pluralise(stamp.versions.length, 'version')}</span>
                    <span>Used {pluralise(stamp.usageCount, 'time')}</span>
                  </div>

                  {data.caller.isSuperAdmin && (
                    <div
                      className="flex flex-wrap gap-1.5 pt-2 border-t border-slate-200 dark:border-slate-800"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {stamp.status === 'ACTIVE' ? (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleStampLifecycle(stamp.id, 'SUSPEND')}
                          className="px-2.5 py-1 rounded bg-red-700 hover:bg-red-600 text-white text-[11px] font-semibold"
                        >
                          Suspend stamp
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleStampLifecycle(stamp.id, 'ACTIVATE_STAMP')}
                          className="px-2.5 py-1 rounded bg-emerald-700 hover:bg-emerald-600 text-white text-[11px] font-semibold"
                        >
                          Activate stamp
                        </button>
                      )}
                      {stamp.versions
                        .filter((v) => v.status === 'DRAFT')
                        .slice(0, 1)
                        .map((draft) => (
                          <button
                            key={draft.id}
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              void handleStampLifecycle(stamp.id, 'ACTIVATE_VERSION', draft.id)
                            }
                            className="px-2.5 py-1 rounded bg-pearl-800 hover:bg-pearl-700 text-white text-[11px] font-semibold"
                          >
                            Activate draft v{draft.versionNumber}
                          </button>
                        ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <StampDesignerStudio
            key={`${selectedStamp?.id ?? 'none'}:${selectedStamp?.activeVersionId ?? ''}:${data.settings.officialSchoolName}`}
            configuredOfficialSchoolName={data.settings.officialSchoolName}
            schoolCode={data.school.code}
            schoolLogoUrl={data.school.logoUrl}
            stamps={data.stamps}
            selectedStamp={selectedStamp}
            canEditStamps={data.caller.isSuperAdmin}
            onSaved={loadWorkspace}
          />

          {selectedStamp && selectedStamp.versions.length > 0 && (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
              <h3 className="text-sm font-bold">
                Version history — {selectedStamp.name}
              </h3>
              <div className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
                {selectedStamp.versions.map((ver) => (
                  <div key={ver.id} className="py-2.5 flex flex-wrap items-center justify-between gap-3">
                    <div className="space-y-0.5">
                      <div className="font-semibold">
                        Version {ver.versionNumber} ({ver.officialSchoolNameSnapshot}){' '}
                        <span
                          className={`ml-2 px-2 py-0.5 rounded-full text-[10px] border ${statusBadgeClass(
                            ver.status
                          )}`}
                        >
                          {getStatusLabel(ver.status)}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {ver.changeReason || 'Design revision'} &bull; By {ver.createdByName}{' '}
                        {ver.effectiveFrom
                          ? `• Effective ${formatDisplayDateTime(ver.effectiveFrom)}`
                          : ''}
                      </div>
                    </div>
                    {data.caller.isSuperAdmin && ver.status !== 'ACTIVE' && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void handleStampLifecycle(selectedStamp.id, 'ACTIVATE_VERSION', ver.id)
                        }
                        className="px-3 py-1 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 font-semibold"
                      >
                        Activate v{ver.versionNumber}
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* 3. SIGNATORY MANAGEMENT */}
      {tab === 'SIGNATORIES' && (
        <div className="space-y-6">
          {data.caller.isSuperAdmin && (
            <form
              onSubmit={handleSaveSignatory}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4 text-xs"
            >
              <h3 className="text-sm font-bold">Assign or update authorised signatory</h3>
              <p className="text-slate-500">
                Active signatories can review, approve, or apply official stamps within their permitted categories and stamps.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div>
                  <label htmlFor="sig-staff-select" className="block font-semibold mb-1">
                    Staff account
                  </label>
                  <select
                    id="sig-staff-select"
                    value={sigStaffId}
                    onChange={(e) => setSigStaffId(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                  >
                    {data.staffMembers.map((st) => (
                      <option key={st.id} value={st.id}>
                        {st.name} ({st.jobTitle || getRoleDisplayLabel(st.role)})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="sig-designation-input" className="block font-semibold mb-1">
                    Signatory designation
                  </label>
                  <input
                    id="sig-designation-input"
                    type="text"
                    required
                    placeholder="e.g. Principal / Exam Officer"
                    value={sigDesignation}
                    onChange={(e) => setSigDesignation(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label htmlFor="sig-department-input" className="block font-semibold mb-1">
                    Department or office
                  </label>
                  <input
                    id="sig-department-input"
                    type="text"
                    placeholder="e.g. Administration and Bursary"
                    value={sigDepartment}
                    onChange={(e) => setSigDepartment(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label htmlFor="sig-file-input" className="block font-semibold mb-1">
                    Signature image (optional PNG)
                  </label>
                  <input
                    id="sig-file-input"
                    type="file"
                    accept="image/png,image/webp,image/jpeg"
                    onChange={(e) => setSigFile(e.target.files?.[0] ?? null)}
                    className="w-full text-xs"
                  />
                </div>
              </div>

              <div className="flex flex-wrap gap-5">
                <label className="flex items-center gap-2 font-semibold">
                  <input
                    type="checkbox"
                    checked={sigCanReview}
                    onChange={(e) => setSigCanReview(e.target.checked)}
                  />
                  Can review documents
                </label>
                <label className="flex items-center gap-2 font-semibold">
                  <input
                    type="checkbox"
                    checked={sigCanApprove}
                    onChange={(e) => setSigCanApprove(e.target.checked)}
                  />
                  Can approve documents
                </label>
                <label className="flex items-center gap-2 font-semibold">
                  <input
                    type="checkbox"
                    checked={sigCanStamp}
                    onChange={(e) => setSigCanStamp(e.target.checked)}
                  />
                  Can apply authority stamp
                </label>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-slate-200 dark:border-slate-800">
                <div>
                  <div className="font-semibold mb-1.5">Permitted categories</div>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      aria-pressed={sigCategories.includes('*')}
                      onClick={() => setSigCategories(['*'])}
                      className={`px-2 py-1 rounded border text-[11px] font-semibold ${
                        sigCategories.includes('*')
                          ? 'bg-pearl-800 text-white border-pearl-800'
                          : 'border-slate-300 dark:border-slate-700'
                      }`}
                    >
                      All categories
                    </button>
                    {data.categories.map((c) => {
                      const active = sigCategories.includes(c.code);
                      return (
                        <button
                          key={c.code}
                          type="button"
                          aria-pressed={active}
                          onClick={() =>
                            setSigCategories((prev) => {
                              const cleaned = prev.filter((x) => x !== '*');
                              return active
                                ? cleaned.filter((x) => x !== c.code)
                                : [...cleaned, c.code];
                            })
                          }
                          className={`px-2 py-1 rounded border text-[11px] ${
                            active
                              ? 'bg-pearl-800 text-white border-pearl-800 font-semibold'
                              : 'border-slate-300 dark:border-slate-700'
                          }`}
                        >
                          {c.name}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <div className="font-semibold mb-1.5">Permitted stamps</div>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      aria-pressed={sigStamps.includes('*')}
                      onClick={() => setSigStamps(['*'])}
                      className={`px-2 py-1 rounded border text-[11px] font-semibold ${
                        sigStamps.includes('*')
                          ? 'bg-pearl-800 text-white border-pearl-800'
                          : 'border-slate-300 dark:border-slate-700'
                      }`}
                    >
                      All stamps
                    </button>
                    {data.stamps.map((s) => {
                      const active = sigStamps.includes(s.id);
                      return (
                        <button
                          key={s.id}
                          type="button"
                          aria-pressed={active}
                          onClick={() =>
                            setSigStamps((prev) => {
                              const cleaned = prev.filter((x) => x !== '*');
                              return active
                                ? cleaned.filter((x) => x !== s.id)
                                : [...cleaned, s.id];
                            })
                          }
                          className={`px-2 py-1 rounded border text-[11px] ${
                            active
                              ? 'bg-pearl-800 text-white border-pearl-800 font-semibold'
                              : 'border-slate-300 dark:border-slate-700'
                          }`}
                        >
                          {s.name}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 rounded-lg bg-pearl-800 hover:bg-pearl-700 text-white font-semibold"
              >
                Save signatory
              </button>
            </form>
          )}

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-200 dark:divide-slate-800 text-xs">
            {data.signatories.map((sig) => (
              <div key={sig.id} className="p-4 flex flex-wrap items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-bold">{sig.staff.name}</span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${statusBadgeClass(
                        sig.status
                      )}`}
                    >
                      {getStatusLabel(sig.status)}
                    </span>
                  </div>
                  <div className="text-slate-500">
                    {sig.designationTitle} &bull; {sig.departmentLabel || sig.staff.department?.name || getRoleDisplayLabel(sig.staff.role)}
                  </div>
                  <div className="text-[11px] text-slate-600 dark:text-slate-400">
                    Permissions: {sig.canReview ? 'Review' : 'No review'} &bull;{' '}
                    {sig.canApprove ? 'Approve' : 'No approve'} &bull;{' '}
                    {sig.canStamp ? 'Apply stamp' : 'No stamp'} &bull; Categories:{' '}
                    {sig.allowedCategoryCodes.includes('*')
                      ? 'All'
                      : sig.allowedCategoryCodes.map((c) => getStatusLabel(c)).join(', ') || 'None'}
                  </div>
                </div>

                {data.caller.isSuperAdmin && (
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      aria-label={`Reason for ${sig.staff.name}`}
                      placeholder="Suspension or revocation reason"
                      value={actionReasonMap[`sig_${sig.id}`] ?? ''}
                      onChange={(e) =>
                        setActionReasonMap((prev) => ({
                          ...prev,
                          [`sig_${sig.id}`]: e.target.value,
                        }))
                      }
                      className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
                    />
                    {sig.status === 'ACTIVE' ? (
                      <>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleSignatoryStatus(sig.id, 'SUSPEND')}
                          className="px-3 py-1 rounded bg-amber-600 hover:bg-amber-500 text-white font-semibold"
                        >
                          Suspend
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleSignatoryStatus(sig.id, 'REVOKE')}
                          className="px-3 py-1 rounded bg-red-700 hover:bg-red-600 text-white font-semibold"
                        >
                          Revoke rights
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleSignatoryStatus(sig.id, 'REACTIVATE')}
                        className="px-3 py-1 rounded bg-emerald-700 hover:bg-emerald-600 text-white font-semibold"
                      >
                        Reactivate
                      </button>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 4. DOCUMENT CATEGORIES */}
      {tab === 'CATEGORIES' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-200 dark:divide-slate-800 text-xs">
          {data.categories.map((cat) => (
            <div key={cat.id} className="p-4 flex flex-wrap items-start justify-between gap-4">
              <div className="space-y-1 max-w-xl">
                <div className="font-bold text-sm">{cat.name}</div>
                <p className="text-slate-500">{cat.description}</p>
                <div className="flex flex-wrap gap-3 pt-1 text-[11px]">
                  <label className="flex items-center gap-1">
                    <input
                      type="checkbox"
                      disabled={!data.caller.isSuperAdmin || busy}
                      checked={cat.requiresStamp}
                      onChange={(e) =>
                        void handleUpdateCategory(cat, { requiresStamp: e.target.checked })
                      }
                    />
                    Requires stamp
                  </label>
                  <label className="flex items-center gap-1">
                    <input
                      type="checkbox"
                      disabled={!data.caller.isSuperAdmin || busy}
                      checked={cat.requireReview}
                      onChange={(e) =>
                        void handleUpdateCategory(cat, { requireReview: e.target.checked })
                      }
                    />
                    Require review
                  </label>
                  <label className="flex items-center gap-1">
                    <input
                      type="checkbox"
                      disabled={!data.caller.isSuperAdmin || busy}
                      checked={cat.requireApproval}
                      onChange={(e) =>
                        void handleUpdateCategory(cat, { requireApproval: e.target.checked })
                      }
                    />
                    Require approval
                  </label>
                  <label className="flex items-center gap-1">
                    <input
                      type="checkbox"
                      disabled={!data.caller.isSuperAdmin || busy}
                      checked={cat.allowGeneratorSelfApprove}
                      onChange={(e) =>
                        void handleUpdateCategory(cat, {
                          allowGeneratorSelfApprove: e.target.checked,
                        })
                      }
                    />
                    Allow self-approval
                  </label>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 min-w-[280px]">
                <select
                  aria-label={`Default stamp for ${cat.name}`}
                  disabled={!data.caller.isSuperAdmin || busy}
                  value={cat.defaultStampId || ''}
                  onChange={(e) =>
                    void handleUpdateCategory(cat, { defaultStampId: e.target.value || null })
                  }
                  className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                >
                  <option value="">No default stamp</option>
                  {data.stamps.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
                <select
                  aria-label={`Default placement for ${cat.name}`}
                  disabled={!data.caller.isSuperAdmin || busy}
                  value={cat.defaultPlacement}
                  onChange={(e) =>
                    void handleUpdateCategory(cat, { defaultPlacement: e.target.value })
                  }
                  className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                >
                  {Object.entries(STAMP_PLACEMENT_LABELS).map(([k, lbl]) => (
                    <option key={k} value={k}>
                      {lbl}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* 5. WORKFLOWS & OFFICIAL DOCUMENT ISSUER */}
      {tab === 'WORKFLOWS' && (
        <div className="space-y-6">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4 text-xs">
            <div>
              <h3 className="text-sm font-bold">
                Issue an official document
              </h3>
              <p className="text-slate-500">
                Drafts follow the approval flow (Draft → Review → Signatory approval → Stamped). Stamps are applied only after approval.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label htmlFor="doc-category-select" className="block font-semibold mb-1">
                  Document category
                </label>
                <select
                  id="doc-category-select"
                  value={docCategoryCode}
                  onChange={(e) => setDocCategoryCode(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                >
                  {data.categories
                    .filter((c) => !c.code.startsWith('ID_CARD') && !c.code.startsWith('BIRTHDAY'))
                    .map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.name}
                      </option>
                    ))}
                </select>
              </div>
              <div>
                <label htmlFor="doc-title-input" className="block font-semibold mb-1">
                  Document title
                </label>
                <input
                  id="doc-title-input"
                  type="text"
                  placeholder="e.g. Official student transfer attestation"
                  value={docTitle}
                  onChange={(e) => setDocTitle(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
              </div>
              <div>
                <label htmlFor="doc-recipient-input" className="block font-semibold mb-1">
                  Recipient or subject
                </label>
                <input
                  id="doc-recipient-input"
                  type="text"
                  placeholder="e.g. Chidi Okeke (SSS 2A)"
                  value={docRecipient}
                  onChange={(e) => setDocRecipient(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
              </div>
              <div>
                <label htmlFor="doc-dept-input" className="block font-semibold mb-1">
                  Department or office
                </label>
                <input
                  id="doc-dept-input"
                  type="text"
                  placeholder="Uses category default"
                  value={docDept}
                  onChange={(e) => setDocDept(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
              </div>
              <div>
                <label htmlFor="doc-stamp-select" className="block font-semibold mb-1">
                  Authority stamp
                </label>
                <select
                  id="doc-stamp-select"
                  value={docStampId}
                  onChange={(e) => setDocStampId(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                >
                  <option value="">Category default stamp</option>
                  {data.stamps
                    .filter((s) => s.status === 'ACTIVE')
                    .map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                </select>
              </div>
              <div>
                <label htmlFor="doc-placement-select" className="block font-semibold mb-1">
                  Stamp placement
                </label>
                <select
                  id="doc-placement-select"
                  value={docPlacement}
                  onChange={(e) => setDocPlacement(e.target.value as StampPlacementType)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                >
                  {Object.entries(STAMP_PLACEMENT_LABELS).map(([k, lbl]) => (
                    <option key={k} value={k}>
                      {lbl}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="doc-body-textarea" className="block font-semibold mb-1">
                Document content
              </label>
              <textarea
                id="doc-body-textarea"
                rows={4}
                placeholder="Write the attestation, certificate text, or memo body..."
                value={docBodyText}
                onChange={(e) => setDocBodyText(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
              />
            </div>

            {data.caller.canIssueDocuments && (
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleCreateOfficialDocument(false)}
                  className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold"
                >
                  Save draft
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleCreateOfficialDocument(true)}
                  className="px-4 py-2 rounded-lg bg-pearl-800 hover:bg-pearl-700 text-white font-semibold"
                >
                  Submit for approval
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* 6. PENDING APPROVALS */}
      {tab === 'PENDING_APPROVALS' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-200 dark:divide-slate-800 text-xs">
          {pendingDocs.length === 0 ? (
            <div className="p-8 text-center text-slate-500">
              No documents awaiting review, approval, or stamping.
            </div>
          ) : (
            pendingDocs.map((doc) => {
              const latestVer = doc.versions[0];
              if (!latestVer) return null;
              const previewStamp =
                data.stamps.find((s) => s.id === latestVer.stampId)?.activeSnapshot ??
                data.stamps[0]?.activeSnapshot ??
                null;

              return (
                <div key={doc.id} className="p-4 flex flex-wrap items-center justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-bold text-pearl-800 dark:text-pearl-300">
                        {doc.documentRef} v{latestVer.versionNumber}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${statusBadgeClass(
                          latestVer.status
                        )}`}
                      >
                        {getStatusLabel(latestVer.status)}
                      </span>
                    </div>
                    <div className="text-sm font-bold">{doc.title}</div>
                    <div className="text-slate-500">
                      Prepared by {latestVer.generatedByName} &bull; {doc.issuingDepartment}
                      {latestVer.reviewedByName ? ` • Reviewed by ${latestVer.reviewedByName}` : ''}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      aria-label={`Review or rejection reason for ${doc.documentRef}`}
                      placeholder="Review or rejection reason"
                      value={actionReasonMap[`doc_${latestVer.id}`] ?? ''}
                      onChange={(e) =>
                        setActionReasonMap((prev) => ({
                          ...prev,
                          [`doc_${latestVer.id}`]: e.target.value,
                        }))
                      }
                      className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setModalPreview({
                          document: doc,
                          version: latestVer,
                          isPreStamp: true,
                        })
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 font-semibold"
                    >
                      <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                      Preview
                    </button>
                    {latestVer.status === 'DRAFT' && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void handleDocumentAction(doc.id, latestVer.id, 'SUBMIT')
                        }
                        className="px-3 py-1.5 rounded bg-pearl-800 text-white font-semibold"
                      >
                        Submit for review
                      </button>
                    )}
                    {latestVer.status === 'PENDING_REVIEW' && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void handleDocumentAction(doc.id, latestVer.id, 'REVIEW')
                        }
                        className="px-3 py-1.5 rounded bg-sky-700 text-white font-semibold"
                      >
                        Complete review
                      </button>
                    )}
                    {latestVer.status === 'PENDING_APPROVAL' && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void handleDocumentAction(doc.id, latestVer.id, 'APPROVE', {
                            stampId: latestVer.stampId || previewStamp?.stampId,
                          })
                        }
                        className="px-3 py-1.5 rounded bg-emerald-700 hover:bg-emerald-600 text-white font-semibold"
                      >
                        Approve and stamp
                      </button>
                    )}
                    {latestVer.status === 'APPROVED' && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void handleDocumentAction(doc.id, latestVer.id, 'APPLY_STAMP', {
                            stampId: latestVer.stampId || previewStamp?.stampId,
                          })
                        }
                        className="px-3 py-1.5 rounded bg-pearl-800 text-white font-semibold"
                      >
                        Apply stamp
                      </button>
                    )}
                    {['PENDING_REVIEW', 'PENDING_APPROVAL'].includes(latestVer.status) && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void handleDocumentAction(doc.id, latestVer.id, 'REJECT')
                        }
                        className="px-3 py-1.5 rounded bg-red-700 hover:bg-red-600 text-white font-semibold"
                      >
                        Reject
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* 7. STAMPED DOCUMENTS */}
      {tab === 'STAMPED_DOCUMENTS' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-200 dark:divide-slate-800 text-xs">
          {stampedDocs.length === 0 ? (
            <div className="p-8 text-center text-slate-500">
              No stamped documents issued yet.
            </div>
          ) : (
            stampedDocs.map((doc) => {
              const ver = doc.versions.find((v) => v.status === 'STAMPED') ?? doc.versions[0];
              if (!ver) return null;
              return (
                <div key={doc.id} className="p-4 flex flex-wrap items-center justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <AuthorityStampMark
                      snapshot={parseStampSnapshotJson(ver.stampSnapshotJson)}
                      maxWidthPx={56}
                      maxHeightPx={56}
                    />
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-bold">
                          {doc.documentRef} v{ver.versionNumber}
                        </span>
                        {ver.verificationCode && (
                          <span className="font-mono px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800">
                            {ver.verificationCode}
                          </span>
                        )}
                      </div>
                      <div className="text-sm font-bold">{doc.title}</div>
                      <div className="text-slate-500">
                        {ver.officialSchoolNameSnapshot} &bull; Signed by {ver.signatoryNameSnapshot} ({ver.signatoryTitleSnapshot}) &bull; {pluralise(ver.verificationCount, 'verification')}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      aria-label={`Revision or revocation reason for ${doc.documentRef} v${ver.versionNumber}`}
                      placeholder="Revision or revocation reason"
                      value={actionReasonMap[`doc_${ver.id}`] ?? ''}
                      onChange={(e) =>
                        setActionReasonMap((prev) => ({
                          ...prev,
                          [`doc_${ver.id}`]: e.target.value,
                        }))
                      }
                      className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setModalPreview({ document: doc, version: ver, isPreStamp: false })
                      }
                      className="px-3 py-1.5 rounded bg-pearl-800 text-white font-semibold"
                    >
                      Open and print
                    </button>
                    <Link
                      href={`/verify?ref=${encodeURIComponent(doc.documentRef)}&code=${encodeURIComponent(
                        ver.verificationCode || ''
                      )}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-3 py-1.5 rounded border border-slate-300 dark:border-slate-700 font-semibold"
                    >
                      Verify
                    </Link>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void handleDocumentAction(doc.id, ver.id, 'CREATE_NEW_VERSION')
                      }
                      className="px-3 py-1.5 rounded border border-amber-300 text-amber-800 dark:text-amber-300 font-semibold"
                    >
                      Issue new version
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleDocumentAction(doc.id, ver.id, 'REVOKE')}
                      className="px-3 py-1.5 rounded bg-red-700 text-white font-semibold"
                    >
                      Revoke
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* 8. REVOKED & SUPERSEDED */}
      {tab === 'REVOKED_SUPERSEDED' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-200 dark:divide-slate-800 text-xs">
          {revokedOrSupersededDocs.length === 0 ? (
            <div className="p-8 text-center text-slate-500">
              No revoked or superseded document versions recorded.
            </div>
          ) : (
            revokedOrSupersededDocs.map((doc) => (
              <div key={doc.id} className="p-4 space-y-2">
                <div className="flex items-center justify-between">
                  <div>
                    <span className="font-mono font-bold mr-2">{doc.documentRef}</span>
                    <span className="font-bold text-sm">{doc.title}</span>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${statusBadgeClass(
                      doc.status
                    )}`}
                  >
                    {getStatusLabel(doc.status)}
                  </span>
                </div>
                <div className="pl-3 border-l-2 border-slate-200 dark:border-slate-700 space-y-1.5">
                  {doc.versions.map((ver) => (
                    <div key={ver.id} className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <strong>v{ver.versionNumber}</strong>{' '}
                        <span
                          className={`ml-1 px-2 py-0.5 rounded-full text-[10px] border ${statusBadgeClass(
                            ver.status
                          )}`}
                        >
                          {getStatusLabel(ver.status)}
                        </span>
                        <span className="ml-2 text-slate-500">
                          School: {ver.officialSchoolNameSnapshot}
                          {ver.revocationReason ? ` • Revoked: ${ver.revocationReason}` : ''}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setModalPreview({ document: doc, version: ver, isPreStamp: false })
                        }
                        className="text-pearl-700 dark:text-pearl-300 font-semibold hover:underline"
                      >
                        View version
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* 9. AUDIT HISTORY */}
      {tab === 'AUDIT_HISTORY' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500">
              <tr>
                <th className="px-4 py-3 font-semibold">Timestamp</th>
                <th className="px-4 py-3 font-semibold">Event</th>
                <th className="px-4 py-3 font-semibold">Document or category</th>
                <th className="px-4 py-3 font-semibold">Status change</th>
                <th className="px-4 py-3 font-semibold">Actor</th>
                <th className="px-4 py-3 font-semibold">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {data.events.map((ev) => (
                <tr key={ev.id}>
                  <td className="px-4 py-2.5 whitespace-nowrap text-slate-500">
                    {formatDisplayDateTime(ev.createdAt)}
                  </td>
                  <td className="px-4 py-2.5 font-semibold">{getStatusLabel(ev.eventType)}</td>
                  <td className="px-4 py-2.5 font-mono">
                    {ev.documentRef || (ev.categoryCode ? getStatusLabel(ev.categoryCode) : '—')}
                  </td>
                  <td className="px-4 py-2.5">
                    {ev.previousStatus ? getStatusLabel(ev.previousStatus) : '—'}
                    <ArrowRight className="inline h-3 w-3 mx-1 text-slate-400" aria-hidden="true" />
                    {ev.newStatus ? getStatusLabel(ev.newStatus) : '—'}
                  </td>
                  <td className="px-4 py-2.5">
                    {ev.actorName} ({getRoleDisplayLabel(ev.actorRole)})
                  </td>
                  <td className="px-4 py-2.5 text-slate-600 dark:text-slate-400">
                    {ev.reason || 'Recorded'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* 10. STAMP SETTINGS & OFFICIAL SCHOOL NAME */}
      {tab === 'SETTINGS' && (
        <form
          onSubmit={handleSaveSettings}
          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5 text-xs"
        >
          <div className="flex items-start gap-3">
            <Sliders className="h-5 w-5 text-pearl-800 dark:text-pearl-300 shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <h3 className="text-sm font-bold">
                School identity and stamp settings
              </h3>
              <p className="text-slate-500">
                Updating the Official School Name applies to newly generated stamps and documents. Previously issued documents keep their original snapshots.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="settings-official-school-name" className="block font-bold mb-1">
                Official school name
              </label>
              <input
                id="settings-official-school-name"
                type="text"
                required
                disabled={!data.caller.isSuperAdmin}
                value={officialSchoolName}
                onChange={(e) => setOfficialSchoolName(e.target.value)}
                placeholder={DEFAULT_OFFICIAL_SCHOOL_NAME}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-semibold"
              />
              {data.caller.isSuperAdmin && (
                <div className="flex flex-wrap gap-2 mt-1.5">
                  <button
                    type="button"
                    onClick={() => setOfficialSchoolName(DEFAULT_OFFICIAL_SCHOOL_NAME)}
                    className="text-[11px] font-semibold text-pearl-700 dark:text-pearl-300 hover:underline"
                  >
                    Use default: {DEFAULT_OFFICIAL_SCHOOL_NAME}
                  </button>
                  <button
                    type="button"
                    onClick={() => setOfficialSchoolName(data.school.name)}
                    className="text-[11px] font-semibold text-slate-600 dark:text-slate-400 hover:underline"
                  >
                    Use school profile: {data.school.name}
                  </button>
                </div>
              )}
            </div>

            <div>
              <label htmlFor="settings-default-opacity" className="block font-bold mb-1">
                Default stamp opacity ({Math.round(defaultStampOpacity * 100)}%)
              </label>
              <input
                id="settings-default-opacity"
                type="range"
                disabled={!data.caller.isSuperAdmin}
                min={0.3}
                max={1}
                step={0.05}
                value={defaultStampOpacity}
                onChange={(e) => setDefaultStampOpacity(Number(e.target.value))}
                className="w-full mt-2"
              />
            </div>
          </div>

          <div className="space-y-2.5">
            <label className="flex items-center gap-2 font-semibold">
              <input
                type="checkbox"
                disabled={!data.caller.isSuperAdmin}
                checked={syncSchoolProfileName}
                onChange={(e) => setSyncSchoolProfileName(e.target.checked)}
              />
              Update the school profile name automatically when the Official School Name changes
            </label>
            <label className="flex items-center gap-2 font-semibold">
              <input
                type="checkbox"
                disabled={!data.caller.isSuperAdmin}
                checked={strictDualControlDefault}
                onChange={(e) => setStrictDualControlDefault(e.target.checked)}
              />
              Require separation between document preparer and signatory approver by default
            </label>
            <label className="flex items-center gap-2 font-semibold">
              <input
                type="checkbox"
                disabled={!data.caller.isSuperAdmin}
                checked={publicVerificationEnabled}
                onChange={(e) => setPublicVerificationEnabled(e.target.checked)}
              />
              Enable public verification lookup (/verify)
            </label>
          </div>

          {data.caller.isSuperAdmin && officialSchoolName.trim() !== data.settings.officialSchoolName && (
            <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-800 space-y-2">
              <div className="font-bold text-amber-900 dark:text-amber-300 flex items-center gap-1.5">
                <AlertOctagon className="h-4 w-4" aria-hidden="true" />
                Confirm official name change
              </div>
              <p className="text-amber-800 dark:text-amber-200 text-[11px]">
                Changing the Official School Name from <strong>{data.settings.officialSchoolName}</strong> to <strong>{officialSchoolName}</strong> creates new active stamp versions immediately while leaving already issued ID cards, reports, exam papers, and certificates untouched.
              </p>
              <label className="flex items-center gap-2 font-bold text-amber-900 dark:text-amber-200">
                <input
                  type="checkbox"
                  checked={confirmIdentityChange}
                  onChange={(e) => setConfirmIdentityChange(e.target.checked)}
                />
                I confirm activating this new Official School Name across future stamps and templates
              </label>
            </div>
          )}

          {data.caller.isSuperAdmin && (
            <button
              type="submit"
              disabled={busy}
              className="px-4 py-2 rounded-lg bg-pearl-800 hover:bg-pearl-700 text-white font-semibold"
            >
              Save settings
            </button>
          )}
        </form>
      )}

      {modalPreview && (
        <AuthorityDocumentPrintModal
          open={true}
          onClose={() => setModalPreview(null)}
          document={modalPreview.document}
          version={modalPreview.version}
          schoolLogoUrl={data.school.logoUrl}
          isPreStampPreview={modalPreview.isPreStamp}
          previewStampSnapshot={
            modalPreview.isPreStamp
              ? (data.stamps.find((s) => s.id === modalPreview.version.stampId)
                  ?.activeSnapshot ?? data.stamps[0]?.activeSnapshot ?? null)
              : null
          }
        />
      )}
    </div>
  );
}
