'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  Bell,
  Cake,
  Calendar,
  CheckCircle2,
  Clock,
  Download,
  FileText,
  History,
  LayoutDashboard,
  Megaphone,
  Play,
  Plus,
  RefreshCw,
  Send,
  Settings,
  Sparkles,
  Trash2,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import { downloadCsvFile, toCsv } from '@/lib/csv-utils';
import { formatDisplayDateTime, getStatusLabel, pluralise } from '@/lib/ui-badges';
import {
  BirthdayCardDesigner,
  type BirthdayCardRow,
  type BirthdayCardTemplateRow,
} from './BirthdayCardDesigner';

type BirthdayTab =
  | 'OVERVIEW'
  | 'TODAY'
  | 'UPCOMING'
  | 'STUDENTS'
  | 'STAFF'
  | 'CALENDAR'
  | 'TEMPLATES'
  | 'CARDS'
  | 'HISTORY'
  | 'SETTINGS';

interface BirthdayPerson {
  personType: 'STUDENT' | 'STAFF';
  id: string;
  firstName: string;
  fullName: string;
  code: string | null;
  category: string;
  classArmId: string | null;
  classArmLabel: string | null;
  departmentId: string | null;
  departmentName: string | null;
  position: string;
  isActive: boolean;
  profileStatus: string;
  isBoarder: boolean;
  hasPhoto: boolean;
  photoUrl: string | null;
  dobStatus: 'VALID' | 'MISSING_DOB' | 'INVALID_DOB';
  birthMonth: number | null;
  birthDay: number | null;
  isLeapDay: boolean;
  birthdayLabel: string | null;
  celebrationYear: number | null;
  observedMonth: number | null;
  observedDay: number | null;
  observedDateKey: string | null;
  observedLabel: string | null;
  daysUntil: number | null;
  isToday: boolean;
  isThisWeek: boolean;
  isThisMonth: boolean;
  guardianOptIn: boolean;
  guardianAnnouncementOptIn: boolean;
  allowBirthdayNotice: boolean;
  guardianCount: number;
  guardianNames: string[];
  messageStatus: string | null;
  latestCardId: string | null;
}

interface TemplateRow {
  id: string;
  name: string;
  category: string;
  subject: string;
  body: string;
  isDefault: boolean;
  isSystem: boolean;
  active: boolean;
}

interface NotificationRow {
  id: string;
  personType: string;
  studentId: string | null;
  staffId: string | null;
  celebrationYear: number;
  reminderType: string;
  offsetDays: number;
  recipientCategory: string;
  recipientLabel: string;
  templateName: string | null;
  channel: string;
  subject: string;
  messageBody: string;
  approvalStatus: string;
  deliveryStatus: string;
  scheduledFor: string;
  sentAt: string | null;
  failureReason: string | null;
  retryCount: number;
  createdAt: string;
  approvedBy?: { id: string; name: string } | null;
  createdBy?: { id: string; name: string } | null;
}

interface AnnouncementRow {
  id: string;
  announcementType: string;
  audienceScope: string;
  classArmId: string | null;
  title: string;
  body: string;
  celebrationDateKey: string;
  showOnAdminDashboard: boolean;
  showOnStaffDashboard: boolean;
  showOnParentDashboard: boolean;
  showOnNoticeboard: boolean;
  status: string;
  linkedAnnouncementId: string | null;
  publishedAt: string | null;
  createdAt: string;
}

interface JobRunRow {
  id: string;
  runDateKey: string;
  triggerSource: string;
  status: string;
  studentsDetected: number;
  staffDetected: number;
  missingDobCount: number;
  remindersPrepared: number;
  notificationsSent: number;
  notificationsFailed: number;
  notificationsSkipped: number;
  errorMessage: string | null;
  startedAt: string;
  finishedAt: string | null;
  triggeredBy?: { name: string } | null;
}

interface BirthdayPayload {
  school: {
    id: string;
    name: string;
    officialSchoolName?: string;
    code: string;
    hasLogo: boolean;
    logoUrl: string | null;
  };
  authoritySeals?: {
    defaultStudentSeal?: {
      stampId?: string;
      stampVersionId?: string;
      stampVersionNumber?: number;
      code?: string;
      name?: string;
      markType?: string;
      sourceMode?: string;
      officialSchoolNameSnapshot?: string;
      renderedSvg?: string | null;
      imageDataUrl?: string | null;
      widthPx?: number;
      heightPx?: number;
      opacity?: number;
      placement?: string;
    } | null;
    defaultStaffSeal?: {
      stampId?: string;
      stampVersionId?: string;
      stampVersionNumber?: number;
      code?: string;
      name?: string;
      markType?: string;
      sourceMode?: string;
      officialSchoolNameSnapshot?: string;
      renderedSvg?: string | null;
      imageDataUrl?: string | null;
      widthPx?: number;
      heightPx?: number;
      opacity?: number;
      placement?: string;
    } | null;
  } | null;
  today: {
    year: number;
    month: number;
    day: number;
    hour: number;
    dateKey: string;
  };
  permissions: {
    canView: boolean;
    canManageTemplates: boolean;
    canGenerateCards: boolean;
    canApproveMessages: boolean;
    canScheduleMessages: boolean;
    canSendMessages: boolean;
    canViewHistory: boolean;
    canManageSettings: boolean;
  };
  settings: {
    timezone: string;
    leapYearRule: 'FEB_28' | 'MAR_01';
    reminderDaysBefore: number[];
    autoDetectEnabled: boolean;
    autoApproveStudentMessages: boolean;
    autoApproveStaffMessages: boolean;
    autoSendInAppNotifications: boolean;
    enabledChannels: string[];
    requireGuardianPreferenceForStudents: boolean;
    includeInactiveStudents: boolean;
    includeFormerStaff: boolean;
    studentPrivacyMode: 'MONTH_DAY_ONLY' | 'FIRST_NAME_ONLY';
    announcementVisibility: {
      adminDashboard: boolean;
      staffDashboard: boolean;
      parentDashboard: boolean;
      noticeboard: boolean;
    };
    announcementAutoPublish: boolean;
    cronHourLocal: number;
    defaultSignatoryName: string;
    defaultSignatoryTitle: string;
  };
  channelStatuses: Array<{
    channel: string;
    label: string;
    configured: boolean;
    requiresExternalSetup: boolean;
    statusNote: string;
  }>;
  stats: {
    todayCount: number;
    thisWeekCount: number;
    thisMonthCount: number;
    studentTodayCount: number;
    staffTodayCount: number;
    studentTotalCount: number;
    staffTotalCount: number;
    missingDobCount: number;
    scheduledCount: number;
    awaitingApprovalCount: number;
    sentCount: number;
    failedCount: number;
  };
  people: BirthdayPerson[];
  classArms: Array<{ id: string; label: string }>;
  departments: Array<{ id: string; name: string; category: string }>;
  sessions: Array<{ id: string; label: string }>;
  templates: TemplateRow[];
  cardTemplates: BirthdayCardTemplateRow[];
  cards: BirthdayCardRow[];
  notifications: NotificationRow[];
  announcements: AnnouncementRow[];
  jobRuns: JobRunRow[];
}

const MONTH_OPTIONS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const PLACEHOLDER_TOKENS = [
  '{{firstName}}',
  '{{fullName}}',
  '{{class}}',
  '{{department}}',
  '{{position}}',
  '{{birthdayDate}}',
  '{{schoolName}}',
];

function statusPillClass(status: string): string {
  if (status === 'SENT' || status === 'DELIVERED' || status === 'APPROVED' || status === 'PUBLISHED') {
    return 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800';
  }
  if (status === 'FAILED' || status === 'REJECTED' || status === 'INVALID_DOB') {
    return 'bg-red-50 text-red-700 border-red-200 dark:bg-red-950/40 dark:text-red-300 dark:border-red-900';
  }
  if (status === 'PENDING_APPROVAL' || status === 'MISSING_DOB' || status === 'DRAFT') {
    return 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800';
  }
  return 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700';
}

export function BirthdayManager({
  canEditStaffProfiles = false,
}: {
  canEditStaffProfiles?: boolean;
}) {
  const [data, setData] = useState<BirthdayPayload | null>(null);
  const [activeTab, setActiveTab] = useState<BirthdayTab>('OVERVIEW');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Filters
  const [personTypeFilter, setPersonTypeFilter] = useState<'ALL' | 'STUDENT' | 'STAFF'>('ALL');
  const [staffCategoryFilter, setStaffCategoryFilter] = useState('ALL');
  const [monthFilter, setMonthFilter] = useState('');
  const [dateFilter, setDateFilter] = useState('');
  const [classArmIdFilter, setClassArmIdFilter] = useState('');
  const [departmentIdFilter, setDepartmentIdFilter] = useState('');
  const [sessionIdFilter, setSessionIdFilter] = useState('');
  const [dobFilter, setDobFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [includeHistorical, setIncludeHistorical] = useState(false);

  // Calendar state
  const [calendarMonth, setCalendarMonth] = useState<number>(1);
  const [calendarYear, setCalendarYear] = useState<number>(2026);
  const [calendarAudience, setCalendarAudience] = useState<'ALL' | 'STUDENT' | 'STAFF'>('ALL');
  const [selectedCalendarDay, setSelectedCalendarDay] = useState<number | null>(null);

  // Message composer & template editor
  const [composerPersonKey, setComposerPersonKey] = useState('');
  const [composerTemplateId, setComposerTemplateId] = useState('');
  const [composerSubject, setComposerSubject] = useState('');
  const [composerBody, setComposerBody] = useState('');
  const [composerChannel, setComposerChannel] = useState('IN_APP');
  const [composerScheduledFor, setComposerScheduledFor] = useState('');
  const [previewResult, setPreviewResult] = useState<{
    renderedSubject: string;
    renderedBody: string;
    unresolvedTokens: string[];
  } | null>(null);

  const [newTplName, setNewTplName] = useState('');
  const [newTplCategory, setNewTplCategory] = useState('STUDENT');
  const [newTplSubject, setNewTplSubject] = useState('');
  const [newTplBody, setNewTplBody] = useState('');
  const [newTplDefault, setNewTplDefault] = useState(false);

  // Card Studio handoff
  const [cardPersonKey, setCardPersonKey] = useState<string | undefined>(undefined);

  // Staff inline DOB setter
  const [staffDobEditId, setStaffDobEditId] = useState<string | null>(null);
  const [staffDobValue, setStaffDobValue] = useState('');

  // History filters
  const [historyChannelFilter, setHistoryChannelFilter] = useState('ALL');
  const [historyStatusFilter, setHistoryStatusFilter] = useState('ALL');
  const [historySearch, setHistorySearch] = useState('');

  // Announcements composer
  const [roundupType, setRoundupType] = useState<'TODAY' | 'WEEKLY' | 'STAFF' | 'STUDENT'>('TODAY');
  const [annScope, setAnnScope] = useState<'ALL' | 'STAFF_ONLY' | 'CLASS_ARM'>('ALL');
  const [annClassArmId, setAnnClassArmId] = useState('');
  const [annPublishNow, setAnnPublishNow] = useState(false);

  // Settings form state (synced on load)
  const [settingsDraft, setSettingsDraft] = useState<BirthdayPayload['settings'] | null>(null);
  const [busyAction, setBusyAction] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (personTypeFilter !== 'ALL') params.set('personType', personTypeFilter);
      if (staffCategoryFilter !== 'ALL') params.set('staffCategory', staffCategoryFilter);
      if (monthFilter) params.set('month', monthFilter);
      if (dateFilter) params.set('date', dateFilter);
      if (classArmIdFilter) params.set('classArmId', classArmIdFilter);
      if (departmentIdFilter) params.set('departmentId', departmentIdFilter);
      if (sessionIdFilter) params.set('sessionId', sessionIdFilter);
      if (dobFilter !== 'ALL') params.set('dobFilter', dobFilter);
      if (search.trim()) params.set('search', search.trim());
      if (includeHistorical) params.set('includeHistorical', '1');

      const res = await fetch(`/api/birthdays?${params.toString()}`);
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        setError(json?.error || 'Could not load birthday management workspace.');
        return;
      }
      const payload = json as BirthdayPayload;
      setData(payload);
      setCalendarMonth((prev) => (prev === 1 && payload.today.month !== 1 ? payload.today.month : prev));
      setCalendarYear(payload.today.year);
      setSelectedCalendarDay((prev) => prev ?? payload.today.day);
      setSettingsDraft(payload.settings);
    } catch {
      setError('Network error while loading birthday workspace.');
    } finally {
      setLoading(false);
    }
  }, [
    personTypeFilter,
    staffCategoryFilter,
    monthFilter,
    dateFilter,
    classArmIdFilter,
    departmentIdFilter,
    sessionIdFilter,
    dobFilter,
    search,
    includeHistorical,
  ]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) void loadData();
    });
    return () => {
      active = false;
    };
  }, [loadData]);

  const people = useMemo(() => data?.people ?? [], [data]);
  const validPeople = useMemo(() => people.filter((p) => p.dobStatus === 'VALID'), [people]);
  const todayPeople = useMemo(() => validPeople.filter((p) => p.isToday), [validPeople]);
  const upcomingPeople = useMemo(
    () => validPeople.filter((p) => (p.daysUntil ?? 999) <= 30),
    [validPeople]
  );
  const studentPeople = useMemo(
    () => people.filter((p) => p.personType === 'STUDENT'),
    [people]
  );
  const staffPeople = useMemo(() => people.filter((p) => p.personType === 'STAFF'), [people]);
  const missingDobList = useMemo(
    () => people.filter((p) => p.dobStatus !== 'VALID'),
    [people]
  );

  // Calendar grid builder for (calendarYear, calendarMonth)
  const calendarDays = useMemo(() => {
    const firstWeekday = new Date(Date.UTC(calendarYear, calendarMonth - 1, 1)).getUTCDay();
    const daysInMonth = new Date(Date.UTC(calendarYear, calendarMonth, 0)).getUTCDate();
    const leap = (calendarYear % 4 === 0 && calendarYear % 100 !== 0) || calendarYear % 400 === 0;
    const rule = data?.settings.leapYearRule ?? 'FEB_28';

    const byDay = new Map<number, BirthdayPerson[]>();
    for (const p of validPeople) {
      if (calendarAudience !== 'ALL' && p.personType !== calendarAudience) continue;
      if (!p.birthMonth || !p.birthDay) continue;
      let effMonth = p.birthMonth;
      let effDay = p.birthDay;
      if (p.birthMonth === 2 && p.birthDay === 29 && !leap) {
        if (rule === 'MAR_01') {
          effMonth = 3;
          effDay = 1;
        } else {
          effMonth = 2;
          effDay = 28;
        }
      }
      if (effMonth === calendarMonth) {
        const list = byDay.get(effDay) ?? [];
        list.push(p);
        byDay.set(effDay, list);
      }
    }

    const cells: Array<{ day: number | null; people: BirthdayPerson[] }> = [];
    for (let i = 0; i < firstWeekday; i++) cells.push({ day: null, people: [] });
    for (let d = 1; d <= daysInMonth; d++) {
      cells.push({ day: d, people: byDay.get(d) ?? [] });
    }
    return { cells, byDay };
  }, [calendarYear, calendarMonth, calendarAudience, validPeople, data?.settings.leapYearRule]);

  const openMessageComposer = (person: BirthdayPerson) => {
    const key = `${person.personType}:${person.id}`;
    setComposerPersonKey(key);
    const cat =
      person.personType === 'STUDENT'
        ? 'STUDENT'
        : person.category === 'TEACHING'
          ? 'TEACHER'
          : 'NON_TEACHING';
    const matchedTpl =
      data?.templates.find((t) => t.category === cat && t.active && t.isDefault) ??
      data?.templates.find((t) => t.category === cat && t.active) ??
      data?.templates[0];
    if (matchedTpl) {
      setComposerTemplateId(matchedTpl.id);
      setComposerSubject(matchedTpl.subject);
      setComposerBody(matchedTpl.body);
    }
    setPreviewResult(null);
    setActiveTab('TEMPLATES');
  };

  const openCardStudio = (person: BirthdayPerson) => {
    setCardPersonKey(`${person.personType}:${person.id}`);
    setActiveTab('CARDS');
  };

  const handleRunPreview = async (subj = composerSubject, bodyTxt = composerBody) => {
    if (!composerPersonKey) {
      setError('Select a student or staff member to preview the personalized message.');
      return;
    }
    const [pType, pId] = composerPersonKey.split(':');
    const res = await fetch('/api/birthdays/templates', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'PREVIEW',
        personType: pType,
        personId: pId,
        subject: subj,
        body: bodyTxt,
      }),
    });
    if (res.ok) {
      const prev = await res.json();
      setPreviewResult(prev);
    }
  };

  const handleScheduleOrSendMessage = async (opts: {
    approveImmediately: boolean;
    sendNow: boolean;
  }) => {
    if (!composerPersonKey) {
      setError('Select a recipient first.');
      return;
    }
    const [pType, pId] = composerPersonKey.split(':');
    setBusyAction(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch('/api/birthdays/notifications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          personType: pType,
          personId: pId,
          templateId: composerTemplateId || null,
          channel: composerChannel,
          subject: composerSubject,
          messageBody: composerBody,
          scheduledFor: composerScheduledFor ? new Date(composerScheduledFor).toISOString() : undefined,
          approveImmediately: opts.approveImmediately,
          sendNow: opts.sendNow,
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        setError(json?.error || 'Could not process birthday notification.');
        return;
      }
      setNotice(
        `Birthday message recorded (${json.notification.approvalStatus} / ${json.notification.deliveryStatus}).`
      );
      await loadData();
    } finally {
      setBusyAction(false);
    }
  };

  const handleCreateTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTplName.trim() || !newTplSubject.trim() || !newTplBody.trim()) return;
    setBusyAction(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch('/api/birthdays/templates', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: newTplName,
          category: newTplCategory,
          subject: newTplSubject,
          body: newTplBody,
          isDefault: newTplDefault,
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        setError(json?.error || 'Could not create template.');
        return;
      }
      setNewTplName('');
      setNewTplSubject('');
      setNewTplBody('');
      setNewTplDefault(false);
      setNotice(`Saved custom birthday template "${json.template.name}".`);
      await loadData();
    } finally {
      setBusyAction(false);
    }
  };

  const handleTemplateAction = async (
    id: string,
    mode: 'DELETE' | 'SET_DEFAULT' | 'TOGGLE_ACTIVE',
    active?: boolean
  ) => {
    setBusyAction(true);
    setError(null);
    try {
      const res =
        mode === 'DELETE'
          ? await fetch(`/api/birthdays/templates?id=${encodeURIComponent(id)}`, { method: 'DELETE' })
          : await fetch('/api/birthdays/templates', {
              method: 'PATCH',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(
                mode === 'SET_DEFAULT' ? { id, isDefault: true } : { id, active: !active }
              ),
            });
      if (!res.ok) {
        const j = await res.json().catch(() => null);
        setError(j?.error || 'Template update failed.');
      } else {
        await loadData();
      }
    } finally {
      setBusyAction(false);
    }
  };

  const handleNotificationAction = async (
    id: string,
    action: 'APPROVE' | 'REJECT' | 'SEND' | 'RETRY' | 'CANCEL' | 'APPROVE_AND_SEND'
  ) => {
    setBusyAction(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch('/api/birthdays/notifications', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, action }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        setError(json?.error || `Action ${action} failed.`);
      } else {
        setNotice(
          `Notification updated: ${json.notification?.deliveryStatus ?? 'Done'}${
            json.notification?.failureReason ? ` — ${json.notification.failureReason}` : ''
          }`
        );
        await loadData();
      }
    } finally {
      setBusyAction(false);
    }
  };

  const handleSaveStaffDob = async (staffId: string) => {
    if (!staffDobValue) return;
    setBusyAction(true);
    setError(null);
    try {
      const res = await fetch('/api/admin/staff', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ staffId, dateOfBirth: staffDobValue }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        setError(json?.error || 'Failed to update staff date of birth.');
      } else {
        setStaffDobEditId(null);
        setStaffDobValue('');
        setNotice('Staff date of birth updated cleanly.');
        await loadData();
      }
    } finally {
      setBusyAction(false);
    }
  };

  const handleGenerateAnnouncement = async () => {
    setBusyAction(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch('/api/birthdays/announcements', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'GENERATE_ROUNDUP',
          announcementType: roundupType,
          audienceScope: annScope,
          classArmId: annScope === 'CLASS_ARM' ? annClassArmId : null,
          publishNow: annPublishNow,
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        setError(json?.error || 'Could not generate birthday announcement.');
      } else {
        setNotice(
          annPublishNow
            ? `Published birthday announcement "${json.announcement.title}".`
            : `Saved draft birthday announcement "${json.announcement.title}".`
        );
        await loadData();
      }
    } finally {
      setBusyAction(false);
    }
  };

  const handleAnnouncementAction = async (
    id: string,
    action: 'APPROVE' | 'PUBLISH' | 'ARCHIVE' | 'DELETE'
  ) => {
    setBusyAction(true);
    setError(null);
    try {
      const res =
        action === 'DELETE'
          ? await fetch(`/api/birthdays/announcements?id=${encodeURIComponent(id)}`, {
              method: 'DELETE',
            })
          : await fetch('/api/birthdays/announcements', {
              method: 'PATCH',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ id, action }),
            });
      if (!res.ok) {
        const j = await res.json().catch(() => null);
        setError(j?.error || 'Failed to update announcement.');
      } else {
        await loadData();
      }
    } finally {
      setBusyAction(false);
    }
  };

  const handleRunAutomationNow = async () => {
    setBusyAction(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch('/api/birthdays/cron', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: 'MANUAL' }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        setError(json?.error || 'Failed to run birthday automation job.');
      } else {
        const summary = json?.summaries?.[0];
        setNotice(
          summary
            ? `Automation finished (${summary.runDateKey}): ${pluralise(summary.studentsDetected, 'student')}, ${summary.staffDetected} staff detected; ${summary.remindersPrepared} prepared, ${summary.notificationsSent} sent.`
            : 'Birthday automation run completed.'
        );
        await loadData();
      }
    } finally {
      setBusyAction(false);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settingsDraft) return;
    setBusyAction(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch('/api/birthdays/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(settingsDraft),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        setError(json?.error || 'Failed to save birthday settings.');
      } else {
        setNotice('Birthday settings and scheduler policy saved.');
        await loadData();
      }
    } finally {
      setBusyAction(false);
    }
  };

  const handleExportPeopleCsv = () => {
    const csv = toCsv(
      ['Type', 'Full Name', 'Code', 'Class/Department', 'Position', 'Birthday', 'Days Until', 'DOB Status', 'Notification Status'],
      people.map((p) => [
        p.personType,
        p.fullName,
        p.code ?? '',
        p.classArmLabel ?? p.departmentName ?? '',
        p.position,
        p.observedLabel ?? 'Missing',
        p.daysUntil !== null ? String(p.daysUntil) : '',
        p.dobStatus,
        p.messageStatus ?? '',
      ])
    );
    downloadCsvFile(`vsw-birthdays-${data?.today.dateKey || 'export'}.csv`, csv);
  };

  const handleExportHistoryCsv = () => {
    const rows = data?.notifications ?? [];
    const csv = toCsv(
      ['Recipient', 'Category', 'Channel', 'Approval', 'Delivery Status', 'Template', 'Scheduled For', 'Sent At', 'Failure Reason', 'Approver'],
      rows.map((n) => [
        n.recipientLabel,
        n.recipientCategory,
        n.channel,
        n.approvalStatus,
        n.deliveryStatus,
        n.templateName ?? '',
        n.scheduledFor,
        n.sentAt ?? '',
        n.failureReason ?? '',
        n.approvedBy?.name ?? '',
      ])
    );
    downloadCsvFile(`vsw-birthday-notifications-${data?.today.dateKey || 'log'}.csv`, csv);
  };

  if (loading && !data) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 text-sm text-slate-500">
        Loading Staff &amp; Student Birthday Management...
      </div>
    );
  }

  if (!data) {
    return (
      <div className="bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 rounded-xl p-6 text-sm text-red-700 dark:text-red-300">
        {error || 'Could not load birthday module.'}
      </div>
    );
  }

  const { perms, stats } = { perms: data.permissions, stats: data.stats };

  const visibleTabs: Array<{ key: BirthdayTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { key: 'OVERVIEW', label: 'Birthday Overview', icon: LayoutDashboard },
    ...(perms.canView || perms.canScheduleMessages || perms.canSendMessages
      ? [
          { key: 'TODAY' as BirthdayTab, label: `Today (${stats.todayCount})`, icon: Cake },
          { key: 'UPCOMING' as BirthdayTab, label: `Upcoming (${stats.thisWeekCount})`, icon: Clock },
          { key: 'STUDENTS' as BirthdayTab, label: 'Student Birthdays', icon: Users },
          { key: 'STAFF' as BirthdayTab, label: 'Staff Birthdays', icon: Users },
          { key: 'CALENDAR' as BirthdayTab, label: 'Birthday Calendar', icon: Calendar },
        ]
      : []),
    ...(perms.canManageTemplates || perms.canScheduleMessages || perms.canSendMessages
      ? [{ key: 'TEMPLATES' as BirthdayTab, label: 'Message Templates', icon: FileText }]
      : []),
    ...(perms.canGenerateCards || perms.canView
      ? [{ key: 'CARDS' as BirthdayTab, label: 'Birthday Card Designer', icon: Sparkles }]
      : []),
    ...(perms.canViewHistory || perms.canApproveMessages || perms.canSendMessages
      ? [{ key: 'HISTORY' as BirthdayTab, label: 'Notification History', icon: History }]
      : []),
    ...(perms.canManageSettings
      ? [{ key: 'SETTINGS' as BirthdayTab, label: 'Birthday Settings', icon: Settings }]
      : []),
  ];

  const filteredHistory = (data.notifications ?? []).filter((n) => {
    if (historyChannelFilter !== 'ALL' && n.channel !== historyChannelFilter) return false;
    if (historyStatusFilter !== 'ALL' && n.deliveryStatus !== historyStatusFilter && n.approvalStatus !== historyStatusFilter) {
      return false;
    }
    if (historySearch.trim()) {
      const q = historySearch.trim().toLowerCase();
      if (
        !n.recipientLabel.toLowerCase().includes(q) &&
        !n.subject.toLowerCase().includes(q) &&
        !(n.templateName || '').toLowerCase().includes(q)
      ) {
        return false;
      }
    }
    return true;
  });

  const renderPersonRowActions = (p: BirthdayPerson) => (
    <div className="flex flex-wrap items-center justify-end gap-1.5">
      {(perms.canScheduleMessages || perms.canSendMessages) && (
        <button
          type="button"
          onClick={() => openMessageComposer(p)}
          className="px-2.5 py-1 rounded border border-pearl-300 dark:border-pearl-700 text-pearl-800 dark:text-pearl-300 text-[11px] font-semibold hover:bg-pearl-50 dark:hover:bg-pearl-950/30"
        >
          Message
        </button>
      )}
      {perms.canGenerateCards && (
        <button
          type="button"
          onClick={() => openCardStudio(p)}
          className="px-2.5 py-1 rounded bg-pearl-800 hover:bg-pearl-700 text-white text-[11px] font-semibold"
        >
          Card
        </button>
      )}
      {p.personType === 'STUDENT' && (
        <Link
          href={`/dashboard/admin/students/${p.id}`}
          className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 text-[11px] font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
        >
          Profile
        </Link>
      )}
    </div>
  );

  return (
    <div className="space-y-6">
      {/* Top Status & Tab Ribbon */}
      <div className="no-print bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 px-1">
          <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
            <Cake className="h-4 w-4 text-amber-600" />
            <span>
              School Local Date: <strong>{data.today.dateKey}</strong> ({data.settings.timezone}) &bull; Leap Policy:{' '}
              <strong>{data.settings.leapYearRule === 'MAR_01' ? 'Mar 01' : 'Feb 28'}</strong>
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            {(perms.canManageSettings || perms.canSendMessages) && (
              <button
                type="button"
                disabled={busyAction}
                onClick={handleRunAutomationNow}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-pearl-800 hover:bg-pearl-700 text-white font-semibold disabled:opacity-50"
              >
                <Play className="h-3.5 w-3.5" aria-hidden="true" />
                Run reminders now
              </button>
            )}
            <button
              type="button"
              onClick={handleExportPeopleCsv}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </button>
            <button
              type="button"
              onClick={loadData}
              aria-label="Refresh birthday records"
              title="Refresh"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {visibleTabs.map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.key}
                type="button"
                onClick={() => {
                  setActiveTab(t.key);
                  if (t.key !== 'UPCOMING' && personTypeFilter !== 'ALL') {
                    setPersonTypeFilter('ALL');
                  }
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                  activeTab === t.key
                    ? 'bg-pearl-800 text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="no-print p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300 flex items-center justify-between gap-2"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setError(null)}
            aria-label="Dismiss error"
            className="p-0.5 rounded hover:bg-red-100 dark:hover:bg-red-900/40"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}
      {notice && (
        <div
          role="status"
          className="no-print p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-800 dark:text-emerald-200 flex items-center justify-between gap-2"
        >
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            aria-label="Dismiss notice"
            className="p-0.5 rounded hover:bg-emerald-100 dark:hover:bg-emerald-900/40"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Shared Multi-Axis Filter Ribbon for Directory Views */}
      {['UPCOMING', 'STUDENTS', 'STAFF'].includes(activeTab) && (
        <div className="no-print bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <input
            type="text"
            aria-label="Search birthdays"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, reg/staff code, class..."
            className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
          />
          <select
            aria-label="Filter by month"
            value={monthFilter}
            onChange={(e) => setMonthFilter(e.target.value)}
            className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
          >
            <option value="">All months</option>
            {MONTH_OPTIONS.map((m, idx) => (
              <option key={m} value={String(idx + 1)}>
                {m}
              </option>
            ))}
          </select>
          <select
            aria-label="Filter by class arm"
            value={classArmIdFilter}
            onChange={(e) => setClassArmIdFilter(e.target.value)}
            className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
          >
            <option value="">All classes</option>
            {data.classArms.map((c) => (
              <option key={c.id} value={c.id}>
                Class: {c.label}
              </option>
            ))}
          </select>
          <select
            aria-label="Filter by department"
            value={departmentIdFilter}
            onChange={(e) => setDepartmentIdFilter(e.target.value)}
            className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
          >
            <option value="">All departments</option>
            {data.departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name} ({d.category})
              </option>
            ))}
          </select>
          <select
            aria-label="Filter by academic session"
            value={sessionIdFilter}
            onChange={(e) => setSessionIdFilter(e.target.value)}
            className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
          >
            <option value="">All academic sessions</option>
            {data.sessions.map((s) => (
              <option key={s.id} value={s.id}>
                Session: {s.label}
              </option>
            ))}
          </select>
          <select
            aria-label="Filter by staff category"
            value={staffCategoryFilter}
            onChange={(e) => setStaffCategoryFilter(e.target.value)}
            className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
          >
            <option value="ALL">All staff categories</option>
            <option value="TEACHING">Teaching staff</option>
            <option value="NON_TEACHING">Non-teaching staff</option>
            <option value="ADMINISTRATION">Administration</option>
          </select>
          {activeTab === 'UPCOMING' && (
            <select
              aria-label="Filter by student or staff"
              value={personTypeFilter}
              onChange={(e) =>
                setPersonTypeFilter(e.target.value as 'ALL' | 'STUDENT' | 'STAFF')
              }
              className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
            >
              <option value="ALL">All students and staff</option>
              <option value="STUDENT">Students only</option>
              <option value="STAFF">Staff only</option>
            </select>
          )}
          <select
            aria-label="Filter by date of birth status"
            value={dobFilter}
            onChange={(e) => setDobFilter(e.target.value)}
            className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
          >
            <option value="ALL">All DOB states</option>
            <option value="VALID">Valid birthdays only</option>
            <option value="MISSING">Missing DOB only</option>
            <option value="INVALID">Invalid DOB only</option>
          </select>
          <div className="flex items-center justify-between gap-2 px-1">
            <label className="flex items-center gap-1.5 font-semibold text-slate-600 dark:text-slate-300">
              <input
                type="checkbox"
                checked={includeHistorical}
                onChange={(e) => setIncludeHistorical(e.target.checked)}
              />
              Include former / inactive
            </label>
            <input
              type="date"
              aria-label="Filter by specific calendar date"
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value)}
              title="Filter specific calendar date"
              className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px]"
            />
          </div>
        </div>
      )}

      {/* 1. OVERVIEW TAB */}
      {activeTab === 'OVERVIEW' && (
        <div className="space-y-6">
          <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
              <div className="text-xs font-semibold text-slate-500">Birthdays Today</div>
              <div className="text-2xl font-bold text-slate-900 dark:text-white mt-1">
                {stats.todayCount}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                {stats.studentTodayCount} students &bull; {stats.staffTodayCount} staff
              </div>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
              <div className="text-xs font-semibold text-slate-500">This Week / Month</div>
              <div className="text-2xl font-bold text-slate-900 dark:text-white mt-1">
                {stats.thisWeekCount} / {stats.thisMonthCount}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                {stats.studentTotalCount} students &bull; {stats.staffTotalCount} staff tracked
              </div>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
              <div className="text-xs font-semibold text-slate-500">Scheduled &amp; Awaiting Approval</div>
              <div className="text-2xl font-bold text-slate-900 dark:text-white mt-1">
                {stats.scheduledCount + stats.awaitingApprovalCount}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                {stats.awaitingApprovalCount} awaiting approval &bull; {stats.sentCount} sent
              </div>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
              <div className="text-xs font-semibold text-slate-500">Failed / Missing DOB Flags</div>
              <div
                className={`text-2xl font-bold mt-1 ${
                  stats.failedCount > 0 || stats.missingDobCount > 0
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-emerald-600'
                }`}
              >
                {stats.failedCount} / {stats.missingDobCount}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                {stats.failedCount} failed deliveries &bull; {stats.missingDobCount} missing/invalid DOB
              </div>
            </div>
          </section>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Internal Birthday Announcements Controller */}
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Megaphone className="h-4 w-4 text-pearl-700 dark:text-pearl-300" />
                  Internal Birthday Announcements
                </h3>
                <span className="text-[11px] text-slate-400">Respects parent &amp; student opt-ins</span>
              </div>

              {(perms.canScheduleMessages || perms.canApproveMessages || perms.canSendMessages) && (
                <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-3 text-xs">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <select
                      aria-label="Birthday roundup type"
                      value={roundupType}
                      onChange={(e) =>
                        setRoundupType(e.target.value as 'TODAY' | 'WEEKLY' | 'STAFF' | 'STUDENT')
                      }
                      className="px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                    >
                      <option value="TODAY">Today&apos;s spotlight</option>
                      <option value="WEEKLY">Weekly roll of honour</option>
                      <option value="STAFF">Staff birthdays</option>
                      <option value="STUDENT">Student birthdays</option>
                    </select>
                    <select
                      aria-label="Birthday announcement audience"
                      value={annScope}
                      onChange={(e) =>
                        setAnnScope(e.target.value as 'ALL' | 'STAFF_ONLY' | 'CLASS_ARM')
                      }
                      className="px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                    >
                      <option value="ALL">School-wide</option>
                      <option value="STAFF_ONLY">Staff only</option>
                      <option value="CLASS_ARM">Specific class arm</option>
                    </select>
                    {annScope === 'CLASS_ARM' && (
                      <select
                        aria-label="Target class arm"
                        value={annClassArmId}
                        onChange={(e) => setAnnClassArmId(e.target.value)}
                        className="px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                      >
                        <option value="">Select class...</option>
                        {data.classArms.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.label}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    {perms.canApproveMessages && perms.canSendMessages && (
                      <label className="flex items-center gap-1.5 font-semibold text-slate-600 dark:text-slate-300">
                        <input
                          type="checkbox"
                          checked={annPublishNow}
                          onChange={(e) => setAnnPublishNow(e.target.checked)}
                        />
                        Publish immediately to enabled dashboards
                      </label>
                    )}
                    <button
                      type="button"
                      disabled={busyAction}
                      onClick={handleGenerateAnnouncement}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-pearl-800 hover:bg-pearl-700 text-white font-semibold disabled:opacity-50"
                    >
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      Generate announcement
                    </button>
                  </div>
                </div>
              )}

              <div className="space-y-2.5 max-h-72 overflow-y-auto">
                {data.announcements.length === 0 ? (
                  <p className="text-xs text-slate-500">No birthday announcements yet.</p>
                ) : (
                  data.announcements.map((a) => (
                    <div
                      key={a.id}
                      className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 space-y-1.5 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-slate-900 dark:text-white">{a.title}</span>
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${statusPillClass(a.status)}`}>
                          {getStatusLabel(a.status)}
                        </span>
                      </div>
                      <p className="text-slate-600 dark:text-slate-300 whitespace-pre-wrap">{a.body}</p>
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] text-slate-400">
                        <span>
                          {getStatusLabel(a.announcementType)} &bull; {a.celebrationDateKey} &bull; Dashboards:{' '}
                          {[
                            a.showOnAdminDashboard && 'Admin',
                            a.showOnStaffDashboard && 'Staff',
                            a.showOnParentDashboard && 'Parent',
                            a.showOnNoticeboard && 'Noticeboard',
                          ]
                            .filter(Boolean)
                            .join(', ')}
                        </span>
                        <div className="flex items-center gap-2">
                          {a.status === 'DRAFT' && perms.canApproveMessages && (
                            <button
                              type="button"
                              onClick={() => handleAnnouncementAction(a.id, 'APPROVE')}
                              className="text-emerald-700 dark:text-emerald-400 font-semibold hover:underline"
                            >
                              Approve
                            </button>
                          )}
                          {a.status !== 'PUBLISHED' &&
                            a.status !== 'ARCHIVED' &&
                            perms.canSendMessages && (
                              <button
                                type="button"
                                onClick={() => handleAnnouncementAction(a.id, 'PUBLISH')}
                                className="text-pearl-700 dark:text-pearl-300 font-semibold hover:underline"
                              >
                                Publish
                              </button>
                            )}
                          {a.status !== 'ARCHIVED' && perms.canApproveMessages && (
                            <button
                              type="button"
                              onClick={() => handleAnnouncementAction(a.id, 'ARCHIVE')}
                              className="text-slate-500 hover:underline"
                            >
                              Archive
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Channel Capabilities & Missing DOB Alerts */}
            <div className="space-y-4">
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Bell className="h-4 w-4 text-amber-600" />
                  Communication Channels Status
                </h3>
                <div className="space-y-2">
                  {data.channelStatuses.map((ch) => (
                    <div
                      key={ch.channel}
                      className="flex items-start justify-between gap-3 p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 text-xs"
                    >
                      <div>
                        <div className="font-semibold text-slate-900 dark:text-white">
                          {ch.label} ({ch.channel})
                        </div>
                        <div className="text-[11px] text-slate-500">{ch.statusNote}</div>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold border shrink-0 ${
                          ch.configured
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : 'bg-slate-100 text-slate-600 border-slate-300 dark:bg-slate-800 dark:text-slate-400'
                        }`}
                      >
                        {ch.configured ? 'LIVE' : 'UNCONFIGURED'}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {missingDobList.length > 0 && (
                <div className="bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-xl p-4 space-y-2">
                  <div className="flex items-center justify-between text-xs font-bold text-amber-900 dark:text-amber-200">
                    <span className="flex items-center gap-1.5">
                      <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                      {pluralise(missingDobList.length, 'profile')} missing date of birth
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setDobFilter('MISSING');
                        setActiveTab('STAFF');
                      }}
                      className="underline"
                    >
                      Review profiles
                    </button>
                  </div>
                  <p className="text-[11px] text-amber-800 dark:text-amber-300">
                    Dates of birth are never auto-invented. Update staff DOBs directly under Staff Birthdays or student dossiers.
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 2. TODAY'S BIRTHDAYS TAB */}
      {activeTab === 'TODAY' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Cake className="h-5 w-5 text-amber-600" />
              Today&apos;s Celebrants ({todayPeople.length})
            </h3>
            <span className="text-xs text-slate-500">{data.today.dateKey}</span>
          </div>

          {todayPeople.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500">
              No student or staff birthdays fall on {data.today.dateKey}. Check Upcoming Birthdays or the Birthday Calendar.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {todayPeople.map((p) => (
                <div
                  key={`${p.personType}:${p.id}`}
                  className="p-4 rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50/40 dark:bg-amber-950/20 flex flex-col justify-between gap-3"
                >
                  <div className="flex items-center gap-3">
                    {p.hasPhoto && p.photoUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={p.photoUrl}
                        alt={p.fullName}
                        className="h-12 w-12 rounded-full object-cover border border-amber-300 shrink-0"
                      />
                    ) : (
                      <div className="h-12 w-12 rounded-full bg-pearl-800 text-white font-bold flex items-center justify-center shrink-0">
                        {p.firstName[0]}
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-slate-900 dark:text-white truncate">
                        {p.fullName}
                      </div>
                      <div className="text-xs text-slate-600 dark:text-slate-300 truncate">
                        {p.personType === 'STUDENT'
                          ? `${p.classArmLabel} • ${p.isBoarder ? 'Boarder' : 'Day'}`
                          : `${p.position}${p.departmentName ? ` • ${p.departmentName}` : ''}`}
                      </div>
                      <div className="text-[11px] text-amber-700 dark:text-amber-300 font-semibold">
                        {p.observedLabel}
                        {!p.guardianOptIn && p.personType === 'STUDENT' ? ' • Parent opted out' : ''}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center justify-between pt-2 border-t border-amber-200/70 dark:border-amber-800/50">
                    <span className="text-[11px] text-slate-500">
                      {p.messageStatus || 'No message queued yet'}
                    </span>
                    {renderPersonRowActions(p)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 3. UPCOMING, 4. STUDENTS & 5. STAFF TABLES */}
      {['UPCOMING', 'STUDENTS', 'STAFF'].includes(activeTab) && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              {activeTab === 'UPCOMING'
                ? `Upcoming Birthdays Within 30 Days (${upcomingPeople.length})`
                : activeTab === 'STUDENTS'
                  ? `Student Birthdays Directory (${studentPeople.length})`
                  : `Teaching & Non-Teaching Staff Birthdays (${staffPeople.length})`}
            </h3>
            <span className="text-xs text-slate-500">Full birth years omitted for privacy</span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 dark:bg-slate-800/60 uppercase text-[11px] text-slate-500">
                <tr>
                  <th className="px-4 py-3">Person</th>
                  <th className="px-4 py-3">
                    {activeTab === 'STUDENTS' ? 'Class & Arm' : 'Role / Class / Dept'}
                  </th>
                  <th className="px-4 py-3">Birthday (Month &amp; Day)</th>
                  <th className="px-4 py-3">Prefs / Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {(activeTab === 'UPCOMING'
                  ? upcomingPeople
                  : activeTab === 'STUDENTS'
                    ? studentPeople
                    : staffPeople
                ).map((p) => (
                  <tr key={`${p.personType}:${p.id}`}>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2.5">
                        {p.hasPhoto && p.photoUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={p.photoUrl}
                            alt={p.fullName}
                            className="h-8 w-8 rounded-full object-cover border border-slate-200 shrink-0"
                          />
                        ) : (
                          <div className="h-8 w-8 rounded-full bg-pearl-100 dark:bg-pearl-900 text-pearl-800 dark:text-pearl-200 font-bold flex items-center justify-center shrink-0">
                            {p.firstName[0]}
                          </div>
                        )}
                        <div>
                          <div className="font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                            {p.fullName}
                            {!p.isActive && (
                              <span className="px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-700 text-[10px]">
                                {p.profileStatus}
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {p.personType} {p.code ? `• ${p.code}` : ''}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      {p.personType === 'STUDENT' ? (
                        <div>
                          <div className="font-medium">{p.classArmLabel}</div>
                          <div className="text-[11px] text-slate-400">
                            {p.isBoarder ? 'Boarder' : 'Day Student'}
                          </div>
                        </div>
                      ) : (
                        <div>
                          <div className="font-medium">{p.position}</div>
                          <div className="text-[11px] text-slate-400">
                            {p.category}
                            {p.departmentName ? ` • ${p.departmentName}` : ''}
                          </div>
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      {p.dobStatus === 'VALID' ? (
                        <div>
                          <span className="font-semibold text-slate-900 dark:text-white">
                            {p.observedLabel}
                          </span>
                          <div className="text-[11px] text-pearl-700 dark:text-pearl-300 tabular-nums">
                            {p.isToday
                              ? 'Today!'
                              : p.daysUntil !== null
                              ? `In ${pluralise(p.daysUntil, 'day')}`
                              : '—'}
                          </div>
                        </div>
                      ) : (
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${statusPillClass(
                            p.dobStatus
                          )}`}
                        >
                          {getStatusLabel(p.dobStatus)}
                        </span>
                      )}

                      {p.personType === 'STAFF' && canEditStaffProfiles && staffDobEditId === p.id && (
                        <div className="mt-1.5 flex items-center gap-1">
                          <label htmlFor={`bday-staff-dob-${p.id}`} className="sr-only">
                            Staff date of birth
                          </label>
                          <input
                            id={`bday-staff-dob-${p.id}`}
                            type="date"
                            value={staffDobValue}
                            onChange={(e) => setStaffDobValue(e.target.value)}
                            className="px-2 py-0.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px]"
                          />
                          <button
                            type="button"
                            onClick={() => handleSaveStaffDob(p.id)}
                            className="px-2 py-0.5 rounded bg-pearl-800 text-white text-[10px] font-semibold"
                          >
                            Save
                          </button>
                          <button
                            type="button"
                            aria-label="Cancel editing date of birth"
                            onClick={() => setStaffDobEditId(null)}
                            className="px-1.5 py-0.5 rounded border text-[10px]"
                          >
                            <X className="h-3 w-3" aria-hidden="true" />
                          </button>
                        </div>
                      )}
                      {p.personType === 'STAFF' &&
                        canEditStaffProfiles &&
                        staffDobEditId !== p.id &&
                        p.dobStatus !== 'VALID' && (
                          <button
                            type="button"
                            onClick={() => {
                              setStaffDobEditId(p.id);
                              setStaffDobValue('');
                            }}
                            className="block mt-1 text-[11px] text-pearl-700 dark:text-pearl-300 font-semibold hover:underline"
                          >
                            Set date of birth
                          </button>
                        )}
                    </td>
                    <td className="px-4 py-3">
                      <div className="text-[11px]">
                        {p.personType === 'STUDENT' && (
                          <span
                            className={
                              p.guardianOptIn && p.allowBirthdayNotice
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-amber-700 dark:text-amber-300 font-semibold'
                            }
                          >
                            {p.allowBirthdayNotice && p.guardianOptIn
                              ? `${pluralise(p.guardianCount, 'parent')} opted in`
                              : 'Opted out'}
                          </span>
                        )}
                        <div className="text-slate-500 mt-0.5">
                          {p.messageStatus || 'Not messaged yet'}
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right">{renderPersonRowActions(p)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 6. CALENDAR TAB */}
      {activeTab === 'CALENDAR' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <select
                  aria-label="Calendar month"
                  value={calendarMonth}
                  onChange={(e) => {
                    setCalendarMonth(Number(e.target.value));
                    setSelectedCalendarDay(1);
                  }}
                  className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold"
                >
                  {MONTH_OPTIONS.map((m, idx) => (
                    <option key={m} value={idx + 1}>
                      {m}
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  aria-label="Calendar year"
                  min={2020}
                  max={2040}
                  value={calendarYear}
                  onChange={(e) => setCalendarYear(Number(e.target.value) || data.today.year)}
                  className="w-24 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold"
                />
              </div>

              <div className="flex items-center gap-1.5 text-xs">
                {(['ALL', 'STUDENT', 'STAFF'] as const).map((aud) => (
                  <button
                    key={aud}
                    type="button"
                    aria-pressed={calendarAudience === aud}
                    onClick={() => setCalendarAudience(aud)}
                    className={`px-2.5 py-1 rounded-lg font-semibold ${
                      calendarAudience === aud
                        ? 'bg-pearl-800 text-white'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {aud === 'ALL' ? 'All' : aud === 'STUDENT' ? 'Students' : 'Staff'}
                  </button>
                ))}
              </div>
            </div>

            <div className="overflow-x-auto">
              <div className="min-w-[540px] space-y-1.5">
                <div className="grid grid-cols-7 gap-1.5 text-center text-[11px] font-bold text-slate-500">
                  {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
                    <div key={d} className="py-1">
                      {d}
                    </div>
                  ))}
                </div>
                <div className="grid grid-cols-7 gap-1.5">
                  {calendarDays.cells.map((cell, idx) => {
                    if (!cell.day) {
                      return <div key={`empty-${idx}`} className="h-20 rounded-lg bg-slate-50/50 dark:bg-slate-900/30" />;
                    }
                    const isSelected = selectedCalendarDay === cell.day;
                    const isTodayCell =
                      calendarYear === data.today.year &&
                      calendarMonth === data.today.month &&
                      cell.day === data.today.day;
                    return (
                      <button
                        key={`day-${cell.day}`}
                        type="button"
                        onClick={() => setSelectedCalendarDay(cell.day)}
                        className={`h-20 p-1.5 rounded-lg border text-left flex flex-col justify-between transition ${
                          isSelected
                            ? 'border-pearl-700 bg-pearl-50 dark:bg-pearl-950/40'
                            : isTodayCell
                              ? 'border-amber-400 bg-amber-50/60 dark:bg-amber-950/30'
                              : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                        }`}
                      >
                        <span className="text-[11px] font-bold text-slate-800 dark:text-slate-200">
                          {cell.day}
                        </span>
                        {cell.people.length > 0 && (
                          <span className="px-1.5 py-0.5 rounded bg-pearl-800 text-white text-[10px] font-bold w-fit">
                            {cell.people.length} Bday
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              {selectedCalendarDay
                ? `${MONTH_OPTIONS[calendarMonth - 1]} ${selectedCalendarDay} Celebrants`
                : 'Select a Calendar Day'}
            </h3>
            {selectedCalendarDay ? (
              (calendarDays.byDay.get(selectedCalendarDay) ?? []).length === 0 ? (
                <p className="text-xs text-slate-500">No birthdays scheduled on this day.</p>
              ) : (
                <div className="space-y-2.5">
                  {(calendarDays.byDay.get(selectedCalendarDay) ?? []).map((p) => (
                    <div
                      key={`${p.personType}:${p.id}`}
                      className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 space-y-2"
                    >
                      <div>
                        <div className="text-xs font-bold text-slate-900 dark:text-white">
                          {p.fullName}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {p.personType} &bull; {p.classArmLabel || p.position}
                          {p.isLeapDay ? ' • Feb 29 Leap Birthday' : ''}
                        </div>
                      </div>
                      {renderPersonRowActions(p)}
                    </div>
                  ))}
                </div>
              )
            ) : null}
          </div>
        </div>
      )}

      {/* 7. TEMPLATES & PERSONALIZED MESSAGE GENERATOR */}
      {activeTab === 'TEMPLATES' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Send className="h-4 w-4 text-pearl-700 dark:text-pearl-300" aria-hidden="true" />
              Personalised birthday message generator
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label
                  htmlFor="bday-msg-celebrant"
                  className="block font-semibold text-slate-600 dark:text-slate-300 mb-1"
                >
                  Select celebrant
                </label>
                <select
                  id="bday-msg-celebrant"
                  value={composerPersonKey}
                  onChange={(e) => {
                    setComposerPersonKey(e.target.value);
                    setPreviewResult(null);
                  }}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                >
                  <option value="">Choose student or staff...</option>
                  {people.map((p) => (
                    <option key={`${p.personType}:${p.id}`} value={`${p.personType}:${p.id}`}>
                      [{p.personType === 'STUDENT' ? 'Student' : 'Staff'}] {p.fullName} ({p.classArmLabel || p.position})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label
                  htmlFor="bday-msg-template"
                  className="block font-semibold text-slate-600 dark:text-slate-300 mb-1"
                >
                  Apply template
                </label>
                <select
                  id="bday-msg-template"
                  value={composerTemplateId}
                  onChange={(e) => {
                    const tplId = e.target.value;
                    setComposerTemplateId(tplId);
                    const t = data.templates.find((item) => item.id === tplId);
                    if (t) {
                      setComposerSubject(t.subject);
                      setComposerBody(t.body);
                      setPreviewResult(null);
                    }
                  }}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                >
                  <option value="">Custom message...</option>
                  {data.templates
                    .filter((t) => t.active)
                    .map((t) => (
                      <option key={t.id} value={t.id}>
                        [{getStatusLabel(t.category)}] {t.name}
                      </option>
                    ))}
                </select>
              </div>
            </div>

            <div className="space-y-2 text-xs">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-slate-500">Insert placeholder:</span>
                {PLACEHOLDER_TOKENS.map((tok) => (
                  <button
                    key={tok}
                    type="button"
                    onClick={() => setComposerBody((prev) => `${prev}${prev ? ' ' : ''}${tok}`)}
                    className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 hover:bg-pearl-100 dark:hover:bg-pearl-900 font-mono text-[11px]"
                  >
                    {tok}
                  </button>
                ))}
              </div>
              <input
                type="text"
                aria-label="Message subject"
                value={composerSubject}
                onChange={(e) => setComposerSubject(e.target.value)}
                placeholder="Message subject"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
              />
              <textarea
                rows={4}
                aria-label="Birthday greeting message"
                value={composerBody}
                onChange={(e) => setComposerBody(e.target.value)}
                placeholder="Write birthday greeting message..."
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label
                  htmlFor="bday-msg-channel"
                  className="block font-semibold text-slate-600 dark:text-slate-300 mb-1"
                >
                  Delivery channel
                </label>
                <select
                  id="bday-msg-channel"
                  value={composerChannel}
                  onChange={(e) => setComposerChannel(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                >
                  {data.channelStatuses.map((c) => (
                    <option key={c.channel} value={c.channel}>
                      {c.label} {!c.configured ? '(Unconfigured)' : '(Live)'}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label
                  htmlFor="bday-msg-schedule"
                  className="block font-semibold text-slate-600 dark:text-slate-300 mb-1"
                >
                  Schedule time (optional — blank sends now)
                </label>
                <input
                  id="bday-msg-schedule"
                  type="datetime-local"
                  value={composerScheduledFor}
                  onChange={(e) => setComposerScheduledFor(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
              </div>
            </div>

            {previewResult && (
              <div
                className={`p-3 rounded-lg border text-xs space-y-1 ${
                  previewResult.unresolvedTokens.length > 0
                    ? 'bg-red-50 border-red-200 text-red-800'
                    : 'bg-slate-50 dark:bg-slate-800/70 border-slate-200 dark:border-slate-700'
                }`}
              >
                <div className="font-bold">Resolved Preview: {previewResult.renderedSubject}</div>
                <p className="whitespace-pre-wrap">{previewResult.renderedBody}</p>
                {previewResult.unresolvedTokens.length > 0 && (
                  <div className="font-bold text-red-700">
                    Blocked unresolved tokens: {previewResult.unresolvedTokens.join(', ')}
                  </div>
                )}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2 text-xs">
              <button
                type="button"
                onClick={() => handleRunPreview()}
                className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                Preview Resolved Message
              </button>
              {perms.canScheduleMessages && (
                <button
                  type="button"
                  disabled={busyAction}
                  onClick={() =>
                    handleScheduleOrSendMessage({ approveImmediately: false, sendNow: false })
                  }
                  className="px-3 py-2 rounded-lg border border-pearl-300 dark:border-pearl-700 text-pearl-800 dark:text-pearl-300 font-semibold"
                >
                  Schedule (Pending Approval)
                </button>
              )}
              {perms.canScheduleMessages && perms.canApproveMessages && (
                <button
                  type="button"
                  disabled={busyAction}
                  onClick={() =>
                    handleScheduleOrSendMessage({ approveImmediately: true, sendNow: false })
                  }
                  className="px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-white font-semibold"
                >
                  Approve &amp; Schedule
                </button>
              )}
              {perms.canApproveMessages && perms.canSendMessages && (
                <button
                  type="button"
                  disabled={busyAction}
                  onClick={() =>
                    handleScheduleOrSendMessage({ approveImmediately: true, sendNow: true })
                  }
                  className="px-3.5 py-2 rounded-lg bg-pearl-800 hover:bg-pearl-700 text-white font-semibold"
                >
                  Approve &amp; Send Now
                </button>
              )}
            </div>
          </div>

          {/* Reusable Templates Library */}
          <div className="lg:col-span-5 space-y-4">
            {perms.canManageTemplates && (
              <form
                onSubmit={handleCreateTemplate}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3 text-xs"
              >
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Save new custom template
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="text"
                    aria-label="Template name"
                    required
                    placeholder="Template name"
                    value={newTplName}
                    onChange={(e) => setNewTplName(e.target.value)}
                    className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                  />
                  <select
                    aria-label="Template category"
                    value={newTplCategory}
                    onChange={(e) => setNewTplCategory(e.target.value)}
                    className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                  >
                    <option value="STUDENT">Student</option>
                    <option value="TEACHER">Teacher</option>
                    <option value="NON_TEACHING">Non-teaching staff</option>
                    <option value="SCHOOL_ANNOUNCEMENT">School announcement</option>
                  </select>
                </div>
                <input
                  type="text"
                  aria-label="Template subject"
                  required
                  placeholder="Subject (e.g. Happy Birthday {{firstName}}!)"
                  value={newTplSubject}
                  onChange={(e) => setNewTplSubject(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
                <textarea
                  rows={3}
                  aria-label="Template message body"
                  required
                  placeholder="Template body with placeholders..."
                  value={newTplBody}
                  onChange={(e) => setNewTplBody(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
                <div className="flex items-center justify-between">
                  <label className="flex items-center gap-1.5 font-semibold">
                    <input
                      type="checkbox"
                      checked={newTplDefault}
                      onChange={(e) => setNewTplDefault(e.target.checked)}
                    />
                    Set as category default
                  </label>
                  <button
                    type="submit"
                    disabled={busyAction}
                    className="px-3.5 py-1.5 rounded-lg bg-pearl-800 text-white font-semibold"
                  >
                    Save template
                  </button>
                </div>
              </form>
            )}

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-2.5 max-h-[30rem] overflow-y-auto">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Template library ({data.templates.length})
              </h3>
              {data.templates.map((t) => (
                <div
                  key={t.id}
                  className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 space-y-1 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-slate-900 dark:text-white">{t.name}</span>
                    <div className="flex items-center gap-1">
                      <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[10px]">
                        {getStatusLabel(t.category)}
                      </span>
                      {t.isDefault && (
                        <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 text-[10px] font-bold">
                          Default
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="text-[11px] font-medium text-pearl-700 dark:text-pearl-300">
                    {t.subject}
                  </div>
                  <p className="text-[11px] text-slate-500 line-clamp-2">{t.body}</p>
                  <div className="flex items-center justify-end gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setComposerTemplateId(t.id);
                        setComposerSubject(t.subject);
                        setComposerBody(t.body);
                      }}
                      className="text-pearl-700 dark:text-pearl-300 font-semibold hover:underline"
                    >
                      Use
                    </button>
                    {perms.canManageTemplates && !t.isDefault && (
                      <button
                        type="button"
                        onClick={() => handleTemplateAction(t.id, 'SET_DEFAULT')}
                        className="text-slate-600 hover:underline"
                      >
                        Make Default
                      </button>
                    )}
                    {perms.canManageTemplates && !t.isSystem && (
                      <button
                        type="button"
                        onClick={() => handleTemplateAction(t.id, 'DELETE')}
                        className="text-red-600 hover:underline inline-flex items-center gap-0.5"
                      >
                        <Trash2 className="h-3 w-3" />
                        Delete
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 8. BIRTHDAY CARD DESIGNER */}
      {activeTab === 'CARDS' && (
        <BirthdayCardDesigner
          school={data.school}
          people={people}
          cardTemplates={data.cardTemplates}
          cards={data.cards}
          authoritySeals={data.authoritySeals}
          defaultSignatoryName={data.settings.defaultSignatoryName}
          defaultSignatoryTitle={data.settings.defaultSignatoryTitle}
          canGenerate={perms.canGenerateCards}
          initialPersonKey={cardPersonKey}
          onSaved={loadData}
        />
      )}

      {/* 9. NOTIFICATION HISTORY & APPROVAL QUEUE */}
      {activeTab === 'HISTORY' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Birthday Communication &amp; Delivery History ({filteredHistory.length})
            </h3>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <input
                type="text"
                aria-label="Search delivery history"
                placeholder="Search recipient, subject..."
                value={historySearch}
                onChange={(e) => setHistorySearch(e.target.value)}
                className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
              />
              <select
                aria-label="Filter history by channel"
                value={historyChannelFilter}
                onChange={(e) => setHistoryChannelFilter(e.target.value)}
                className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
              >
                <option value="ALL">All channels</option>
                <option value="IN_APP">In-app message</option>
                <option value="ANNOUNCEMENT">Announcement</option>
                <option value="EMAIL">Email</option>
                <option value="SMS">SMS</option>
                <option value="WHATSAPP">WhatsApp</option>
              </select>
              <select
                aria-label="Filter history by delivery status"
                value={historyStatusFilter}
                onChange={(e) => setHistoryStatusFilter(e.target.value)}
                className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
              >
                <option value="ALL">All statuses</option>
                <option value="PENDING_APPROVAL">Pending approval</option>
                <option value="SCHEDULED">Scheduled</option>
                <option value="SENT">Sent</option>
                <option value="FAILED">Failed</option>
                <option value="SKIPPED">Skipped</option>
              </select>
              <button
                type="button"
                onClick={handleExportHistoryCsv}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                Export log CSV
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 dark:bg-slate-800/60 uppercase text-[11px] text-slate-500">
                <tr>
                  <th className="px-4 py-3">Recipient</th>
                  <th className="px-4 py-3">Template &amp; Channel</th>
                  <th className="px-4 py-3">Status &amp; Result</th>
                  <th className="px-4 py-3">Timestamps &amp; Approver</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {filteredHistory.map((n) => (
                  <tr key={n.id}>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900 dark:text-white">
                        {n.recipientLabel}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {n.recipientCategory} &bull; {n.reminderType}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium">{n.templateName || 'Custom Greeting'}</div>
                      <div className="text-[11px] text-pearl-700 dark:text-pearl-300">
                        {n.channel} &bull; {n.subject}
                      </div>
                    </td>
                    <td className="px-4 py-3 space-y-1">
                      <div className="flex flex-wrap gap-1">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${statusPillClass(n.approvalStatus)}`}>
                          {getStatusLabel(n.approvalStatus)}
                        </span>
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${statusPillClass(n.deliveryStatus)}`}>
                          {getStatusLabel(n.deliveryStatus)}
                        </span>
                      </div>
                      {n.failureReason && (
                        <div className="text-[11px] text-red-600 dark:text-red-400">
                          {n.failureReason}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-[11px] text-slate-500 tabular-nums">
                      <div>Scheduled: {formatDisplayDateTime(n.scheduledFor)}</div>
                      {n.sentAt && <div>Sent: {formatDisplayDateTime(n.sentAt)}</div>}
                      {n.approvedBy && <div>Approved: {n.approvedBy.name}</div>}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap space-x-1.5">
                      {n.approvalStatus === 'PENDING_APPROVAL' && perms.canApproveMessages && (
                        <>
                          <button
                            type="button"
                            onClick={() => handleNotificationAction(n.id, 'APPROVE')}
                            className="inline-flex items-center gap-0.5 px-2 py-1 rounded bg-emerald-700 text-white font-semibold"
                          >
                            <CheckCircle2 className="h-3 w-3" />
                            Approve
                          </button>
                          <button
                            type="button"
                            onClick={() => handleNotificationAction(n.id, 'REJECT')}
                            className="inline-flex items-center gap-0.5 px-2 py-1 rounded border border-red-300 text-red-700 font-semibold"
                          >
                            <XCircle className="h-3 w-3" />
                            Reject
                          </button>
                        </>
                      )}
                      {n.approvalStatus === 'APPROVED' &&
                        n.deliveryStatus === 'SCHEDULED' &&
                        perms.canSendMessages && (
                          <button
                            type="button"
                            onClick={() => handleNotificationAction(n.id, 'SEND')}
                            className="px-2.5 py-1 rounded bg-pearl-800 text-white font-semibold"
                          >
                            Send Now
                          </button>
                        )}
                      {n.deliveryStatus === 'FAILED' && perms.canSendMessages && (
                        <button
                          type="button"
                          onClick={() => handleNotificationAction(n.id, 'RETRY')}
                          className="px-2.5 py-1 rounded border border-amber-300 text-amber-800 font-semibold"
                        >
                          Retry
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 10. SETTINGS & AUTOMATION TAB */}
      {activeTab === 'SETTINGS' && settingsDraft && (
        <div className="space-y-6">
          <form
            onSubmit={handleSaveSettings}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-5 text-xs"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Birthday Detection, Privacy &amp; Scheduler Configuration
              </h3>
              <button
                type="submit"
                disabled={busyAction}
                className="px-4 py-2 rounded-lg bg-pearl-800 hover:bg-pearl-700 text-white font-semibold disabled:opacity-50"
              >
                {busyAction ? 'Saving...' : 'Save Birthday Settings'}
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label
                  htmlFor="bday-settings-tz"
                  className="block font-semibold text-slate-600 dark:text-slate-300 mb-1"
                >
                  School local time zone
                </label>
                <input
                  id="bday-settings-tz"
                  type="text"
                  value={settingsDraft.timezone}
                  onChange={(e) =>
                    setSettingsDraft({ ...settingsDraft, timezone: e.target.value })
                  }
                  placeholder="Africa/Lagos"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
              </div>

              <div>
                <label
                  htmlFor="bday-settings-leap"
                  className="block font-semibold text-slate-600 dark:text-slate-300 mb-1"
                >
                  Leap-year rule (29 Feb in non-leap years)
                </label>
                <select
                  id="bday-settings-leap"
                  value={settingsDraft.leapYearRule}
                  onChange={(e) =>
                    setSettingsDraft({
                      ...settingsDraft,
                      leapYearRule: e.target.value as 'FEB_28' | 'MAR_01',
                    })
                  }
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                >
                  <option value="FEB_28">Celebrate on 28 February</option>
                  <option value="MAR_01">Celebrate on 1 March</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="bday-settings-cron-hour"
                  className="block font-semibold text-slate-600 dark:text-slate-300 mb-1"
                >
                  Daily automation hour (0–23)
                </label>
                <input
                  id="bday-settings-cron-hour"
                  type="number"
                  min={0}
                  max={23}
                  value={settingsDraft.cronHourLocal}
                  onChange={(e) =>
                    setSettingsDraft({
                      ...settingsDraft,
                      cronHourLocal: Number(e.target.value),
                    })
                  }
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 space-y-2">
                <div className="font-bold text-slate-800 dark:text-slate-200">
                  Reminder Schedule Offsets (Days Before Birthday)
                </div>
                <div className="flex flex-wrap gap-3">
                  {[14, 7, 3, 1, 0].map((d) => {
                    const checked = settingsDraft.reminderDaysBefore.includes(d);
                    return (
                      <label key={d} className="flex items-center gap-1.5 font-semibold">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => {
                            const next = e.target.checked
                              ? [...settingsDraft.reminderDaysBefore, d]
                              : settingsDraft.reminderDaysBefore.filter((x) => x !== d);
                            setSettingsDraft({ ...settingsDraft, reminderDaysBefore: next });
                          }}
                        />
                        {d === 0 ? 'Birthday (same day)' : `${pluralise(d, 'day')} before`}
                      </label>
                    );
                  })}
                </div>
              </div>

              <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 space-y-2">
                <div className="font-bold text-slate-800 dark:text-slate-200">
                  Internal Announcement Visibility
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      ['adminDashboard', 'Admin Dashboard'],
                      ['staffDashboard', 'Teacher / Staff Portals'],
                      ['parentDashboard', 'Parent Portal'],
                      ['noticeboard', 'School Noticeboard'],
                    ] as const
                  ).map(([k, lbl]) => (
                    <label key={k} className="flex items-center gap-1.5 font-semibold">
                      <input
                        type="checkbox"
                        checked={settingsDraft.announcementVisibility[k]}
                        onChange={(e) =>
                          setSettingsDraft({
                            ...settingsDraft,
                            announcementVisibility: {
                              ...settingsDraft.announcementVisibility,
                              [k]: e.target.checked,
                            },
                          })
                        }
                      />
                      {lbl}
                    </label>
                  ))}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <label className="flex items-center gap-2 font-semibold">
                <input
                  type="checkbox"
                  checked={settingsDraft.autoDetectEnabled}
                  onChange={(e) =>
                    setSettingsDraft({ ...settingsDraft, autoDetectEnabled: e.target.checked })
                  }
                />
                Enable Automated Daily Detection
              </label>
              <label className="flex items-center gap-2 font-semibold">
                <input
                  type="checkbox"
                  checked={settingsDraft.requireGuardianPreferenceForStudents}
                  onChange={(e) =>
                    setSettingsDraft({
                      ...settingsDraft,
                      requireGuardianPreferenceForStudents: e.target.checked,
                    })
                  }
                />
                Require Parent Opt-In for Students
              </label>
              <label className="flex items-center gap-2 font-semibold">
                <input
                  type="checkbox"
                  checked={settingsDraft.autoSendInAppNotifications}
                  onChange={(e) =>
                    setSettingsDraft({
                      ...settingsDraft,
                      autoSendInAppNotifications: e.target.checked,
                    })
                  }
                />
                Auto-Dispatch Approved In-App Wishes
              </label>
              <label className="flex items-center gap-2 font-semibold">
                <input
                  type="checkbox"
                  checked={settingsDraft.autoApproveStudentMessages}
                  onChange={(e) =>
                    setSettingsDraft({
                      ...settingsDraft,
                      autoApproveStudentMessages: e.target.checked,
                    })
                  }
                />
                Auto-Approve Student Messages
              </label>
              <label className="flex items-center gap-2 font-semibold">
                <input
                  type="checkbox"
                  checked={settingsDraft.autoApproveStaffMessages}
                  onChange={(e) =>
                    setSettingsDraft({
                      ...settingsDraft,
                      autoApproveStaffMessages: e.target.checked,
                    })
                  }
                />
                Auto-Approve Staff Messages
              </label>
              <label className="flex items-center gap-2 font-semibold">
                <input
                  type="checkbox"
                  checked={settingsDraft.includeInactiveStudents}
                  onChange={(e) =>
                    setSettingsDraft({
                      ...settingsDraft,
                      includeInactiveStudents: e.target.checked,
                    })
                  }
                />
                Include Withdrawn / Graduated Students
              </label>
            </div>
          </form>

          {/* Job Execution Log */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Automated reminder runs ({data.jobRuns.length})
              </h3>
              <span className="text-[11px] text-slate-500">
                Runs on the configured daily school schedule
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 dark:bg-slate-800/60 uppercase text-[11px] text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Date</th>
                    <th className="px-4 py-3">Trigger</th>
                    <th className="px-4 py-3">Detected</th>
                    <th className="px-4 py-3">Notifications</th>
                    <th className="px-4 py-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {data.jobRuns.map((j) => (
                    <tr key={j.id}>
                      <td className="px-4 py-3 font-mono">{j.runDateKey}</td>
                      <td className="px-4 py-3">
                        {getStatusLabel(j.triggerSource)}
                        {j.triggeredBy ? ` (${j.triggeredBy.name})` : ''}
                      </td>
                      <td className="px-4 py-3">
                        {j.studentsDetected} students / {j.staffDetected} staff ({j.missingDobCount} missing date of birth)
                      </td>
                      <td className="px-4 py-3">
                        {j.remindersPrepared} prepared &bull; {j.notificationsSent} sent &bull; {j.notificationsSkipped} skipped &bull; {j.notificationsFailed} failed
                      </td>
                      <td className="px-4 py-3">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${statusPillClass(j.status === 'COMPLETED' ? 'APPROVED' : j.status)}`}>
                          {getStatusLabel(j.status)}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
