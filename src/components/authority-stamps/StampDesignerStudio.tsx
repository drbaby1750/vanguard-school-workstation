'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Eye,
  FileCheck2,
  Image as ImageIcon,
  Plus,
  Save,
  Sparkles,
  Upload,
} from 'lucide-react';
import { pluralise } from '@/lib/ui-badges';
import {
  buildAuthorityStampSvg,
  DEFAULT_OFFICIAL_SCHOOL_NAME,
  DEFAULT_STAMP_DESIGN,
  parseStampDesignConfig,
  STAMP_LAYOUT_LABELS,
  STAMP_PLACEMENT_LABELS,
  type StampCenterMode,
  type StampDesignConfig,
  type StampFontFamily,
  type StampLayoutType,
  type StampPlacementType,
} from '@/lib/stamp-svg';

export interface StudioStampItem {
  id: string;
  code: string;
  name: string;
  markType: string;
  sourceMode: string;
  description: string | null;
  status: string;
  activeVersionId: string | null;
  usageCount: number;
  imageUrl: string;
  versions: Array<{
    id: string;
    versionNumber: number;
    status: string;
    sourceMode: string;
    officialSchoolNameSnapshot: string;
    designConfigJson: string;
    changeReason: string | null;
    effectiveFrom: string | null;
    supersededAt: string | null;
    createdByName: string;
    activatedByName: string | null;
    activatedAt: string | null;
    createdAt: string;
    imageUrl: string;
  }>;
}

const STAMP_COLOR_PRESETS = [
  { label: 'Institutional Navy', hex: '#0d3091' },
  { label: 'Examination Crimson', hex: '#991b1b' },
  { label: 'Academic Emerald', hex: '#065f46' },
  { label: 'Executive Slate', hex: '#1e293b' },
  { label: 'Royal Indigo', hex: '#3730a3' },
  { label: 'Seal Black', hex: '#0f172a' },
];

type PreviewSurface = 'TRANSPARENT' | 'DOCUMENT' | 'ID_CARD';

async function fetchUrlAsDataUrl(url: string): Promise<string | null> {
  try {
    const res = await fetch(url, { credentials: 'include' });
    if (!res.ok) return null;
    const blob = await res.blob();
    return await new Promise<string>((resolve) => {
      const reader = new FileReader();
      reader.onload = () =>
        resolve(typeof reader.result === 'string' ? reader.result : '');
      reader.onerror = () => resolve('');
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

export function StampDesignerStudio({
  configuredOfficialSchoolName,
  schoolCode,
  schoolLogoUrl,
  stamps,
  selectedStamp,
  canEditStamps,
  onSaved,
}: {
  configuredOfficialSchoolName: string;
  schoolCode: string;
  schoolLogoUrl: string | null;
  stamps: StudioStampItem[];
  selectedStamp: StudioStampItem | null;
  canEditStamps: boolean;
  onSaved: () => Promise<void> | void;
}) {
  const [mode, setMode] = useState<'DESIGN' | 'CREATE_NEW' | 'UPLOAD_PNG'>('DESIGN');
  const [previewSurface, setPreviewSurface] = useState<PreviewSurface>('TRANSPARENT');
  const [logoDataUrl, setLogoDataUrl] = useState<string | null>(null);
  const [customEmblemFile, setCustomEmblemFile] = useState<File | null>(null);
  const [customEmblemDataUrl, setCustomEmblemDataUrl] = useState<string | null>(null);
  const [uploadedPngFile, setUploadedPngFile] = useState<File | null>(null);
  const [uploadedPngPreview, setUploadedPngPreview] = useState<string | null>(null);

  const [newName, setNewName] = useState('');
  const [newCode, setNewCode] = useState('');
  const [newMarkType, setNewMarkType] = useState('CUSTOM');
  const [changeReason, setChangeReason] = useState('');
  const [confirmActivation, setConfirmActivation] = useState(false);

  const initialDesign = useMemo(() => {
    const latestVer =
      selectedStamp?.versions.find((v) => v.id === selectedStamp.activeVersionId) ??
      selectedStamp?.versions[0];
    return parseStampDesignConfig(
      latestVer?.designConfigJson ?? DEFAULT_STAMP_DESIGN,
      configuredOfficialSchoolName || DEFAULT_OFFICIAL_SCHOOL_NAME
    );
  }, [selectedStamp, configuredOfficialSchoolName]);

  const [design, setDesign] = useState<StampDesignConfig>(initialDesign);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!schoolLogoUrl) return;
    let active = true;
    void fetchUrlAsDataUrl(schoolLogoUrl).then((url) => {
      if (active && url) setLogoDataUrl(url);
    });
    return () => {
      active = false;
    };
  }, [schoolLogoUrl]);

  const activeEmblemDataUrl =
    design.centerMode === 'CUSTOM_EMBLEM'
      ? customEmblemDataUrl
      : design.centerMode === 'SCHOOL_LOGO' && schoolLogoUrl
        ? logoDataUrl
        : null;

  const liveSvg = useMemo(
    () =>
      buildAuthorityStampSvg(design, {
        emblemDataUrl: activeEmblemDataUrl,
        idPrefix: 'studio_live_preview',
      }),
    [design, activeEmblemDataUrl]
  );

  const liveSvgDataUrl = useMemo(
    () => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(liveSvg)}`,
    [liveSvg]
  );

  const isViewingExistingUpload =
    mode === 'DESIGN' &&
    selectedStamp?.sourceMode === 'UPLOADED' &&
    Boolean(selectedStamp.imageUrl);
  const previewSrc =
    mode === 'UPLOAD_PNG' && uploadedPngPreview
      ? uploadedPngPreview
      : isViewingExistingUpload
        ? selectedStamp!.imageUrl
        : liveSvgDataUrl;

  const updateDesign = (patch: Partial<StampDesignConfig>) => {
    setDesign((prev) => {
      const merged = { ...prev, ...patch };
      if (merged.useOfficialSchoolNameForUpperArc) {
        merged.upperArcText = merged.officialSchoolName;
      }
      return merged;
    });
  };

  const handleEmblemUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setCustomEmblemFile(file);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setCustomEmblemDataUrl(reader.result);
        updateDesign({ centerMode: 'CUSTOM_EMBLEM' });
      }
    };
    reader.readAsDataURL(file);
  };

  const handleDirectPngUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadedPngFile(file);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setUploadedPngPreview(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleDownloadSvg = () => {
    const blob = new Blob([liveSvg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const baseSlug = (selectedStamp?.code || newCode || 'authority-stamp').toLowerCase();
    a.download = `${baseSlug}-${design.officialSchoolName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.svg`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleDownloadHighResPng = async () => {
    setError(null);
    const baseSlug = (selectedStamp?.code || newCode || 'authority-stamp').toLowerCase();

    // If inspecting an uploaded transparent PNG stamp in Edit mode, preserve its exact uploaded asset proportions
    if (mode === 'DESIGN' && selectedStamp?.sourceMode === 'UPLOADED' && selectedStamp.imageUrl) {
      const uploadedDataUrl = await fetchUrlAsDataUrl(selectedStamp.imageUrl);
      if (uploadedDataUrl) {
        const upImg = new window.Image();
        upImg.onload = () => {
          const targetW = 1200;
          const targetH = Math.max(
            300,
            Math.round((upImg.height / Math.max(1, upImg.width)) * targetW)
          );
          const canvas = document.createElement('canvas');
          canvas.width = targetW;
          canvas.height = targetH;
          const ctx = canvas.getContext('2d');
          if (!ctx) return;
          ctx.clearRect(0, 0, targetW, targetH);
          ctx.drawImage(upImg, 0, 0, targetW, targetH);
          const a = document.createElement('a');
          a.href = canvas.toDataURL('image/png');
          a.download = `${baseSlug}-transparent-1200px.png`;
          document.body.appendChild(a);
          a.click();
          document.body.removeChild(a);
        };
        upImg.onerror = () => {
          setError('Unable to export uploaded stamp asset as PNG.');
        };
        upImg.src = uploadedDataUrl;
        return;
      }
    }

    const isCircular =
      design.layoutType === 'CIRCULAR_DOUBLE_RING' ||
      design.layoutType === 'CIRCULAR_SINGLE_RING';
    const exportW = 1200;
    const exportH = isCircular
      ? 1200
      : Math.max(400, Math.round((design.heightPx / Math.max(1, design.widthPx)) * 1200));

    const cleanSvg = buildAuthorityStampSvg(
      { ...design, widthPx: exportW, heightPx: exportH },
      {
        emblemDataUrl: activeEmblemDataUrl,
        idPrefix: 'studio_export_png',
      }
    );

    const img = new window.Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = exportW;
      canvas.height = exportH;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.clearRect(0, 0, exportW, exportH);
      ctx.drawImage(img, 0, 0, exportW, exportH);
      const pngUrl = canvas.toDataURL('image/png');
      const a = document.createElement('a');
      a.href = pngUrl;
      a.download = `${baseSlug}-transparent-1200px.png`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    };
    img.onerror = () => {
      setError('Unable to export transparent PNG from current stamp design.');
    };
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(cleanSvg)}`;
  };

  const handleSaveDesign = async (activateNow: boolean) => {
    if (!canEditStamps) return;
    if (activateNow && !confirmActivation) {
      setError('Tick the confirmation box before activating a stamp design.');
      return;
    }

    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      let res: Response;

      if (mode === 'CREATE_NEW' || mode === 'UPLOAD_PNG') {
        if (!newName.trim()) {
          setError('Enter a name for the new stamp.');
          setBusy(false);
          return;
        }
        if (mode === 'UPLOAD_PNG' && !uploadedPngFile) {
          setError('Select a transparent PNG, WebP, or JPEG file.');
          setBusy(false);
          return;
        }

        const fd = new FormData();
        fd.append('name', newName.trim());
        if (newCode.trim()) fd.append('code', newCode.trim());
        fd.append('markType', newMarkType);
        fd.append('sourceMode', mode === 'UPLOAD_PNG' ? 'UPLOADED' : 'DESIGNED');
        fd.append('designConfig', JSON.stringify(design));
        fd.append('activateImmediately', String(activateNow));
        fd.append('confirmActivation', String(confirmActivation));
        fd.append('changeReason', changeReason.trim() || 'Created from Stamp Designer');
        if (uploadedPngFile && mode === 'UPLOAD_PNG') {
          fd.append('file', uploadedPngFile);
        }
        if (customEmblemFile && design.centerMode === 'CUSTOM_EMBLEM') {
          fd.append('centerEmblem', customEmblemFile);
        }

        res = await fetch('/api/authority-stamps/stamps', {
          method: 'POST',
          body: fd,
        });
      } else {
        if (!selectedStamp) {
          setError('Select a stamp first or switch to Create stamp.');
          setBusy(false);
          return;
        }
        const fd = new FormData();
        fd.append('stampId', selectedStamp.id);
        fd.append('action', 'SAVE_VERSION');
        fd.append('designConfig', JSON.stringify(design));
        fd.append('activateNow', String(activateNow));
        fd.append('confirmActivation', String(confirmActivation));
        fd.append(
          'changeReason',
          changeReason.trim() ||
            (activateNow
              ? 'Updated and activated new design version'
              : 'Saved draft stamp design')
        );
        if (customEmblemFile && design.centerMode === 'CUSTOM_EMBLEM') {
          fd.append('centerEmblem', customEmblemFile);
        }

        res = await fetch('/api/authority-stamps/stamps', {
          method: 'PATCH',
          body: fd,
        });
      }

      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(data?.error || 'Could not save stamp design.');
        return;
      }

      setNotice(
        activateNow
          ? 'New stamp version activated. Previously issued documents keep their original stamps.'
          : 'Draft stamp version saved.'
      );
      setConfirmActivation(false);
      setChangeReason('');
      setNewName('');
      setNewCode('');
      setUploadedPngFile(null);
      setUploadedPngPreview(null);
      await onSaved();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-5 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-4">
        <div>
          <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-pearl-700 dark:text-pearl-300" aria-hidden="true" />
            Authority stamp designer
          </h3>
          <p className="text-xs text-slate-500">
            Customise curved school lettering, centre seal, ink colour, sizing, and transparent PNG or SVG export.
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5 text-xs">
          <button
            type="button"
            aria-pressed={mode === 'DESIGN'}
            onClick={() => setMode('DESIGN')}
            className={`px-3 py-1.5 rounded-lg font-semibold ${
              mode === 'DESIGN'
                ? 'bg-pearl-800 text-white'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
            }`}
          >
            Edit selected ({selectedStamp?.code || 'None'})
          </button>
          <button
            type="button"
            aria-pressed={mode === 'CREATE_NEW'}
            onClick={() => setMode('CREATE_NEW')}
            className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg font-semibold ${
              mode === 'CREATE_NEW'
                ? 'bg-pearl-800 text-white'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
            }`}
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            Create stamp
          </button>
          <button
            type="button"
            aria-pressed={mode === 'UPLOAD_PNG'}
            onClick={() => setMode('UPLOAD_PNG')}
            className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg font-semibold ${
              mode === 'UPLOAD_PNG'
                ? 'bg-pearl-800 text-white'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
            }`}
          >
            <Upload className="h-3.5 w-3.5" aria-hidden="true" />
            Upload transparent PNG
          </button>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300"
        >
          {error}
        </div>
      )}
      {notice && (
        <div
          role="status"
          className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-800 dark:text-emerald-200 flex items-center gap-2"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{notice}</span>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Left: Design Controls */}
        <div className="xl:col-span-7 space-y-4 text-xs">
          {(mode === 'CREATE_NEW' || mode === 'UPLOAD_PNG') && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700">
              <div>
                <label htmlFor="stamp-new-name" className="block font-semibold mb-1">
                  Stamp name
                </label>
                <input
                  id="stamp-new-name"
                  type="text"
                  placeholder="e.g. Bursary receipt stamp"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
              </div>
              <div>
                <label htmlFor="stamp-new-code" className="block font-semibold mb-1">
                  Code
                </label>
                <input
                  id="stamp-new-code"
                  type="text"
                  placeholder="e.g. BURSARY_SEAL"
                  value={newCode}
                  onChange={(e) => setNewCode(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono uppercase"
                />
              </div>
              <div>
                <label htmlFor="stamp-mark-type" className="block font-semibold mb-1">
                  Mark category
                </label>
                <select
                  id="stamp-mark-type"
                  value={newMarkType}
                  onChange={(e) => setNewMarkType(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                >
                  <option value="SEAL">Official school seal</option>
                  <option value="APPROVAL_STAMP">Principal approval stamp</option>
                  <option value="EXAM_STAMP">Examination office stamp</option>
                  <option value="ADMIN_STAMP">Administrative stamp</option>
                  <option value="ACADEMIC_STAMP">Academic or registrar stamp</option>
                  <option value="CUSTOM">Custom authority mark</option>
                </select>
              </div>
            </div>
          )}

          {mode === 'UPLOAD_PNG' ? (
            <div className="p-4 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 space-y-3">
              <label
                htmlFor="stamp-upload-png"
                className="block font-semibold text-slate-800 dark:text-slate-200"
              >
                Upload transparent PNG or WebP stamp
              </label>
              <p className="text-[11px] text-slate-500">
                Transparency and proportions are preserved across documents and ID cards (max 4 MB).
              </p>
              <input
                id="stamp-upload-png"
                type="file"
                accept="image/png,image/webp,image/jpeg"
                onChange={handleDirectPngUpload}
                className="block w-full text-xs"
              />
            </div>
          ) : (
            <>
              {/* Official School Name & Text Curve Settings */}
              <div className="p-3.5 rounded-xl bg-pearl-50/70 dark:bg-pearl-950/20 border border-pearl-200 dark:border-pearl-900 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label
                    htmlFor="stamp-official-name"
                    className="font-bold text-pearl-900 dark:text-pearl-200"
                  >
                    Official School Name
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      updateDesign({
                        officialSchoolName:
                          configuredOfficialSchoolName || DEFAULT_OFFICIAL_SCHOOL_NAME,
                        useOfficialSchoolNameForUpperArc: true,
                      })
                    }
                    className="text-[11px] font-semibold text-pearl-700 dark:text-pearl-300 hover:underline"
                  >
                    Use school setting ({configuredOfficialSchoolName})
                  </button>
                </div>
                <input
                  id="stamp-official-name"
                  type="text"
                  value={design.officialSchoolName}
                  onChange={(e) => updateDesign({ officialSchoolName: e.target.value })}
                  placeholder={DEFAULT_OFFICIAL_SCHOOL_NAME}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-semibold uppercase"
                />
                <label className="flex items-center gap-2 text-[11px] text-slate-600 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={design.useOfficialSchoolNameForUpperArc}
                    onChange={(e) =>
                      updateDesign({ useOfficialSchoolNameForUpperArc: e.target.checked })
                    }
                  />
                  Arrange Official School Name along the upper curve
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {!design.useOfficialSchoolNameForUpperArc && (
                  <div>
                    <label htmlFor="stamp-upper-arc" className="block font-semibold mb-1">
                      Upper curve or header text
                    </label>
                    <input
                      id="stamp-upper-arc"
                      type="text"
                      value={design.upperArcText}
                      onChange={(e) => updateDesign({ upperArcText: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                    />
                  </div>
                )}
                <div>
                  <label htmlFor="stamp-lower-arc" className="block font-semibold mb-1">
                    Lower curve or tagline
                  </label>
                  <input
                    id="stamp-lower-arc"
                    type="text"
                    placeholder="e.g. OFFICIAL SCHOOL SEAL"
                    value={design.lowerArcText}
                    onChange={(e) => updateDesign({ lowerArcText: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                  />
                  <div className="flex flex-wrap gap-1 mt-1.5 text-[10px]">
                    <button
                      type="button"
                      onClick={() => updateDesign({ lowerArcText: design.officialSchoolName })}
                      className="px-2 py-0.5 rounded bg-pearl-50 dark:bg-pearl-950/40 text-pearl-800 dark:text-pearl-300 border border-pearl-200 dark:border-pearl-800 font-semibold"
                    >
                      Mirror school name
                    </button>
                    {['OFFICIAL SCHOOL SEAL', 'EXAMINATION OFFICE', 'APPROVED', 'ADMINISTRATION'].map(
                      (preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => updateDesign({ lowerArcText: preset })}
                          className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200"
                        >
                          {preset}
                        </button>
                      )
                    )}
                    <button
                      type="button"
                      onClick={() => updateDesign({ lowerArcText: '' })}
                      className="px-2 py-0.5 rounded text-slate-500 hover:underline"
                    >
                      Clear
                    </button>
                  </div>
                </div>
                <div>
                  <label htmlFor="stamp-center-badge" className="block font-semibold mb-1">
                    Centre keyword
                  </label>
                  <input
                    id="stamp-center-badge"
                    type="text"
                    placeholder="OFFICIAL, APPROVED, CONFIDENTIAL, AUTHENTICATED"
                    value={design.centerBadgeText}
                    onChange={(e) => updateDesign({ centerBadgeText: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                  />
                  <div className="flex flex-wrap gap-1 mt-1.5 text-[10px]">
                    {['OFFICIAL', 'APPROVED', 'AUTHENTICATED', 'VERIFIED'].map((kw) => (
                      <button
                        key={kw}
                        type="button"
                        onClick={() => updateDesign({ centerBadgeText: kw })}
                        className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200"
                      >
                        {kw}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <label htmlFor="stamp-office-designation" className="block font-semibold mb-1">
                    Office or department
                  </label>
                  <input
                    id="stamp-office-designation"
                    type="text"
                    placeholder="e.g. Office of the Principal"
                    value={design.officeDesignation}
                    onChange={(e) => updateDesign({ officeDesignation: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label htmlFor="stamp-established-text" className="block font-semibold mb-1">
                    Establishment note
                  </label>
                  <input
                    id="stamp-established-text"
                    type="text"
                    placeholder="Optional, e.g. EST. 2012"
                    value={design.establishedText}
                    onChange={(e) => updateDesign({ establishedText: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                  />
                </div>
              </div>

              {/* Layout, Center Asset, Typography & Proportions */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label htmlFor="stamp-layout-type" className="block font-semibold mb-1">
                    Stamp layout
                  </label>
                  <select
                    id="stamp-layout-type"
                    value={design.layoutType}
                    onChange={(e) => {
                      const nextLayout = e.target.value as StampLayoutType;
                      const isWide =
                        nextLayout === 'RECTANGULAR_BOX' ||
                        nextLayout === 'RECTANGULAR_BAR' ||
                        nextLayout === 'OVAL_SEAL';
                      updateDesign({
                        layoutType: nextLayout,
                        widthPx: isWide ? 240 : 200,
                        heightPx:
                          nextLayout === 'RECTANGULAR_BAR'
                            ? 86
                            : nextLayout === 'RECTANGULAR_BOX'
                              ? 124
                              : nextLayout === 'OVAL_SEAL'
                                ? 156
                                : 200,
                      });
                    }}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                  >
                    {Object.entries(STAMP_LAYOUT_LABELS).map(([k, lbl]) => (
                      <option key={k} value={k}>
                        {lbl}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="stamp-center-mode" className="block font-semibold mb-1">
                    Centre seal source
                  </label>
                  <select
                    id="stamp-center-mode"
                    value={design.centerMode}
                    onChange={(e) =>
                      updateDesign({ centerMode: e.target.value as StampCenterMode })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                  >
                    <option value="SCHOOL_LOGO">School logo and text</option>
                    <option value="CUSTOM_EMBLEM">Custom seal emblem (PNG)</option>
                    <option value="TEXT_ONLY">Typography only</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="stamp-font-family" className="block font-semibold mb-1">
                    Typography
                  </label>
                  <select
                    id="stamp-font-family"
                    value={design.fontFamily}
                    onChange={(e) =>
                      updateDesign({ fontFamily: e.target.value as StampFontFamily })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                  >
                    <option value="SERIF">Classic serif</option>
                    <option value="SANS">Clean sans-serif</option>
                    <option value="MONO">Monospace registry</option>
                  </select>
                </div>
              </div>

              {design.centerMode === 'CUSTOM_EMBLEM' && (
                <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-2">
                  <label htmlFor="stamp-custom-emblem" className="font-semibold">
                    Upload centre emblem (transparent PNG or WebP)
                  </label>
                  <input
                    id="stamp-custom-emblem"
                    type="file"
                    accept="image/png,image/webp,image/jpeg"
                    onChange={handleEmblemUpload}
                    className="text-xs"
                  />
                </div>
              )}

              {design.centerMode === 'SCHOOL_LOGO' && !schoolLogoUrl && (
                <div className="p-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 text-[11px] text-amber-800 dark:text-amber-300">
                  No school logo uploaded yet — showing a school monogram until a logo is added in School Branding.
                </div>
              )}

              {/* Ink Colour, Border Thickness, Letter Spacing, Dimensions & Opacity */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div>
                  <label htmlFor="stamp-ink-color" className="block font-semibold mb-1">
                    Ink colour
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      aria-label="Stamp ink colour picker"
                      value={design.stampColor}
                      onChange={(e) => updateDesign({ stampColor: e.target.value })}
                      className="h-8 w-10 rounded cursor-pointer border border-slate-300"
                    />
                    <input
                      id="stamp-ink-color"
                      type="text"
                      value={design.stampColor}
                      onChange={(e) => updateDesign({ stampColor: e.target.value })}
                      className="w-full px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono"
                    />
                  </div>
                  <div className="flex gap-1.5 mt-1.5">
                    {STAMP_COLOR_PRESETS.map((p) => (
                      <button
                        key={p.hex}
                        type="button"
                        aria-label={p.label}
                        title={p.label}
                        onClick={() => updateDesign({ stampColor: p.hex })}
                        className="h-4 w-4 rounded-full border border-white shadow"
                        style={{ backgroundColor: p.hex }}
                      />
                    ))}
                  </div>
                </div>

                <div>
                  <label htmlFor="stamp-border-thickness" className="block font-semibold mb-1">
                    Border thickness ({design.borderThickness}px)
                  </label>
                  <input
                    id="stamp-border-thickness"
                    type="range"
                    min={1.5}
                    max={6.5}
                    step={0.5}
                    value={design.borderThickness}
                    onChange={(e) =>
                      updateDesign({ borderThickness: Number(e.target.value) })
                    }
                    className="w-full"
                  />
                  <label htmlFor="stamp-letter-spacing" className="block font-semibold mt-2 mb-1">
                    Letter spacing ({design.letterSpacing}px)
                  </label>
                  <input
                    id="stamp-letter-spacing"
                    type="range"
                    min={0}
                    max={4.5}
                    step={0.3}
                    value={design.letterSpacing}
                    onChange={(e) => updateDesign({ letterSpacing: Number(e.target.value) })}
                    className="w-full"
                  />
                </div>

                <div>
                  <label htmlFor="stamp-dimensions" className="block font-semibold mb-1">
                    Size ({design.widthPx}×{design.heightPx}px)
                  </label>
                  <input
                    id="stamp-dimensions"
                    type="range"
                    min={120}
                    max={340}
                    step={10}
                    value={design.widthPx}
                    onChange={(e) => {
                      const w = Number(e.target.value);
                      const isCirc =
                        design.layoutType === 'CIRCULAR_DOUBLE_RING' ||
                        design.layoutType === 'CIRCULAR_SINGLE_RING';
                      updateDesign({
                        widthPx: w,
                        heightPx: isCirc
                          ? w
                          : Math.round((design.heightPx / Math.max(1, design.widthPx)) * w),
                      });
                    }}
                    className="w-full"
                  />
                  <label htmlFor="stamp-opacity" className="block font-semibold mt-2 mb-1">
                    Opacity ({Math.round(design.opacity * 100)}%)
                  </label>
                  <input
                    id="stamp-opacity"
                    type="range"
                    min={0.3}
                    max={1}
                    step={0.05}
                    value={design.opacity}
                    onChange={(e) => updateDesign({ opacity: Number(e.target.value) })}
                    className="w-full"
                  />
                </div>

                <div>
                  <label htmlFor="stamp-default-placement" className="block font-semibold mb-1">
                    Default placement
                  </label>
                  <select
                    id="stamp-default-placement"
                    value={design.defaultPlacement}
                    onChange={(e) =>
                      updateDesign({
                        defaultPlacement: e.target.value as StampPlacementType,
                      })
                    }
                    className="w-full px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                  >
                    {Object.entries(STAMP_PLACEMENT_LABELS).map(([k, lbl]) => (
                      <option key={k} value={k}>
                        {lbl}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </>
          )}

          {/* Versioning & Activation Controls */}
          {canEditStamps && (
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="stamp-change-reason" className="sr-only">
                    Change note
                  </label>
                  <input
                    id="stamp-change-reason"
                    type="text"
                    placeholder="Change note for audit log"
                    value={changeReason}
                    onChange={(e) => setChangeReason(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                  />
                </div>
                <label className="flex items-center gap-2 text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={confirmActivation}
                    onChange={(e) => setConfirmActivation(e.target.checked)}
                  />
                  Confirm activation (applies only to newly stamped documents)
                </label>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleSaveDesign(false)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 font-semibold"
                >
                  <Save className="h-3.5 w-3.5" aria-hidden="true" />
                  Save draft
                </button>
                <button
                  type="button"
                  disabled={busy || !confirmActivation}
                  onClick={() => void handleSaveDesign(true)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-pearl-800 hover:bg-pearl-700 disabled:opacity-50 text-white font-semibold"
                >
                  <FileCheck2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Activate design
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Right: Multi-Context Live Stamp Preview + High-Res Export */}
        <div className="xl:col-span-5 space-y-4">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-bold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5">
              <Eye className="h-3.5 w-3.5" aria-hidden="true" />
              Live preview
            </span>
            <div className="flex rounded-lg border border-slate-200 dark:border-slate-700 overflow-hidden text-[11px]">
              {(
                [
                  ['TRANSPARENT', 'Transparent'],
                  ['DOCUMENT', 'Document'],
                  ['ID_CARD', 'ID card'],
                ] as Array<[PreviewSurface, string]>
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  aria-pressed={previewSurface === key}
                  onClick={() => setPreviewSurface(key)}
                  className={`px-2.5 py-1 font-semibold ${
                    previewSurface === key
                      ? 'bg-pearl-800 text-white'
                      : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {previewSurface === 'TRANSPARENT' && (
            <div
              className="rounded-2xl border border-slate-200 dark:border-slate-700 p-8 min-h-[290px] flex flex-col items-center justify-center gap-3"
              style={{
                backgroundImage:
                  'linear-gradient(45deg, #e2e8f0 25%, transparent 25%), linear-gradient(-45deg, #e2e8f0 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #e2e8f0 75%), linear-gradient(-45deg, transparent 75%, #e2e8f0 75%)',
                backgroundSize: '20px 20px',
                backgroundPosition: '0 0, 0 10px, 10px -10px, -10px 0px',
              }}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={previewSrc}
                alt="Live stamp preview on transparent canvas"
                className="object-contain max-w-full"
                style={{
                  width: `${Math.min(design.widthPx, 280)}px`,
                  height: `${Math.min(design.heightPx, 280)}px`,
                  opacity: design.opacity,
                }}
              />
              <span className="px-2.5 py-0.5 rounded-full bg-white/90 text-[10px] font-semibold text-slate-600 shadow-sm">
                Transparent background &bull; {design.widthPx}×{design.heightPx}px
              </span>
            </div>
          )}

          {previewSurface === 'DOCUMENT' && (
            <div className="rounded-2xl border border-slate-300 bg-white text-slate-900 p-5 min-h-[290px] flex flex-col justify-between shadow-inner">
              <div className="flex items-start justify-between border-b border-slate-200 pb-3">
                <div>
                  <div className="text-xs font-bold font-serif text-pearl-900">
                    {design.officialSchoolName}
                  </div>
                  <div className="text-[10px] text-slate-500">
                    OFFICIAL ATTESTATION LETTER PREVIEW
                  </div>
                </div>
                {design.defaultPlacement === 'TOP_RIGHT' && (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img
                    src={previewSrc}
                    alt="Document top-right stamp preview"
                    className="object-contain h-20 w-20"
                  />
                )}
              </div>
              <div className="my-4 space-y-1.5">
                <div className="h-2 w-4/5 rounded bg-slate-200" />
                <div className="h-2 w-full rounded bg-slate-200" />
                <div className="h-2 w-3/4 rounded bg-slate-200" />
              </div>
              <div className="flex items-end justify-between pt-2 border-t border-slate-200">
                <div className="text-[10px] text-slate-600">
                  <div className="font-bold border-t border-slate-400 pt-1">
                    {design.officeDesignation || 'Authorised Signatory'}
                  </div>
                  <div>{schoolCode}-DOC-2026-0001</div>
                </div>
                {design.defaultPlacement !== 'TOP_RIGHT' && (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img
                    src={previewSrc}
                    alt="Document signature stamp preview"
                    className="object-contain h-24 w-24"
                  />
                )}
              </div>
            </div>
          )}

          {previewSurface === 'ID_CARD' && (
            <div className="rounded-2xl border border-slate-300 bg-slate-100 p-5 min-h-[290px] flex items-center justify-center">
              <div className="w-full max-w-[330px] rounded-xl bg-white border border-slate-300 shadow overflow-hidden text-slate-900">
                <div className="bg-pearl-900 text-white px-3 py-2 flex items-center justify-between">
                  <span className="text-[10px] font-bold truncate">
                    {design.officialSchoolName}
                  </span>
                  <span className="text-[9px] px-1.5 py-0.5 rounded bg-emerald-500/30">
                    Active
                  </span>
                </div>
                <div className="p-3 flex items-center gap-3">
                  <div className="h-16 w-14 rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center text-[9px] text-slate-400 shrink-0">
                    Photo
                  </div>
                  <div className="flex-1 min-w-0 text-[10px] space-y-0.5">
                    <div className="font-bold text-xs">Sample Holder</div>
                    <div className="font-mono text-pearl-800 font-semibold">
                      {schoolCode}-STU-001
                    </div>
                    <div className="text-slate-500">JSS2A &bull; Campus ID</div>
                  </div>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={previewSrc}
                    alt="ID card stamp preview"
                    className="h-14 w-14 object-contain shrink-0"
                  />
                </div>
                <div className="px-3 py-1.5 bg-slate-50 border-t border-slate-200 flex justify-between text-[9px] text-slate-500">
                  <span>QR protected back</span>
                  <span>Zero overlap zone</span>
                </div>
              </div>
            </div>
          )}

          {mode !== 'UPLOAD_PNG' && (
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleDownloadHighResPng}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                Download PNG (1200px)
              </button>
              {!isViewingExistingUpload && (
                <button
                  type="button"
                  onClick={handleDownloadSvg}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold"
                >
                  <ImageIcon className="h-3.5 w-3.5" aria-hidden="true" />
                  Download SVG
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {stamps.length > 0 && mode === 'DESIGN' && selectedStamp && (
        <div className="pt-3 border-t border-slate-200 dark:border-slate-800 text-[11px] text-slate-500 flex flex-wrap items-center justify-between gap-2">
          <span>
            Editing <strong>{selectedStamp.name}</strong> ({selectedStamp.code}) &bull;{' '}
            {pluralise(selectedStamp.versions.length, 'saved version')}
          </span>
          <span>
            Changing designs creates a new version without altering previously stamped records.
          </span>
        </div>
      )}
    </div>
  );
}
