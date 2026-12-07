'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  ArrowRight,
  Bell,
  Check,
  CheckCircle2,
  Clock,
  DoorOpen,
  Download,
  Eye,
  History,
  LayoutDashboard,
  MessageSquare,
  PlusCircle,
  QrCode,
  RefreshCw,
  Search,
  Settings,
  ShieldCheck,
  ShieldOff,
  UserRound,
  X,
} from 'lucide-react';
import { formatDisplayDateTime, getStatusLabel, pluralise } from '@/lib/ui-badges';
import { downloadCsvFile, toCsv } from '@/lib/csv-utils';
import {
  CATEGORY_LABELS,
  DEFAULT_GATE_PASS_POLICY,
  GATE_PASS_CATEGORIES,
  GATE_PASS_STATUSES,
  isPendingStatus,
  isStudentOutStatus,
  type GatePassCategory,
  type GatePassPolicyConfig,
} from '@/lib/gate-pass-constants';
import {
  GatePassSlipModal,
  getGatePassStatusBadgeClass,
  type GatePassView,
} from '@/components/gate-pass/GatePassSlipModal';
import { GateScannerDesk } from '@/components/gate-pass/GateScannerDesk';

interface StudentOption {
  id: string;
  firstName: string;
  lastName: string;
  regNumber: string;
  isBoarder: boolean;
  classArmId: string;
  classArm: { id: string; label: string };
  hasPhoto?: boolean;
  reusablePhotoUrl?: string | null;
  guardians: Array<{
    guardian: { id: string; name: string; phone: string; active: boolean };
  }>;
}

interface MovementRow {
  id: string;
  direction: string;
  checkpoint: string;
  verificationMethod: string;
  notes: string | null;
  correctionNote?: string | null;
  correctedByName?: string | null;
  correctedAt?: string | null;
  recordedAt: string;
  gatePass: {
    id: string;
    passNumber: string;
    category: string;
    reason: string;
    expectedReturnAt?: string | null;
    approvedBy?: { name: string } | null;
  };
  student: {
    id: string;
    firstName: string;
    lastName: string;
    regNumber: string;
    classArm: { label: string };
  };
  recordedBy: { id: string; name: string; role: string };
}

interface OpenExeatOption {
  id: string;
  studentId: string;
  requestedBy: string;
  departedAt: string;
  expectedReturnAt: string;
  student: { firstName: string; lastName: string; regNumber: string };
}

type GateTab =
  | 'OVERVIEW'
  | 'NEW_REQUEST'
  | 'PENDING'
  | 'APPROVED'
  | 'REJECTED'
  | 'ACTIVE'
  | 'MOVEMENTS'
  | 'OVERDUE'
  | 'HISTORY'
  | 'SETTINGS'
  | 'SCANNER';

function toLocalDateTimeInput(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

export function GatePassManager({ canApprove }: { canApprove: boolean }) {
  const [activeTab, setActiveTab] = useState<GateTab>(canApprove ? 'OVERVIEW' : 'SCANNER');
  const [school, setSchool] = useState<{
    id: string;
    name: string;
    code: string;
    logoUrl?: string | null;
    policy?: GatePassPolicyConfig;
  } | null>(null);
  const [passes, setPasses] = useState<GatePassView[]>([]);
  const [movements, setMovements] = useState<MovementRow[]>([]);
  const [students, setStudents] = useState<StudentOption[]>([]);
  const [classArms, setClassArms] = useState<Array<{ id: string; label: string }>>([]);
  const [sessions, setSessions] = useState<Array<{ id: string; label: string }>>([]);
  const [openExeats, setOpenExeats] = useState<OpenExeatOption[]>([]);

  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Filters
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [classArmFilter, setClassArmFilter] = useState('');
  const [sessionFilter, setSessionFilter] = useState('');
  const [dateFromFilter, setDateFromFilter] = useState('');
  const [dateToFilter, setDateToFilter] = useState('');
  const [search, setSearch] = useState('');
  const [movementDirFilter, setMovementDirFilter] = useState('');
  const [movementSearch, setMovementSearch] = useState('');

  // Form state
  const [studentId, setStudentId] = useState('');
  const [sessionId, setSessionId] = useState('');
  const [category, setCategory] = useState<GatePassCategory>('MEDICAL_APPOINTMENT');
  const [reason, setReason] = useState('');
  const [additionalDetails, setAdditionalDetails] = useState('');
  const [destination, setDestination] = useState('');
  const [expectsReturn, setExpectsReturn] = useState(true);
  const [validFrom, setValidFrom] = useState(() => toLocalDateTimeInput(new Date()));
  const [validUntil, setValidUntil] = useState(() =>
    toLocalDateTimeInput(new Date(Date.now() + 8 * 60 * 60 * 1000))
  );
  const [expectedReturnAt, setExpectedReturnAt] = useState(() =>
    toLocalDateTimeInput(new Date(Date.now() + 4 * 60 * 60 * 1000))
  );
  const [pickupPersonName, setPickupPersonName] = useState('');
  const [pickupPersonPhone, setPickupPersonPhone] = useState('');
  const [exeatId, setExeatId] = useState('');
  const [guardianAuthorized, setGuardianAuthorized] = useState(false);
  const [authorizingGuardianId, setAuthorizingGuardianId] = useState('');
  const [guardianAuthNote, setGuardianAuthNote] = useState('');
  const [consentWaiverReason, setConsentWaiverReason] = useState('');
  const [internalSecurityNotes, setInternalSecurityNotes] = useState('');
  const [approveImmediately, setApproveImmediately] = useState(false);

  // Policy settings state
  const [policyDraft, setPolicyDraft] = useState<GatePassPolicyConfig>(DEFAULT_GATE_PASS_POLICY);

  const [slipPass, setSlipPass] = useState<GatePassView | null>(null);
  const [passModal, setPassModal] = useState<
    | {
        kind: 'PASS_ACTION';
        pass: GatePassView;
        action:
          | 'APPROVE'
          | 'REJECT'
          | 'REVOKE'
          | 'REQUEST_INFO'
          | 'AUTHORIZE_GUARDIAN'
          | 'RECORD_FOLLOWUP'
          | 'CANCEL';
        primaryText: string;
        secondaryText: string;
      }
    | {
        kind: 'CORRECT_MOVEMENT';
        movementId: string;
        primaryText: string;
      }
    | null
  >(null);
  const [todayPrefix] = useState(() => new Date().toISOString().slice(0, 10));

  const applyPayload = useCallback(
    (data: {
      school?: {
        id: string;
        name: string;
        code: string;
        logoUrl?: string | null;
        policy?: GatePassPolicyConfig;
      } | null;
      passes?: GatePassView[];
      movementLogs?: MovementRow[];
      students?: StudentOption[];
      classArms?: Array<{ id: string; label: string }>;
      sessions?: Array<{ id: string; label: string }>;
      openExeats?: OpenExeatOption[];
    }) => {
      if (data.school) {
        setSchool(data.school);
        if (data.school.policy) setPolicyDraft(data.school.policy);
      }
      setPasses(data.passes ?? []);
      setMovements(data.movementLogs ?? []);
      const stuList = data.students ?? [];
      setStudents(stuList);
      setClassArms(data.classArms ?? []);
      const sessList = data.sessions ?? [];
      setSessions(sessList);
      setOpenExeats(data.openExeats ?? []);
      if (stuList.length > 0) {
        setStudentId((prev) => prev || stuList[0].id);
      }
      if (sessList.length > 0) {
        setSessionId((prev) => prev || sessList[0].id);
      }
    },
    []
  );

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/gate-passes', { cache: 'no-store' });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data) {
        setError(data?.error || 'Could not load gate passes.');
      } else {
        applyPayload(data);
      }
    } catch {
      setError('Network error while loading gate passes.');
    } finally {
      setLoading(false);
    }
  }, [applyPayload]);

  useEffect(() => {
    let active = true;
    fetch('/api/gate-passes', { cache: 'no-store' })
      .then(async (res) => {
        const data = await res.json().catch(() => null);
        if (!active) return;
        if (!res.ok || !data) {
          setError(data?.error || 'Could not load gate passes.');
        } else {
          applyPayload(data);
        }
        setLoading(false);
      })
      .catch(() => {
        if (active) {
          setError('Network error while loading gate passes.');
          setLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, [applyPayload]);

  const selectedStudent = useMemo(
    () => students.find((s) => s.id === studentId) ?? null,
    [students, studentId]
  );

  const studentExeats = useMemo(
    () => openExeats.filter((ex) => ex.studentId === studentId),
    [openExeats, studentId]
  );

  const stats = useMemo(() => {
    const drafts = passes.filter((p) => p.status === 'DRAFT');
    const pendingParent = passes.filter((p) => p.status === 'PENDING_PARENT_AUTHORIZATION');
    const pendingSchool = passes.filter(
      (p) => p.status === 'PENDING_SCHOOL_APPROVAL' || p.status === 'PENDING'
    );
    const approved = passes.filter((p) => p.status === 'APPROVED');
    const checkedOut = passes.filter((p) => isStudentOutStatus(p.status));
    const overdue = passes.filter((p) => p.isOverdue);
    const returned = passes.filter((p) => p.status === 'RETURNED');
    const returnedToday = returned.filter(
      (p) => p.returnedAt && p.returnedAt.slice(0, 10) === todayPrefix
    );
    const rejected = passes.filter((p) => p.status === 'REJECTED');

    return {
      draftCount: drafts.length,
      pendingParentCount: pendingParent.length,
      pendingSchoolCount: pendingSchool.length,
      pendingTotal: drafts.length + pendingParent.length + pendingSchool.length,
      approvedCount: approved.length,
      checkedOutCount: checkedOut.length,
      overdueCount: overdue.length,
      returnedCount: returned.length,
      returnedTodayCount: returnedToday.length,
      rejectedCount: rejected.length,
      overdueList: overdue,
    };
  }, [passes, todayPrefix]);

  const checkedOutPasses = useMemo(
    () => passes.filter((p) => isStudentOutStatus(p.status)),
    [passes]
  );

  const filterPassList = useCallback(
    (source: GatePassView[]) => {
      const q = search.trim().toLowerCase();
      return source.filter((p) => {
        if (categoryFilter && p.category !== categoryFilter) return false;
        if (classArmFilter && p.student.classArmId !== classArmFilter) return false;
        if (sessionFilter && p.sessionId !== sessionFilter) return false;
        if (dateFromFilter && p.createdAt.slice(0, 10) < dateFromFilter) return false;
        if (dateToFilter && p.createdAt.slice(0, 10) > dateToFilter) return false;
        if (!q) return true;
        const hay = [
          p.passNumber,
          p.reason,
          p.destination,
          p.student.firstName,
          p.student.lastName,
          p.student.regNumber,
          p.student.classArm.label,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        return hay.includes(q);
      });
    },
    [categoryFilter, classArmFilter, sessionFilter, dateFromFilter, dateToFilter, search]
  );

  const pendingList = useMemo(
    () =>
      filterPassList(
        passes.filter((p) => p.status === 'DRAFT' || isPendingStatus(p.status))
      ),
    [passes, filterPassList]
  );

  const approvedList = useMemo(
    () => filterPassList(passes.filter((p) => p.status === 'APPROVED')),
    [passes, filterPassList]
  );

  const rejectedList = useMemo(
    () => filterPassList(passes.filter((p) => p.status === 'REJECTED')),
    [passes, filterPassList]
  );

  const activeList = useMemo(
    () =>
      filterPassList(
        passes.filter((p) => p.status === 'APPROVED' || isStudentOutStatus(p.status))
      ),
    [passes, filterPassList]
  );

  const historyList = useMemo(
    () =>
      filterPassList(
        statusFilter === 'OVERDUE'
          ? passes.filter((p) => p.isOverdue)
          : statusFilter !== 'ALL'
            ? passes.filter((p) => p.status === statusFilter)
            : passes
      ),
    [passes, statusFilter, filterPassList]
  );

  const filteredMovements = useMemo(() => {
    const q = movementSearch.trim().toLowerCase();
    return movements.filter((m) => {
      if (movementDirFilter && m.direction !== movementDirFilter) return false;
      if (dateFromFilter && m.recordedAt.slice(0, 10) < dateFromFilter) return false;
      if (dateToFilter && m.recordedAt.slice(0, 10) > dateToFilter) return false;
      if (!q) return true;
      const hay = [
        m.gatePass.passNumber,
        m.gatePass.reason,
        m.student.firstName,
        m.student.lastName,
        m.student.regNumber,
        m.recordedBy.name,
        m.checkpoint,
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [movements, movementDirFilter, dateFromFilter, dateToFilter, movementSearch]);

  const categoryRequiresGuardian = policyDraft.mandatoryParentCategories.includes(category);

  const submitPassRequest = async (asDraft: boolean) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch('/api/gate-passes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          studentId,
          sessionId: sessionId || undefined,
          exeatId: exeatId || undefined,
          category,
          reason,
          additionalDetails,
          destination,
          expectsReturn,
          validFrom,
          validUntil,
          expectedReturnAt: expectsReturn ? expectedReturnAt : undefined,
          pickupPersonName,
          pickupPersonPhone,
          guardianAuthorized: canApprove ? guardianAuthorized : false,
          authorizingGuardianId: guardianAuthorized ? authorizingGuardianId || undefined : undefined,
          guardianAuthNote: guardianAuthorized ? guardianAuthNote : undefined,
          consentWaiverReason:
            canApprove && approveImmediately && !guardianAuthorized
              ? consentWaiverReason || undefined
              : undefined,
          internalSecurityNotes,
          isDraft: asDraft,
          approveImmediately: !asDraft && canApprove ? approveImmediately : false,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(data?.error || 'Could not create gate pass request.');
      } else {
        setNotice(
          asDraft
            ? `Saved gate pass draft ${data.gatePass.passNumber}.`
            : data.gatePass.status === 'APPROVED'
              ? `Created and approved QR gate pass ${data.gatePass.passNumber}.`
              : `Submitted gate pass request ${data.gatePass.passNumber} (${data.gatePass.status.replace(/_/g, ' ')}).`
        );
        setReason('');
        setAdditionalDetails('');
        setDestination('');
        setPickupPersonName('');
        setPickupPersonPhone('');
        setGuardianAuthNote('');
        setConsentWaiverReason('');
        setInternalSecurityNotes('');
        await loadData();
        setSlipPass(data.gatePass);
        setActiveTab(data.gatePass.status === 'APPROVED' ? 'APPROVED' : 'PENDING');
      }
    } catch {
      setError('Network error while creating gate pass.');
    } finally {
      setBusy(false);
    }
  };

  const executePassAction = async (
    pass: GatePassView,
    action:
      | 'SUBMIT_DRAFT'
      | 'APPROVE'
      | 'REJECT'
      | 'REVOKE'
      | 'REQUEST_INFO'
      | 'AUTHORIZE_GUARDIAN'
      | 'CANCEL'
      | 'RECORD_FOLLOWUP',
    extraPayload?: Record<string, unknown>
  ) => {
    const payload: Record<string, unknown> = { action, ...extraPayload };
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(`/api/gate-passes/${pass.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(data?.error || 'Action failed.');
      } else {
        setNotice(`Updated ${pass.passNumber}: ${getStatusLabel(action)}.`);
        await loadData();
      }
    } catch {
      setError('Network error while updating gate pass.');
    } finally {
      setBusy(false);
    }
  };

  const handlePassAction = async (
    pass: GatePassView,
    action:
      | 'SUBMIT_DRAFT'
      | 'APPROVE'
      | 'REJECT'
      | 'REVOKE'
      | 'REQUEST_INFO'
      | 'AUTHORIZE_GUARDIAN'
      | 'CANCEL'
      | 'RECORD_FOLLOWUP',
    extra?: { notifyOverdue?: boolean }
  ) => {
    if (action === 'APPROVE') {
      setPassModal({
        kind: 'PASS_ACTION',
        pass,
        action,
        primaryText:
          pass.requiresGuardianAuth && !pass.guardianAuthorized
            ? 'Emergency medical or phone verification with parent'
            : '',
        secondaryText: '',
      });
      return;
    }
    if (action === 'REJECT') {
      setPassModal({
        kind: 'PASS_ACTION',
        pass,
        action,
        primaryText: 'Request declined by school administration',
        secondaryText: '',
      });
      return;
    }
    if (action === 'REVOKE') {
      setPassModal({
        kind: 'PASS_ACTION',
        pass,
        action,
        primaryText: 'Schedule cancelled or security revocation',
        secondaryText: '',
      });
      return;
    }
    if (action === 'REQUEST_INFO') {
      setPassModal({
        kind: 'PASS_ACTION',
        pass,
        action,
        primaryText: '',
        secondaryText: '',
      });
      return;
    }
    if (action === 'AUTHORIZE_GUARDIAN') {
      setPassModal({
        kind: 'PASS_ACTION',
        pass,
        action,
        primaryText: 'Parent phone consent verified',
        secondaryText: '',
      });
      return;
    }
    if (action === 'RECORD_FOLLOWUP' && !extra?.notifyOverdue) {
      setPassModal({
        kind: 'PASS_ACTION',
        pass,
        action,
        primaryText: pass.followUpNotes || '',
        secondaryText: '',
      });
      return;
    }
    if (action === 'CANCEL') {
      setPassModal({
        kind: 'PASS_ACTION',
        pass,
        action,
        primaryText: '',
        secondaryText: '',
      });
      return;
    }

    await executePassAction(pass, action, extra);
  };

  const handleCorrectMovementNote = (movementId: string) => {
    setPassModal({
      kind: 'CORRECT_MOVEMENT',
      movementId,
      primaryText: '',
    });
  };

  const submitPassModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!passModal) return;
    const current = passModal;

    if (current.kind === 'CORRECT_MOVEMENT') {
      const note = current.primaryText.trim();
      if (!note) return;
      setPassModal(null);
      setBusy(true);
      setError(null);
      try {
        const res = await fetch('/api/gate-passes/movements', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ movementId: current.movementId, correctionNote: note }),
        });
        const data = await res.json().catch(() => null);
        if (!res.ok) {
          setError(data?.error || 'Could not append correction.');
        } else {
          setNotice('Correction note added to movement register.');
          await loadData();
        }
      } finally {
        setBusy(false);
      }
      return;
    }

    const { pass, action, primaryText, secondaryText } = current;
    const extraPayload: Record<string, unknown> = {};
    if (action === 'APPROVE') {
      if (pass.requiresGuardianAuth && !pass.guardianAuthorized) {
        if (!primaryText.trim()) return;
        extraPayload.consentWaiverReason = primaryText.trim();
      }
      if (secondaryText.trim()) {
        extraPayload.decisionComment = secondaryText.trim();
      }
    } else if (action === 'REJECT') {
      extraPayload.rejectionReason = primaryText.trim() || 'Declined by school administration';
    } else if (action === 'REVOKE') {
      extraPayload.reason = primaryText.trim() || 'Revoked by school administration';
    } else if (action === 'REQUEST_INFO') {
      if (!primaryText.trim()) return;
      extraPayload.infoRequestedNote = primaryText.trim();
    } else if (action === 'AUTHORIZE_GUARDIAN') {
      extraPayload.guardianAuthNote = primaryText.trim();
    } else if (action === 'RECORD_FOLLOWUP') {
      if (!primaryText.trim()) return;
      extraPayload.followUpNotes = primaryText.trim();
    }

    setPassModal(null);
    await executePassAction(pass, action, extraPayload);
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch('/api/gate-passes/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(policyDraft),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(data?.error || 'Failed to save gate pass policy.');
      } else {
        setNotice('Saved school gate pass authorization & notification policy.');
        await loadData();
      }
    } finally {
      setBusy(false);
    }
  };

  const exportPassesCsv = (rows: GatePassView[], suffix: string) => {
    const csv = toCsv(
      [
        'Pass Number',
        'Student Name',
        'Reg Number',
        'Class',
        'Session',
        'Category',
        'Reason',
        'Status',
        'Overdue',
        'Guardian Auth',
        'Waived Consent',
        'Approved By',
        'Departed At',
        'Expected Return',
        'Returned At',
      ],
      rows.map((p) => [
        p.passNumber,
        `${p.student.firstName} ${p.student.lastName}`,
        p.student.regNumber,
        p.student.classArm.label,
        p.session?.label ?? '',
        p.category,
        p.reason,
        p.status,
        p.isOverdue ? p.overdueLabel || 'YES' : 'NO',
        p.guardianAuthorized ? 'YES' : p.guardianDeclined ? 'DECLINED' : 'NO',
        p.guardianConsentWaived ? p.consentWaiverReason || 'YES' : 'NO',
        p.approvedBy?.name ?? '',
        p.departedAt ?? '',
        p.expectedReturnAt ?? '',
        p.returnedAt ?? '',
      ])
    );
    downloadCsvFile(`gate-passes-${suffix}-${todayPrefix}.csv`, csv);
  };

  const exportMovementsCsv = () => {
    const csv = toCsv(
      [
        'Timestamp',
        'Direction',
        'Pass Number',
        'Student Name',
        'Reg Number',
        'Class',
        'Reason',
        'Checkpoint',
        'Method',
        'Recorded By',
        'Notes',
        'Admin Correction',
      ],
      filteredMovements.map((m) => [
        m.recordedAt,
        m.direction,
        m.gatePass.passNumber,
        `${m.student.firstName} ${m.student.lastName}`,
        m.student.regNumber,
        m.student.classArm.label,
        m.gatePass.reason,
        m.checkpoint,
        m.verificationMethod,
        m.recordedBy.name,
        m.notes ?? '',
        m.correctionNote ? `${m.correctionNote} (${m.correctedByName})` : '',
      ])
    );
    downloadCsvFile(`student-movement-register-${todayPrefix}.csv`, csv);
  };

  const visibleTabs: Array<{
    key: GateTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = canApprove
    ? [
        { key: 'OVERVIEW', label: 'Overview', icon: LayoutDashboard },
        { key: 'NEW_REQUEST', label: 'New Request', icon: PlusCircle },
        { key: 'PENDING', label: `Pending (${stats.pendingTotal})`, icon: Clock },
        { key: 'APPROVED', label: `Approved (${stats.approvedCount})`, icon: ShieldCheck },
        { key: 'REJECTED', label: 'Rejected', icon: ShieldOff },
        { key: 'ACTIVE', label: `Active (${stats.approvedCount + stats.checkedOutCount})`, icon: DoorOpen },
        { key: 'OVERDUE', label: `Overdue (${stats.overdueCount})`, icon: AlertTriangle },
        { key: 'MOVEMENTS', label: 'Movement Register', icon: History },
        { key: 'HISTORY', label: 'Gate Pass History', icon: Archive },
        { key: 'SCANNER', label: 'Gate Scanner', icon: QrCode },
        { key: 'SETTINGS', label: 'Settings', icon: Settings },
      ]
    : [
        { key: 'SCANNER', label: 'Gate Scanner', icon: QrCode },
        { key: 'ACTIVE', label: `Active & Out (${stats.approvedCount + stats.checkedOutCount})`, icon: DoorOpen },
        { key: 'MOVEMENTS', label: 'Movement Register', icon: History },
      ];

  const renderFilterToolbar = (includeStatusSelect: boolean) => (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 text-xs">
      <div className="relative lg:col-span-2">
        <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" aria-hidden="true" />
        <input
          type="search"
          aria-label="Search gate passes"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search student, reg no, pass no, reason..."
          className="w-full pl-8 pr-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
        />
      </div>
      <select
        aria-label="Filter by class arm"
        value={classArmFilter}
        onChange={(e) => setClassArmFilter(e.target.value)}
        className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
      >
        <option value="">All classes</option>
        {classArms.map((a) => (
          <option key={a.id} value={a.id}>
            {a.label}
          </option>
        ))}
      </select>
      <select
        aria-label="Filter by academic session"
        value={sessionFilter}
        onChange={(e) => setSessionFilter(e.target.value)}
        className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
      >
        <option value="">All sessions</option>
        {sessions.map((s) => (
          <option key={s.id} value={s.id}>
            {s.label}
          </option>
        ))}
      </select>
      <select
        aria-label="Filter by gate pass category"
        value={categoryFilter}
        onChange={(e) => setCategoryFilter(e.target.value)}
        className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
      >
        <option value="">All categories</option>
        {GATE_PASS_CATEGORIES.map((c) => (
          <option key={c} value={c}>
            {CATEGORY_LABELS[c]}
          </option>
        ))}
      </select>
      {includeStatusSelect ? (
        <select
          aria-label="Filter by gate pass status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
        >
          <option value="ALL">All statuses</option>
          <option value="OVERDUE">Overdue returns only</option>
          {GATE_PASS_STATUSES.map((st) => (
            <option key={st} value={st}>
              {getStatusLabel(st)}
            </option>
          ))}
        </select>
      ) : (
        <div className="grid grid-cols-2 gap-1.5">
          <input
            type="date"
            value={dateFromFilter}
            onChange={(e) => setDateFromFilter(e.target.value)}
            aria-label="From date"
            className="px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
          />
          <input
            type="date"
            value={dateToFilter}
            onChange={(e) => setDateToFilter(e.target.value)}
            aria-label="To date"
            className="px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
          />
        </div>
      )}
    </div>
  );

  const renderPassTable = (rows: GatePassView[], csvLabel: string) => (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
      <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="font-semibold text-slate-700 dark:text-slate-200">
          {pluralise(rows.length, 'gate pass record')}
        </div>
        {canApprove && (
          <button
            type="button"
            onClick={() => exportPassesCsv(rows, csvLabel)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            Export CSV
          </button>
        )}
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300">
            <tr>
              <th className="p-3">Pass reference</th>
              <th className="p-3">Student</th>
              <th className="p-3">Category and reason</th>
              <th className="p-3">Parent consent</th>
              <th className="p-3">Status</th>
              <th className="p-3">Window and return</th>
              <th className="p-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
            {loading ? (
              <tr>
                <td colSpan={7} className="p-8 text-center text-slate-500">
                  Loading gate passes...
                </td>
              </tr>
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={7} className="p-8 text-center text-slate-500">
                  No gate passes in this view.
                </td>
              </tr>
            ) : (
              rows.map((p) => {
                const catLabel =
                  CATEGORY_LABELS[p.category as GatePassCategory] ?? p.category.replace(/_/g, ' ');
                const isPending = p.status === 'DRAFT' || isPendingStatus(p.status);
                return (
                  <tr
                    key={p.id}
                    className={`hover:bg-slate-50 dark:hover:bg-slate-800/40 ${
                      p.isOverdue ? 'bg-red-50/40 dark:bg-red-950/20' : ''
                    }`}
                  >
                    <td className="p-3 font-mono font-bold whitespace-nowrap">
                      {p.passNumber}
                      {p.session && (
                        <div className="text-[10px] font-sans text-slate-400">
                          {p.session.label}
                        </div>
                      )}
                    </td>
                    <td className="p-3">
                      <div className="font-semibold text-slate-900 dark:text-white">
                        {p.student.firstName} {p.student.lastName}
                      </div>
                      <div className="text-[11px] font-mono text-slate-500">
                        {p.student.regNumber} &bull; {p.student.classArm.label}
                      </div>
                    </td>
                    <td className="p-3 max-w-xs">
                      <div className="font-semibold">{catLabel}</div>
                      <div className="text-slate-600 dark:text-slate-300 truncate">{p.reason}</div>
                      {p.infoRequestedNote && (
                        <div className="text-[10px] text-amber-700 dark:text-amber-300">
                          Info requested: {p.infoRequestedNote}
                        </div>
                      )}
                    </td>
                    <td className="p-3">
                      {p.guardianAuthorized ? (
                        <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
                          Authorised
                        </span>
                      ) : p.guardianConsentWaived ? (
                        <span className="text-amber-700 dark:text-amber-300 font-semibold">
                          Admin waiver
                        </span>
                      ) : p.guardianDeclined ? (
                        <span className="text-red-700 font-semibold">Declined</span>
                      ) : (
                        <span className="text-slate-500">
                          {p.requiresGuardianAuth ? 'Pending' : 'Optional'}
                        </span>
                      )}
                    </td>
                    <td className="p-3">
                      <span
                        className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-bold border ${getGatePassStatusBadgeClass(
                          p.status,
                          p.isOverdue
                        )}`}
                      >
                        {p.isOverdue ? 'Overdue' : getStatusLabel(p.status)}
                      </span>
                    </td>
                    <td className="p-3 text-[11px] whitespace-nowrap">
                      <div>Until: {formatDisplayDateTime(p.validUntil)}</div>
                      {p.expectedReturnAt && (
                        <div className={p.isOverdue ? 'text-red-700 font-bold' : 'text-slate-500'}>
                          Expected return: {formatDisplayDateTime(p.expectedReturnAt)}
                        </div>
                      )}
                    </td>
                    <td className="p-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setSlipPass(p)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold"
                        >
                          <Eye className="h-3 w-3" aria-hidden="true" />
                          Slip
                        </button>
                        {canApprove && p.status === 'DRAFT' && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handlePassAction(p, 'SUBMIT_DRAFT')}
                            className="px-2.5 py-1 rounded-lg bg-pearl-800 text-white font-semibold"
                          >
                            Submit pass
                          </button>
                        )}
                        {canApprove && isPendingStatus(p.status) && (
                          <>
                            {!p.guardianAuthorized && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handlePassAction(p, 'AUTHORIZE_GUARDIAN')}
                                className="px-2 py-1 rounded-lg border border-sky-300 text-sky-700 font-semibold"
                              >
                                Verify consent
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handlePassAction(p, 'REQUEST_INFO')}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-amber-300 text-amber-800 font-semibold"
                            >
                              <MessageSquare className="h-3 w-3" />
                              Info
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handlePassAction(p, 'APPROVE')}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-700 text-white font-semibold"
                            >
                              <Check className="h-3 w-3" />
                              Approve
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handlePassAction(p, 'REJECT')}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-red-300 text-red-700 font-semibold"
                            >
                              <X className="h-3 w-3" />
                              Reject
                            </button>
                          </>
                        )}
                        {canApprove && p.status === 'APPROVED' && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handlePassAction(p, 'REVOKE')}
                            className="px-2.5 py-1 rounded-lg border border-red-300 text-red-700 font-semibold"
                          >
                            Revoke
                          </button>
                        )}
                        {canApprove && isPending && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handlePassAction(p, 'CANCEL')}
                            className="px-2 py-1 rounded-lg border border-slate-300 text-slate-600 font-semibold"
                          >
                            Cancel
                          </button>
                        )}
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

  return (
    <div className="space-y-6">
      {/* Sub-navigation bar */}
      <div className="no-print bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1">
          {visibleTabs.map(({ key, label, icon: Icon }) => (
            <button
              key={key}
              type="button"
              onClick={() => setActiveTab(key)}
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
      {activeTab === 'OVERVIEW' && canApprove && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
              <div className="text-[11px] font-semibold text-slate-500">Awaiting Parent</div>
              <div className="mt-1 text-2xl font-bold text-amber-700 dark:text-amber-300">
                {stats.pendingParentCount}
              </div>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
              <div className="text-[11px] font-semibold text-slate-500">Awaiting School</div>
              <div className="mt-1 text-2xl font-bold text-pearl-800 dark:text-pearl-300">
                {stats.pendingSchoolCount}
              </div>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
              <div className="text-[11px] font-semibold text-slate-500">Approved Ready</div>
              <div className="mt-1 text-2xl font-bold text-emerald-700 dark:text-emerald-400">
                {stats.approvedCount}
              </div>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
              <div className="text-[11px] font-semibold text-slate-500">Outside School</div>
              <div className="mt-1 text-2xl font-bold text-sky-700 dark:text-sky-400">
                {stats.checkedOutCount}
              </div>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
              <div className="text-[11px] font-semibold text-slate-500">Returned Today</div>
              <div className="mt-1 text-2xl font-bold text-slate-900 dark:text-white">
                {stats.returnedTodayCount}
              </div>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-red-200 dark:border-red-900 rounded-xl p-4">
              <div className="text-[11px] font-semibold text-red-700 dark:text-red-300">
                Overdue Returns
              </div>
              <div className="mt-1 text-2xl font-bold text-red-700 dark:text-red-300">
                {stats.overdueCount}
              </div>
            </div>
          </div>

          {stats.overdueCount > 0 && (
            <div className="p-4 rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2 text-red-800 dark:text-red-200 font-bold">
                <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
                {pluralise(stats.overdueCount, 'student')} overdue for return.
              </div>
              <button
                type="button"
                onClick={() => setActiveTab('OVERDUE')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-700 text-white font-semibold"
              >
                <span>Open overdue monitor</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 text-xs">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Gate pass actions
              </h3>
              <p className="text-slate-500">
                Student departure control. Student ID cards alone do not authorise exit.
              </p>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setActiveTab('NEW_REQUEST')}
                  className="p-3 rounded-lg border border-slate-200 dark:border-slate-700 text-left font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center justify-between gap-2"
                >
                  <span>New gate pass</span>
                  <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('PENDING')}
                  className="p-3 rounded-lg border border-slate-200 dark:border-slate-700 text-left font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center justify-between gap-2"
                >
                  <span>Review pending ({stats.pendingTotal})</span>
                  <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('SCANNER')}
                  className="p-3 rounded-lg border border-slate-200 dark:border-slate-700 text-left font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center justify-between gap-2"
                >
                  <span>Gate scanner desk</span>
                  <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('SETTINGS')}
                  className="p-3 rounded-lg border border-slate-200 dark:border-slate-700 text-left font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center justify-between gap-2"
                >
                  <span>Consent and policy</span>
                  <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                </button>
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Recent Gate Pass Activity
                </h3>
                <button
                  type="button"
                  onClick={() => setActiveTab('HISTORY')}
                  className="text-pearl-700 dark:text-pearl-300 font-semibold"
                >
                  Full History
                </button>
              </div>
              <div className="space-y-2 max-h-48 overflow-y-auto">
                {passes.slice(0, 5).map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setSlipPass(p)}
                    className="w-full p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-left flex items-center justify-between hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    <div>
                      <div className="font-semibold">
                        {p.student.firstName} {p.student.lastName} ({p.passNumber})
                      </div>
                      <div className="text-[11px] text-slate-500">{p.reason}</div>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${getGatePassStatusBadgeClass(
                        p.status,
                        p.isOverdue
                      )}`}
                    >
                      {p.status.replace(/_/g, ' ')}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 2. NEW GATE PASS REQUEST */}
      {activeTab === 'NEW_REQUEST' && canApprove && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5 max-w-4xl">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <DoorOpen className="h-4 w-4 text-pearl-700 dark:text-pearl-300" />
              New Student Gate Pass Request
            </h2>
            <p className="text-xs text-slate-500">
              Parent consent policy applies automatically by category.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
            <div className="md:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2">
                <label htmlFor="gate-pass-student" className="block font-semibold mb-1">
                  Student
                </label>
                <select
                  id="gate-pass-student"
                  required
                  value={studentId}
                  onChange={(e) => {
                    setStudentId(e.target.value);
                    setAuthorizingGuardianId('');
                    setExeatId('');
                  }}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                >
                  {students.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.lastName} {s.firstName} ({s.regNumber} • {s.classArm.label})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="gate-pass-category" className="block font-semibold mb-1">
                  Request category
                </label>
                <select
                  id="gate-pass-category"
                  value={category}
                  onChange={(e) => setCategory(e.target.value as GatePassCategory)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                >
                  {GATE_PASS_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {CATEGORY_LABELS[c]}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="gate-pass-session" className="block font-semibold mb-1">
                  Academic session
                </label>
                <select
                  id="gate-pass-session"
                  value={sessionId}
                  onChange={(e) => setSessionId(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                >
                  {sessions.map((sess) => (
                    <option key={sess.id} value={sess.id}>
                      {sess.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Selected Student Identity Card & Linked Parents Preview */}
            {selectedStudent && (
              <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 space-y-2.5">
                <div className="flex items-center gap-3">
                  <div className="h-14 w-12 rounded-lg border border-slate-200 bg-white overflow-hidden flex items-center justify-center shrink-0">
                    {selectedStudent.reusablePhotoUrl ? (
                      <img
                        src={selectedStudent.reusablePhotoUrl}
                        alt={selectedStudent.firstName}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <UserRound className="h-5 w-5 text-slate-400" aria-hidden="true" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="font-bold truncate">
                      {selectedStudent.firstName} {selectedStudent.lastName}
                    </div>
                    <div className="font-mono text-[11px] text-slate-500">
                      {selectedStudent.regNumber} &bull; {selectedStudent.classArm.label}
                    </div>
                    <div className="text-[10px] text-slate-500">
                      {selectedStudent.isBoarder ? 'Boarder' : 'Day student'}
                    </div>
                  </div>
                </div>
                <div className="pt-2 border-t border-slate-200 dark:border-slate-700">
                  <div className="font-semibold text-[11px] text-slate-600 dark:text-slate-300">
                    Linked parents:
                  </div>
                  {selectedStudent.guardians.length === 0 ? (
                    <div className="text-[11px] text-amber-700">No linked parent on record.</div>
                  ) : (
                    selectedStudent.guardians.map(({ guardian }) => (
                      <div key={guardian.id} className="text-[11px] text-slate-600 dark:text-slate-300">
                        {guardian.name} ({guardian.phone})
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
            {studentExeats.length > 0 && (
              <div className="md:col-span-2">
                <label htmlFor="gate-pass-exeat" className="block font-semibold mb-1">
                  Link open boarding exeat (optional)
                </label>
                <select
                  id="gate-pass-exeat"
                  value={exeatId}
                  onChange={(e) => setExeatId(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                >
                  <option value="">Standalone gate pass</option>
                  {studentExeats.map((ex) => (
                    <option key={ex.id} value={ex.id}>
                      Requested by {ex.requestedBy} • Expected{' '}
                      {formatDisplayDateTime(ex.expectedReturnAt)}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="md:col-span-2">
              <label htmlFor="gate-pass-reason" className="block font-semibold mb-1">
                Reason for leaving
              </label>
              <input
                id="gate-pass-reason"
                type="text"
                required
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="State specific reason for departure"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
              />
            </div>

            <div className="md:col-span-2">
              <label htmlFor="gate-pass-details" className="block font-semibold mb-1">
                Supporting details (optional)
              </label>
              <textarea
                id="gate-pass-details"
                rows={2}
                value={additionalDetails}
                onChange={(e) => setAdditionalDetails(e.target.value)}
                placeholder="Supporting clinic appointment reference, escort details, etc."
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
              />
            </div>

            <div>
              <label htmlFor="gate-pass-destination" className="block font-semibold mb-1">
                Destination (optional)
              </label>
              <input
                id="gate-pass-destination"
                type="text"
                value={destination}
                onChange={(e) => setDestination(e.target.value)}
                placeholder="Clinic, home, competition venue..."
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div>
                <label htmlFor="gate-pass-pickup-name" className="block font-semibold mb-1">
                  Pickup person
                </label>
                <input
                  id="gate-pass-pickup-name"
                  type="text"
                  value={pickupPersonName}
                  onChange={(e) => setPickupPersonName(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
              </div>
              <div>
                <label htmlFor="gate-pass-pickup-phone" className="block font-semibold mb-1">
                  Pickup phone
                </label>
                <input
                  id="gate-pass-pickup-phone"
                  type="text"
                  value={pickupPersonPhone}
                  onChange={(e) => setPickupPersonPhone(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
              </div>
            </div>

            <div>
              <label htmlFor="gate-pass-valid-from" className="block font-semibold mb-1">
                Departure window start
              </label>
              <input
                id="gate-pass-valid-from"
                type="datetime-local"
                required
                value={validFrom}
                onChange={(e) => setValidFrom(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
              />
            </div>

            <div>
              <label htmlFor="gate-pass-valid-until" className="block font-semibold mb-1">
                Pass valid until
              </label>
              <input
                id="gate-pass-valid-until"
                type="datetime-local"
                required
                value={validUntil}
                onChange={(e) => setValidUntil(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
              />
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-700 space-y-3 text-xs">
            <div className="flex flex-wrap items-center gap-4">
              <label className="inline-flex items-center gap-2 font-semibold">
                <input
                  type="checkbox"
                  checked={expectsReturn}
                  onChange={(e) => setExpectsReturn(e.target.checked)}
                />
                Student expects to return to school
              </label>
              {expectsReturn && (
                <div className="flex flex-wrap items-center gap-2">
                  <label htmlFor="gate-pass-expected-return">Expected return:</label>
                  <input
                    id="gate-pass-expected-return"
                    type="datetime-local"
                    required
                    value={expectedReturnAt}
                    onChange={(e) => setExpectedReturnAt(e.target.value)}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                  />
                </div>
              )}
            </div>

            <div className="text-[11px] text-slate-600 dark:text-slate-300">
              Policy for <strong>{CATEGORY_LABELS[category]}</strong>:{' '}
              {categoryRequiresGuardian ? (
                <span className="text-amber-700 dark:text-amber-300 font-semibold">
                  Parent consent is required unless verified or waived.
                </span>
              ) : (
                <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
                  Parent consent is optional under current school policy.
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 border-t border-slate-200 dark:border-slate-700">
              <div className="space-y-2">
                <label className="inline-flex items-center gap-2 font-semibold">
                  <input
                    type="checkbox"
                    checked={guardianAuthorized}
                    onChange={(e) => setGuardianAuthorized(e.target.checked)}
                  />
                  Parent consent already verified (phone or in person)
                </label>
                {guardianAuthorized && selectedStudent && (
                  <div className="space-y-2">
                    <select
                      aria-label="Verified parent"
                      value={authorizingGuardianId}
                      onChange={(e) => setAuthorizingGuardianId(e.target.value)}
                      className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                    >
                      <option value="">Select verified parent (optional)</option>
                      {selectedStudent.guardians.map(({ guardian }) => (
                        <option key={guardian.id} value={guardian.id}>
                          {guardian.name} ({guardian.phone})
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      aria-label="Verification detail"
                      value={guardianAuthNote}
                      onChange={(e) => setGuardianAuthNote(e.target.value)}
                      placeholder="Verification detail (e.g. Verified mother ID)"
                      className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                    />
                  </div>
                )}
              </div>

              <div className="space-y-2">
                <label className="inline-flex items-center gap-2 font-semibold">
                  <input
                    type="checkbox"
                    checked={approveImmediately}
                    onChange={(e) => setApproveImmediately(e.target.checked)}
                  />
                  Approve and issue QR pass immediately
                </label>
                {approveImmediately && categoryRequiresGuardian && !guardianAuthorized && (
                  <input
                    type="text"
                    required
                    aria-label="Emergency consent waiver reason"
                    value={consentWaiverReason}
                    onChange={(e) => setConsentWaiverReason(e.target.value)}
                    placeholder="Mandatory emergency consent waiver reason"
                    className="w-full px-3 py-1.5 rounded-lg border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-900"
                  />
                )}
                <input
                  type="text"
                  aria-label="Internal staff security notes"
                  value={internalSecurityNotes}
                  onChange={(e) => setInternalSecurityNotes(e.target.value)}
                  placeholder="Admin-only security notes (never shown to parents)"
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                />
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs">
            <button
              type="button"
              disabled={busy || !studentId || !reason.trim()}
              onClick={() => void submitPassRequest(false)}
              className="px-5 py-2.5 rounded-lg bg-pearl-800 hover:bg-pearl-700 disabled:opacity-50 text-white font-semibold"
            >
              {busy ? 'Saving...' : approveImmediately ? 'Approve & Issue QR Pass' : 'Submit Gate Pass Request'}
            </button>
            <button
              type="button"
              disabled={busy || !studentId || !reason.trim()}
              onClick={() => void submitPassRequest(true)}
              className="px-4 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              Save as Draft
            </button>
          </div>
        </div>
      )}

      {/* 3. PENDING REQUESTS */}
      {activeTab === 'PENDING' && canApprove && (
        <div className="space-y-4">
          {renderFilterToolbar(false)}
          {renderPassTable(pendingList, 'pending')}
        </div>
      )}

      {/* 4. APPROVED PASSES */}
      {activeTab === 'APPROVED' && canApprove && (
        <div className="space-y-4">
          {renderFilterToolbar(false)}
          {renderPassTable(approvedList, 'approved')}
        </div>
      )}

      {/* 5. REJECTED REQUESTS */}
      {activeTab === 'REJECTED' && canApprove && (
        <div className="space-y-4">
          {renderFilterToolbar(false)}
          {renderPassTable(rejectedList, 'rejected')}
        </div>
      )}

      {/* 6. ACTIVE PASSES (READY + OUTSIDE SCHOOL) */}
      {activeTab === 'ACTIVE' && (
        <div className="space-y-4">
          {renderFilterToolbar(false)}
          {renderPassTable(activeList, 'active')}
        </div>
      )}

      {/* 7. STUDENT MOVEMENT REGISTER */}
      {activeTab === 'MOVEMENTS' && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="relative">
                <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" aria-hidden="true" />
                <input
                  type="search"
                  aria-label="Search movement register"
                  value={movementSearch}
                  onChange={(e) => setMovementSearch(e.target.value)}
                  placeholder="Student, reg no, pass, officer..."
                  className="pl-8 pr-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
              </div>
              <select
                aria-label="Filter by movement direction"
                value={movementDirFilter}
                onChange={(e) => setMovementDirFilter(e.target.value)}
                className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
              >
                <option value="">All directions</option>
                <option value="OUT">Departures (out)</option>
                <option value="IN">Returns (in)</option>
              </select>
              <input
                type="date"
                value={dateFromFilter}
                onChange={(e) => setDateFromFilter(e.target.value)}
                aria-label="Movement from date"
                className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
              />
              <input
                type="date"
                value={dateToFilter}
                onChange={(e) => setDateToFilter(e.target.value)}
                aria-label="Movement to date"
                className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
              />
            </div>

            {canApprove && (
              <button
                type="button"
                onClick={exportMovementsCsv}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                Export movement CSV
              </button>
            )}
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-800/70">
                  <tr>
                    <th className="p-3">Time (Immutable)</th>
                    <th className="p-3">Dir</th>
                    <th className="p-3">Pass Ref</th>
                    <th className="p-3">Student</th>
                    <th className="p-3">Checkpoint &amp; Method</th>
                    <th className="p-3">Gate Personnel</th>
                    <th className="p-3">Remarks / Audit Corrections</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {filteredMovements.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="p-8 text-center text-slate-500">
                        No student movements recorded yet.
                      </td>
                    </tr>
                  ) : (
                    filteredMovements.map((m) => (
                      <tr key={m.id}>
                        <td className="p-3 whitespace-nowrap text-slate-600 dark:text-slate-300">
                          {formatDisplayDateTime(m.recordedAt)}
                        </td>
                        <td className="p-3">
                          <span
                            className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              m.direction === 'OUT'
                                ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                                : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                            }`}
                          >
                            {m.direction === 'OUT' ? 'Departed' : 'Returned'}
                          </span>
                        </td>
                        <td className="p-3 font-mono font-semibold">{m.gatePass.passNumber}</td>
                        <td className="p-3">
                          <div className="font-semibold">
                            {m.student.firstName} {m.student.lastName}
                          </div>
                          <div className="text-[11px] font-mono text-slate-500">
                            {m.student.regNumber} &bull; {m.student.classArm.label}
                          </div>
                        </td>
                        <td className="p-3">
                          {m.checkpoint} ({getStatusLabel(m.verificationMethod)})
                        </td>
                        <td className="p-3">{m.recordedBy.name}</td>
                        <td className="p-3 space-y-1">
                          <div>{m.notes || m.gatePass.reason}</div>
                          {m.correctionNote && (
                            <div className="text-[11px] text-amber-800 dark:text-amber-300 font-semibold">
                              Correction ({m.correctedByName}): {m.correctionNote}
                            </div>
                          )}
                          {canApprove && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleCorrectMovementNote(m.id)}
                              className="text-[10px] text-pearl-700 dark:text-pearl-300 underline font-semibold"
                            >
                              Add correction note
                            </button>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* 8. OVERDUE RETURNS DASHBOARD */}
      {activeTab === 'OVERDUE' && canApprove && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4 text-xs">
            <div>
              <h2 className="text-sm font-bold text-red-700 dark:text-red-300 flex items-center gap-2">
                <AlertTriangle className="h-4 w-4" />
                Overdue Student Return Monitoring ({stats.overdueCount})
              </h2>
              <p className="text-slate-500 mt-0.5">
                Students remain flagged overdue until physically scanned back in at the school gate. Return timestamps are never invented automatically.
              </p>
            </div>

            {stats.overdueList.length === 0 ? (
              <div className="p-8 text-center text-slate-500 border border-dashed rounded-xl">
                Zero overdue student returns right now.
              </div>
            ) : (
              <div className="space-y-3">
                {stats.overdueList.map((p) => {
                  const guardianAlertSent = p.notifications?.some(
                    (n) => n.eventKey === 'OVERDUE' && n.status === 'SENT'
                  );
                  return (
                    <div
                      key={p.id}
                      className="p-4 rounded-xl border border-red-300 bg-red-50/50 dark:border-red-900 dark:bg-red-950/25 flex flex-wrap items-center justify-between gap-4"
                    >
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-bold text-sm text-slate-900 dark:text-white">
                            {p.student.firstName} {p.student.lastName}
                          </span>
                          <span className="font-mono text-slate-500">
                            ({p.student.regNumber} &bull; {p.student.classArm.label})
                          </span>
                          <span className="px-2 py-0.5 rounded-full bg-red-700 text-white font-bold text-[10px]">
                            {p.overdueLabel || 'Overdue'}
                          </span>
                        </div>
                        <div className="text-slate-700 dark:text-slate-300">
                          <strong>Pass:</strong> <span className="font-mono">{p.passNumber}</span> &bull;{' '}
                          <strong>Departed:</strong>{' '}
                          {p.departedAt ? formatDisplayDateTime(p.departedAt) : '—'} &bull;{' '}
                          <strong>Expected return:</strong>{' '}
                          {p.expectedReturnAt ? formatDisplayDateTime(p.expectedReturnAt) : '—'}
                        </div>
                        <div className="text-[11px] text-slate-600 dark:text-slate-400">
                          <strong>Approved by:</strong> {p.approvedBy?.name ?? 'N/A'} &bull;{' '}
                          <strong>Parent alert:</strong>{' '}
                          {guardianAlertSent ? (
                            <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
                              In-app overdue alert sent
                            </span>
                          ) : (
                            <span className="text-amber-700 dark:text-amber-300 font-semibold">
                              Not yet sent
                            </span>
                          )}
                        </div>
                        {p.followUpNotes && (
                          <div className="text-[11px] text-amber-800 dark:text-amber-200 font-semibold">
                            Follow-up note: {p.followUpNotes}
                          </div>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            void handlePassAction(p, 'RECORD_FOLLOWUP', { notifyOverdue: true })
                          }
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-red-700 text-white font-semibold"
                        >
                          <Bell className="h-3.5 w-3.5" aria-hidden="true" />
                          Notify parent and admin
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handlePassAction(p, 'RECORD_FOLLOWUP')}
                          className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-semibold"
                        >
                          Record follow-up
                        </button>
                        <button
                          type="button"
                          onClick={() => setSlipPass(p)}
                          className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-semibold"
                        >
                          View Details
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* 9. GATE PASS COMPLETE SEARCHABLE HISTORY */}
      {activeTab === 'HISTORY' && canApprove && (
        <div className="space-y-4">
          {renderFilterToolbar(true)}
          {renderPassTable(historyList, 'history')}
        </div>
      )}

      {/* 10. GATE SCANNER DESK */}
      {activeTab === 'SCANNER' && (
        <GateScannerDesk checkedOutPasses={checkedOutPasses} onMovementRecorded={loadData} />
      )}

      {/* 11. GATE PASS SETTINGS & POLICY */}
      {activeTab === 'SETTINGS' && canApprove && (
        <form
          onSubmit={handleSaveSettings}
          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 max-w-3xl space-y-5 text-xs"
        >
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-pearl-700 dark:text-pearl-300" />
              Gate Pass Policy &amp; Notification Configuration
            </h2>
            <p className="text-slate-500 mt-0.5">
              Configure which departure categories require mandatory parent authorization before approval.
            </p>
          </div>

          <div>
            <div className="font-bold text-slate-700 dark:text-slate-200 mb-2">
              Categories requiring mandatory parent consent
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {GATE_PASS_CATEGORIES.map((cat) => {
                const checked = policyDraft.mandatoryParentCategories.includes(cat);
                return (
                  <label
                    key={cat}
                    className="flex items-center gap-2 p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        setPolicyDraft((prev) => ({
                          ...prev,
                          mandatoryParentCategories: checked
                            ? prev.mandatoryParentCategories.filter((c) => c !== cat)
                            : [...prev.mandatoryParentCategories, cat],
                        }))
                      }
                    />
                    <span>{CATEGORY_LABELS[cat]}</span>
                  </label>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-200 dark:border-slate-800">
            <div>
              <label htmlFor="gate-pass-default-hours" className="block font-semibold mb-1">
                Default validity window (hours)
              </label>
              <input
                id="gate-pass-default-hours"
                type="number"
                min={1}
                max={168}
                required
                value={policyDraft.defaultValidityHours}
                onChange={(e) =>
                  setPolicyDraft((prev) => ({
                    ...prev,
                    defaultValidityHours: Number(e.target.value) || 8,
                  }))
                }
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
              />
            </div>
          </div>

          <div className="space-y-2.5 pt-2 border-t border-slate-200 dark:border-slate-800">
            <label className="flex items-start gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={policyDraft.allowEmergencyAdminOverride}
                onChange={(e) =>
                  setPolicyDraft((prev) => ({
                    ...prev,
                    allowEmergencyAdminOverride: e.target.checked,
                  }))
                }
                className="mt-0.5"
              />
              <span>
                <strong>Allow emergency admin consent waiver</strong> — Lets authorised administrators approve urgent passes without prior parent portal consent when a documented waiver reason is recorded.
              </span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={policyDraft.notifyGuardiansOnDeparture}
                onChange={(e) =>
                  setPolicyDraft((prev) => ({
                    ...prev,
                    notifyGuardiansOnDeparture: e.target.checked,
                  }))
                }
              />
              <span>Send in-app notification to parents when a student exits the school gate</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={policyDraft.notifyGuardiansOnReturn}
                onChange={(e) =>
                  setPolicyDraft((prev) => ({
                    ...prev,
                    notifyGuardiansOnReturn: e.target.checked,
                  }))
                }
              />
              <span>Send in-app notification to parents when a student returns to school</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={policyDraft.notifyOnOverdue}
                onChange={(e) =>
                  setPolicyDraft((prev) => ({
                    ...prev,
                    notifyOnOverdue: e.target.checked,
                  }))
                }
              />
              <span>Enable overdue return alerts</span>
            </label>
          </div>

          <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-[11px] text-slate-600 dark:text-slate-300">
            <strong>Notification delivery:</strong> Alerts are sent immediately via in-app messages and the notification bell. External SMS, WhatsApp, or email requires configuring a delivery provider.
          </div>

          <button
            type="submit"
            disabled={busy}
            className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-lg bg-pearl-800 hover:bg-pearl-700 disabled:opacity-50 text-white font-semibold"
          >
            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
            {busy ? 'Saving policy...' : 'Save policy'}
          </button>
        </form>
      )}

      {/* Printable QR Slip Modal */}
      {slipPass && (
        <GatePassSlipModal
          pass={slipPass}
          schoolName={school?.name ?? 'Pearlville Secondary School'}
          schoolLogoUrl={school?.logoUrl}
          onClose={() => setSlipPass(null)}
        />
      )}

      {passModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="gate-pass-action-modal-title"
          className="fixed inset-0 z-50 bg-slate-950/70 flex items-center justify-center p-4"
        >
          <form
            onSubmit={submitPassModal}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-md w-full p-5 space-y-4 shadow-xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3
                  id="gate-pass-action-modal-title"
                  className="text-sm font-bold text-slate-900 dark:text-white"
                >
                  {passModal.kind === 'CORRECT_MOVEMENT'
                    ? 'Add movement correction note'
                    : passModal.action === 'APPROVE'
                    ? 'Approve gate pass'
                    : passModal.action === 'REJECT'
                    ? 'Reject gate pass'
                    : passModal.action === 'REVOKE'
                    ? 'Revoke approved gate pass'
                    : passModal.action === 'REQUEST_INFO'
                    ? 'Request additional information'
                    : passModal.action === 'AUTHORIZE_GUARDIAN'
                    ? 'Verify parent consent'
                    : passModal.action === 'RECORD_FOLLOWUP'
                    ? 'Record overdue follow-up'
                    : 'Cancel gate pass request?'}
                </h3>
                <p className="text-xs text-slate-500 mt-1">
                  {passModal.kind === 'CORRECT_MOVEMENT'
                    ? 'Original gate timestamps remain unchanged; corrections are logged.'
                    : `${passModal.pass.passNumber} · ${passModal.pass.student.firstName} ${passModal.pass.student.lastName}`}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPassModal(null)}
                aria-label="Close modal"
                className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            {passModal.kind === 'CORRECT_MOVEMENT' ? (
              <div>
                <label
                  htmlFor="gate-pass-modal-primary"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                >
                  Remark correction
                </label>
                <textarea
                  id="gate-pass-modal-primary"
                  required
                  rows={3}
                  value={passModal.primaryText}
                  onChange={(e) =>
                    setPassModal({ ...passModal, primaryText: e.target.value })
                  }
                  placeholder="Enter authorised correction remark"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
                />
              </div>
            ) : passModal.action === 'CANCEL' ? (
              <p className="text-xs text-slate-600 dark:text-slate-300">
                Cancel this gate pass request? Cancelled requests cannot be approved or scanned at the gate.
              </p>
            ) : passModal.action === 'APPROVE' ? (
              <div className="space-y-3">
                {passModal.pass.requiresGuardianAuth &&
                  !passModal.pass.guardianAuthorized && (
                    <div>
                      <label
                        htmlFor="gate-pass-modal-primary"
                        className="block text-xs font-semibold text-amber-800 dark:text-amber-300 mb-1"
                      >
                        Emergency consent waiver reason (parent consent not yet received)
                      </label>
                      <input
                        id="gate-pass-modal-primary"
                        type="text"
                        required
                        value={passModal.primaryText}
                        onChange={(e) =>
                          setPassModal({ ...passModal, primaryText: e.target.value })
                        }
                        className="w-full px-3 py-2 rounded-lg border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-800 text-xs"
                      />
                    </div>
                  )}
                <div>
                  <label
                    htmlFor="gate-pass-modal-secondary"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Approval comment (optional)
                  </label>
                  <input
                    id="gate-pass-modal-secondary"
                    type="text"
                    value={passModal.secondaryText}
                    onChange={(e) =>
                      setPassModal({ ...passModal, secondaryText: e.target.value })
                    }
                    placeholder="Optional note for staff or parents"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
                  />
                </div>
              </div>
            ) : (
              <div>
                <label
                  htmlFor="gate-pass-modal-primary"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                >
                  {passModal.action === 'REJECT'
                    ? 'Rejection reason'
                    : passModal.action === 'REVOKE'
                    ? 'Revocation reason'
                    : passModal.action === 'REQUEST_INFO'
                    ? 'Information required'
                    : passModal.action === 'AUTHORIZE_GUARDIAN'
                    ? 'Parent verification note'
                    : 'Overdue return follow-up note'}
                </label>
                <textarea
                  id="gate-pass-modal-primary"
                  required
                  rows={3}
                  value={passModal.primaryText}
                  onChange={(e) =>
                    setPassModal({ ...passModal, primaryText: e.target.value })
                  }
                  placeholder={
                    passModal.action === 'RECORD_FOLLOWUP'
                      ? 'e.g. Called parent at 16:15'
                      : passModal.action === 'REQUEST_INFO'
                      ? 'Specify the details needed from the parent or requester'
                      : undefined
                  }
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
                />
              </div>
            )}

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPassModal(null)}
                className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold"
              >
                Close
              </button>
              <button
                type="submit"
                disabled={busy}
                className={`px-4 py-1.5 rounded-lg text-xs font-semibold text-white disabled:opacity-50 ${
                  passModal.kind === 'PASS_ACTION' &&
                  (passModal.action === 'REJECT' ||
                    passModal.action === 'REVOKE' ||
                    passModal.action === 'CANCEL')
                    ? 'bg-red-700 hover:bg-red-800'
                    : 'bg-pearl-800 hover:bg-pearl-700'
                }`}
              >
                {passModal.kind === 'CORRECT_MOVEMENT'
                  ? 'Save correction'
                  : passModal.action === 'APPROVE'
                  ? 'Approve pass'
                  : passModal.action === 'REJECT'
                  ? 'Reject pass'
                  : passModal.action === 'REVOKE'
                  ? 'Revoke pass'
                  : passModal.action === 'REQUEST_INFO'
                  ? 'Send request'
                  : passModal.action === 'AUTHORIZE_GUARDIAN'
                  ? 'Verify consent'
                  : passModal.action === 'RECORD_FOLLOWUP'
                  ? 'Save follow-up'
                  : 'Cancel pass'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
