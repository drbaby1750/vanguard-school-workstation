'use client';

import React, { useMemo, useState } from 'react';
import { Palette, Save } from 'lucide-react';
import type { IdCardTemplateFieldsConfig, IdCardTemplateView } from '@/lib/id-cards';
import { IdCardVisual, type IdCardRecordView } from '@/components/id-cards/IdCardVisual';
import type { StampSnapshotView } from '@/components/authority-stamps/AuthorityStampMark';

export interface IdCardAuthoritySealsConfig {
  availableStamps: Array<{ id: string; code: string; name: string; markType: string }>;
  defaultStudentSeal: StampSnapshotView | null;
  defaultStaffSeal: StampSnapshotView | null;
  templateSeals: Record<string, StampSnapshotView | null>;
}

export function IdCardTemplateEditor({
  templates,
  schoolName,
  schoolCode,
  schoolAddress,
  schoolLogoUrl,
  sampleStudentCard,
  sampleStaffCard,
  authoritySeals,
  onSaved,
}: {
  templates: IdCardTemplateView[];
  schoolName: string;
  schoolCode: string;
  schoolAddress?: string;
  schoolLogoUrl?: string | null;
  sampleStudentCard?: IdCardRecordView | null;
  sampleStaffCard?: IdCardRecordView | null;
  authoritySeals?: IdCardAuthoritySealsConfig | null;
  onSaved: () => Promise<void> | void;
}) {
  const [selectedType, setSelectedType] = useState<'STUDENT' | 'STAFF'>('STUDENT');

  const baseTemplate = useMemo(
    () =>
      templates.find((t) => t.holderType === selectedType && t.isDefault) ??
      templates.find((t) => t.holderType === selectedType) ??
      null,
    [templates, selectedType]
  );

  const [drafts, setDrafts] = useState<Record<string, IdCardTemplateView>>({});
  const current: IdCardTemplateView = useMemo(() => {
    const existingDraft = drafts[selectedType];
    if (existingDraft) return existingDraft;
    if (baseTemplate) return baseTemplate;
    return {
      id: '',
      holderType: selectedType,
      name: selectedType === 'STUDENT' ? 'Standard Student ID Card' : 'Standard Staff ID Card',
      isDefault: true,
      schoolName,
      subtitle:
        selectedType === 'STUDENT'
          ? 'Official Student Identity Card'
          : 'Official Personnel Identity Card',
      primaryColor: selectedType === 'STUDENT' ? '#0d3091' : '#064e3b',
      accentColor: selectedType === 'STUDENT' ? '#d97706' : '#0d9488',
      backgroundColor: '#ffffff',
      textColor: '#0f172a',
      fontFamily: 'SANS',
      photoPlacement: 'LEFT',
      qrPlacement: 'BACK_RIGHT',
      fieldsConfig: {
        showLogo: true,
        showSession: selectedType === 'STUDENT',
        showClassArm: selectedType === 'STUDENT',
        showCategory: selectedType === 'STUDENT',
        showDepartment: selectedType === 'STAFF',
        showDesignation: selectedType === 'STAFF',
        showIssueDate: true,
        showExpiryDate: true,
        showSchoolAddress: true,
        showQrOnFront: false,
      },
      backHeader:
        selectedType === 'STUDENT'
          ? 'STUDENT IDENTITY VERIFICATION'
          : 'STAFF CREDENTIAL VERIFICATION',
      backFooterNote: `Property of ${schoolName}. Present on campus for verification.`,
      showAuthoritySeal: true,
      authorityStampId: null,
      sealPlacement: 'BACK_RIGHT',
      updatedAt: new Date().toISOString(),
    };
  }, [drafts, baseTemplate, selectedType, schoolName]);

  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sampleDates] = useState(() => ({
    issuedAt: new Date().toISOString(),
    expiresAt: new Date(Date.now() + 365 * 86400000).toISOString(),
  }));

  const updateCurrent = (patch: Partial<IdCardTemplateView>) => {
    setDrafts((prev) => ({
      ...prev,
      [selectedType]: { ...current, ...patch },
    }));
  };

  const toggleField = (field: keyof IdCardTemplateFieldsConfig) => {
    updateCurrent({
      fieldsConfig: {
        ...current.fieldsConfig,
        [field]: !current.fieldsConfig[field],
      },
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch('/api/id-cards/templates', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: current.id || undefined,
          holderType: selectedType,
          name: current.name,
          isDefault: true,
          schoolName: current.schoolName,
          subtitle: current.subtitle,
          primaryColor: current.primaryColor,
          accentColor: current.accentColor,
          backgroundColor: current.backgroundColor,
          textColor: current.textColor,
          fontFamily: current.fontFamily,
          photoPlacement: current.photoPlacement,
          qrPlacement: current.qrPlacement,
          fieldsConfig: current.fieldsConfig,
          backHeader: current.backHeader,
          backFooterNote: current.backFooterNote,
          showAuthoritySeal: current.showAuthoritySeal,
          authorityStampId: current.authorityStampId,
          sealPlacement: current.sealPlacement,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(data?.error || 'Could not save template.');
      } else {
        setNotice(`Saved ${selectedType.toLowerCase()} ID card template.`);
        setDrafts((prev) => {
          const copy = { ...prev };
          delete copy[selectedType];
          return copy;
        });
        await onSaved();
      }
    } catch {
      setError('Network error while saving template.');
    } finally {
      setSaving(false);
    }
  };

  const previewCard: IdCardRecordView = useMemo(() => {
    const real = selectedType === 'STUDENT' ? sampleStudentCard : sampleStaffCard;
    if (real) return real;
    return {
      id: 'preview-sample',
      holderType: selectedType,
      cardNumber: `${schoolCode}-${selectedType === 'STUDENT' ? 'STU' : 'STF'}-2026-0001`,
      status: 'ACTIVE',
      session: selectedType === 'STUDENT' ? { id: 'sample', label: '2025/2026' } : null,
      issuedAt: sampleDates.issuedAt,
      expiresAt: sampleDates.expiresAt,
      revokedAt: null,
      revokedReason: null,
      photoUrl: null,
      verificationCount: 0,
      lastVerifiedAt: null,
      qrSvg:
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 36 36" role="img" aria-label="Sample QR code"><rect width="36" height="36" fill="#fff"/><rect x="4" y="4" width="10" height="10" fill="#0d3091"/><rect x="22" y="4" width="10" height="10" fill="#0d3091"/><rect x="4" y="22" width="10" height="10" fill="#0d3091"/><rect x="17" y="17" width="6" height="6" fill="#0d3091"/></svg>',
      issuedBy: { id: 'admin', name: 'Preview' },
      revokedBy: null,
      student:
        selectedType === 'STUDENT'
          ? {
              id: 'sample-stu',
              firstName: 'Sample',
              lastName: 'Student',
              regNumber: `${schoolCode}-2026-001`,
              isBoarder: true,
              status: 'ACTIVE',
              classArmId: 'sample-arm',
              classArm: { id: 'sample-arm', label: 'JSS1A' },
              hostelAssignment: { house: { name: 'Unity House' } },
            }
          : null,
      staff:
        selectedType === 'STAFF'
          ? {
              id: 'sample-stf',
              name: 'Sample Staff Member',
              email: 'staff@school.edu.ng',
              staffCode: `${schoolCode}-EMP-1001`,
              role: 'TEACHER',
              staffType: 'TEACHING',
              jobTitle: 'Senior Subject Teacher',
              active: true,
              departmentId: 'sample-dept',
              department: { id: 'sample-dept', name: 'Sciences' },
            }
          : null,
    };
  }, [selectedType, sampleStudentCard, sampleStaffCard, schoolCode, sampleDates]);

  return (
    <div className="space-y-6">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Palette className="h-4 w-4 text-pearl-700 dark:text-pearl-300" />
              Card Templates &amp; Visual Layout Designer
            </h2>
            <p className="text-xs text-slate-500">
              Configure branding, colors, placement, and visible fields separately for students and staff.
            </p>
          </div>
          <div className="flex gap-2 text-xs">
            {(['STUDENT', 'STAFF'] as const).map((type) => (
              <button
                key={type}
                type="button"
                onClick={() => setSelectedType(type)}
                className={`px-3.5 py-2 rounded-lg font-semibold border ${
                  selectedType === type
                    ? 'bg-pearl-800 text-white border-pearl-800'
                    : 'border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                }`}
              >
                {type === 'STUDENT' ? 'Student Template' : 'Staff Template'}
              </button>
            ))}
          </div>
        </div>

        {error && (
          <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 text-xs text-red-700 dark:text-red-300">
            {error}
          </div>
        )}
        {notice && (
          <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 text-xs text-emerald-700 dark:text-emerald-300">
            {notice}
          </div>
        )}

        <form onSubmit={handleSave} className="grid grid-cols-1 xl:grid-cols-2 gap-6">
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="id-tpl-school-name"
                  className="block font-semibold text-slate-600 dark:text-slate-300 mb-1"
                >
                  Display school name
                </label>
                <input
                  id="id-tpl-school-name"
                  type="text"
                  required
                  value={current.schoolName}
                  onChange={(e) => updateCurrent({ schoolName: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
              </div>
              <div>
                <label
                  htmlFor="id-tpl-subtitle"
                  className="block font-semibold text-slate-600 dark:text-slate-300 mb-1"
                >
                  Card subtitle
                </label>
                <input
                  id="id-tpl-subtitle"
                  type="text"
                  value={current.subtitle ?? ''}
                  onChange={(e) => updateCurrent({ subtitle: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <label
                  htmlFor="id-tpl-primary-color"
                  className="block font-semibold text-slate-600 dark:text-slate-300 mb-1"
                >
                  Header colour
                </label>
                <input
                  id="id-tpl-primary-color"
                  type="color"
                  value={current.primaryColor}
                  onChange={(e) => updateCurrent({ primaryColor: e.target.value })}
                  className="h-9 w-full rounded border border-slate-300 dark:border-slate-700 bg-white p-1"
                />
              </div>
              <div>
                <label
                  htmlFor="id-tpl-accent-color"
                  className="block font-semibold text-slate-600 dark:text-slate-300 mb-1"
                >
                  Accent colour
                </label>
                <input
                  id="id-tpl-accent-color"
                  type="color"
                  value={current.accentColor}
                  onChange={(e) => updateCurrent({ accentColor: e.target.value })}
                  className="h-9 w-full rounded border border-slate-300 dark:border-slate-700 bg-white p-1"
                />
              </div>
              <div>
                <label
                  htmlFor="id-tpl-bg-color"
                  className="block font-semibold text-slate-600 dark:text-slate-300 mb-1"
                >
                  Card background
                </label>
                <input
                  id="id-tpl-bg-color"
                  type="color"
                  value={current.backgroundColor}
                  onChange={(e) => updateCurrent({ backgroundColor: e.target.value })}
                  className="h-9 w-full rounded border border-slate-300 dark:border-slate-700 bg-white p-1"
                />
              </div>
              <div>
                <label
                  htmlFor="id-tpl-text-color"
                  className="block font-semibold text-slate-600 dark:text-slate-300 mb-1"
                >
                  Text colour
                </label>
                <input
                  id="id-tpl-text-color"
                  type="color"
                  value={current.textColor}
                  onChange={(e) => updateCurrent({ textColor: e.target.value })}
                  className="h-9 w-full rounded border border-slate-300 dark:border-slate-700 bg-white p-1"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label
                  htmlFor="id-tpl-font"
                  className="block font-semibold text-slate-600 dark:text-slate-300 mb-1"
                >
                  Typography
                </label>
                <select
                  id="id-tpl-font"
                  value={current.fontFamily}
                  onChange={(e) => updateCurrent({ fontFamily: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                >
                  <option value="SANS">Modern sans-serif</option>
                  <option value="SERIF">Classic academic serif</option>
                  <option value="MONO">Technical monospace</option>
                </select>
              </div>
              <div>
                <label
                  htmlFor="id-tpl-photo-placement"
                  className="block font-semibold text-slate-600 dark:text-slate-300 mb-1"
                >
                  Photo placement
                </label>
                <select
                  id="id-tpl-photo-placement"
                  value={current.photoPlacement}
                  onChange={(e) => updateCurrent({ photoPlacement: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                >
                  <option value="LEFT">Left portrait</option>
                  <option value="RIGHT">Right portrait</option>
                  <option value="TOP">Centred top portrait</option>
                </select>
              </div>
              <div>
                <label
                  htmlFor="id-tpl-qr-placement"
                  className="block font-semibold text-slate-600 dark:text-slate-300 mb-1"
                >
                  QR placement
                </label>
                <select
                  id="id-tpl-qr-placement"
                  value={current.qrPlacement}
                  onChange={(e) => updateCurrent({ qrPlacement: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                >
                  <option value="BACK_RIGHT">Back face (side-by-side)</option>
                  <option value="BACK_CENTER">Back face (centred)</option>
                  <option value="FRONT_BOTTOM">Back + compact front mini QR</option>
                </select>
              </div>
            </div>

            <div>
              <div className="font-semibold text-slate-600 dark:text-slate-300 mb-2">
                Visible Fields on Card
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {(
                  [
                    ['showLogo', 'School Logo'],
                    ['showIssueDate', 'Issue Date'],
                    ['showExpiryDate', 'Expiry Date'],
                    ['showSchoolAddress', 'School Address'],
                    ...(selectedType === 'STUDENT'
                      ? ([
                          ['showClassArm', 'Class / Arm'],
                          ['showSession', 'Academic Session'],
                          ['showCategory', 'Day / Boarder'],
                        ] as const)
                      : ([
                          ['showDepartment', 'Department'],
                          ['showDesignation', 'Role / Designation'],
                        ] as const)),
                  ] as Array<[keyof IdCardTemplateFieldsConfig, string]>
                ).map(([key, label]) => (
                  <label key={key} className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(current.fieldsConfig[key])}
                      onChange={() => toggleField(key)}
                      className="rounded border-slate-300"
                    />
                    <span>{label}</span>
                  </label>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="id-tpl-back-header"
                  className="block font-semibold text-slate-600 dark:text-slate-300 mb-1"
                >
                  Back header text
                </label>
                <input
                  id="id-tpl-back-header"
                  type="text"
                  value={current.backHeader}
                  onChange={(e) => updateCurrent({ backHeader: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
              </div>
              <div>
                <label
                  htmlFor="id-tpl-back-footer"
                  className="block font-semibold text-slate-600 dark:text-slate-300 mb-1"
                >
                  Back instructions or notice
                </label>
                <input
                  id="id-tpl-back-footer"
                  type="text"
                  value={current.backFooterNote}
                  onChange={(e) => updateCurrent({ backFooterNote: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold text-slate-700 dark:text-slate-200">
                  Official authority stamp
                </span>
                <label className="inline-flex items-center gap-1.5 cursor-pointer font-semibold">
                  <input
                    type="checkbox"
                    checked={current.showAuthoritySeal}
                    onChange={(e) => updateCurrent({ showAuthoritySeal: e.target.checked })}
                    className="rounded border-slate-300"
                  />
                  <span>Include stamp on cards</span>
                </label>
              </div>
              {current.showAuthoritySeal && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="id-tpl-seal-select"
                      className="block font-semibold text-slate-600 dark:text-slate-300 mb-1"
                    >
                      Stamp from library
                    </label>
                    <select
                      id="id-tpl-seal-select"
                      value={current.authorityStampId ?? ''}
                      onChange={(e) =>
                        updateCurrent({ authorityStampId: e.target.value || null })
                      }
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                    >
                      <option value="">Default ID card stamp</option>
                      {(authoritySeals?.availableStamps ?? []).map((st) => (
                        <option key={st.id} value={st.id}>
                          {st.name} ({st.code})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label
                      htmlFor="id-tpl-seal-placement"
                      className="block font-semibold text-slate-600 dark:text-slate-300 mb-1"
                    >
                      Stamp placement
                    </label>
                    <select
                      id="id-tpl-seal-placement"
                      value={current.sealPlacement}
                      onChange={(e) => updateCurrent({ sealPlacement: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                    >
                      <option value="BACK_RIGHT">Back face (verification column)</option>
                      <option value="BACK_BOTTOM">Back face (bottom right corner)</option>
                      <option value="FRONT_BOTTOM_RIGHT">Front face (bottom right corner)</option>
                      <option value="FRONT_TOP_RIGHT">Front face (top right corner)</option>
                    </select>
                  </div>
                </div>
              )}
            </div>

            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-pearl-800 hover:bg-pearl-700 disabled:opacity-50 text-white font-semibold"
            >
              <Save className="h-3.5 w-3.5" />
              {saving ? 'Saving Template...' : `Save & Apply ${selectedType === 'STUDENT' ? 'Student' : 'Staff'} Template`}
            </button>
          </div>

          <div className="space-y-3">
            <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">
              Live Front &amp; Back Card Preview (CR80 Print Scale)
            </div>
            <IdCardVisual
              card={previewCard}
              schoolName={current.schoolName || schoolName}
              schoolCode={schoolCode}
              schoolAddress={schoolAddress}
              schoolLogoUrl={schoolLogoUrl}
              template={current}
              fallbackAuthoritySeal={
                current.showAuthoritySeal
                  ? (() => {
                      const base =
                        (current.id ? authoritySeals?.templateSeals?.[current.id] : null) ??
                        (selectedType === 'STAFF'
                          ? authoritySeals?.defaultStaffSeal
                          : authoritySeals?.defaultStudentSeal) ??
                        null;
                      return base ? { ...base, placement: current.sealPlacement } : null;
                    })()
                  : null
              }
            />
          </div>
        </form>
      </div>
    </div>
  );
}
