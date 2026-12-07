'use client';

import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Cake,
  Download,
  Image as ImageIcon,
  Printer,
  RefreshCw,
  Sparkles,
  Upload,
} from 'lucide-react';
import {
  AuthorityStampMark,
  parseStampSnapshotJson,
  type StampSnapshotView,
} from '@/components/authority-stamps/AuthorityStampMark';
import { formatDisplayDate, getStatusLabel } from '@/lib/ui-badges';

export interface BirthdayPersonOption {
  personType: 'STUDENT' | 'STAFF';
  id: string;
  firstName: string;
  fullName: string;
  code: string | null;
  category: string;
  classArmLabel: string | null;
  departmentName: string | null;
  position: string;
  hasPhoto: boolean;
  photoUrl: string | null;
  birthdayLabel: string | null;
  observedLabel: string | null;
}

export interface BirthdayCardTemplateRow {
  id: string;
  name: string;
  audience: string;
  themeKey: string;
  primaryColor: string;
  accentColor: string;
  backgroundColor: string;
  textColor: string;
  fontFamily: string;
  photoPlacement: string;
  mottoOrBadge: string | null;
  defaultSignatory: string;
  showSchoolSeal?: boolean;
  authorityStampId?: string | null;
  isDefault: boolean;
}

export interface BirthdayCardRow {
  id: string;
  personType: string;
  studentId: string | null;
  staffId: string | null;
  celebrationYear: number;
  cardTemplateId: string | null;
  templateName: string;
  recipientDisplayName: string;
  headline: string;
  messageText: string;
  signatoryName: string | null;
  signatoryTitle: string | null;
  designJson: string;
  photoUrl: string | null;
  cardAssetUrl: string | null;
  authoritySeal?: StampSnapshotView | null;
  status: string;
  createdAt: string;
  createdBy?: { id: string; name: string } | null;
}

interface CardDesignState {
  themeKey: string;
  primaryColor: string;
  accentColor: string;
  backgroundColor: string;
  textColor: string;
  fontFamily: 'SERIF' | 'SANS' | 'DISPLAY';
  photoPlacement: 'TOP_CENTER' | 'LEFT_FRAME' | 'CIRCLE_CENTER';
  mottoOrBadge: string;
  photoZoom: number;
  photoOffsetX: number;
  photoOffsetY: number;
}

const APPROVED_PALETTES = [
  {
    key: 'VANGUARD_ROYAL',
    label: 'Pearlville Royal Blue & Gold',
    primaryColor: '#0d3091',
    accentColor: '#d97706',
    backgroundColor: '#ffffff',
    textColor: '#0f172a',
  },
  {
    key: 'EMERALD_HONOUR',
    label: 'Emerald Crest & Amber',
    primaryColor: '#065f46',
    accentColor: '#f59e0b',
    backgroundColor: '#f8fafc',
    textColor: '#0f172a',
  },
  {
    key: 'GOLD_CELEBRATION',
    label: 'Slate Navy & Celebration Gold',
    primaryColor: '#1e293b',
    accentColor: '#b45309',
    backgroundColor: '#fffbeb',
    textColor: '#0f172a',
  },
  {
    key: 'WARM_CLASSIC',
    label: 'Deep Indigo & Crimson Gold',
    primaryColor: '#312e81',
    accentColor: '#e11d48',
    backgroundColor: '#ffffff',
    textColor: '#111827',
  },
];

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = '';
  for (const w of words) {
    const candidate = line ? `${line} ${w}` : w;
    if (ctx.measureText(candidate).width <= maxWidth) {
      line = candidate;
    } else {
      if (line) lines.push(line);
      line = w;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function loadImageElement(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new window.Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

export function BirthdayCardDesigner({
  school,
  people,
  cardTemplates,
  cards,
  authoritySeals,
  defaultSignatoryName,
  defaultSignatoryTitle,
  canGenerate,
  initialPersonKey,
  onSaved,
}: {
  school: {
    name: string;
    officialSchoolName?: string;
    code: string;
    hasLogo: boolean;
    logoUrl: string | null;
  };
  people: BirthdayPersonOption[];
  cardTemplates: BirthdayCardTemplateRow[];
  cards: BirthdayCardRow[];
  authoritySeals?: {
    defaultStudentSeal?: StampSnapshotView | null;
    defaultStaffSeal?: StampSnapshotView | null;
  } | null;
  defaultSignatoryName: string;
  defaultSignatoryTitle: string;
  canGenerate: boolean;
  initialPersonKey?: string;
  onSaved: () => Promise<void> | void;
}) {
  const firstValidPerson =
    (initialPersonKey
      ? people.find((p) => `${p.personType}:${p.id}` === initialPersonKey)
      : null) ?? people[0] ?? null;

  const [selectedPersonKey, setSelectedPersonKey] = useState<string>(
    firstValidPerson ? `${firstValidPerson.personType}:${firstValidPerson.id}` : ''
  );

  const selectedPerson = useMemo(
    () => people.find((p) => `${p.personType}:${p.id}` === selectedPersonKey) ?? people[0] ?? null,
    [people, selectedPersonKey]
  );

  const matchingTemplates = useMemo(() => {
    const audience = selectedPerson?.personType ?? 'STUDENT';
    const filtered = cardTemplates.filter((t) => t.audience === audience);
    return filtered.length > 0 ? filtered : cardTemplates;
  }, [cardTemplates, selectedPerson]);

  const [selectedTemplateId, setSelectedTemplateId] = useState<string>(
    matchingTemplates[0]?.id ?? ''
  );
  const [headline, setHeadline] = useState('Happy Birthday!');
  const [messageText, setMessageText] = useState(() =>
    selectedPerson?.personType === 'STAFF'
      ? `Warm birthday wishes and sincere appreciation from ${school.name}. Thank you for inspiring our community every day.`
      : `Warmest birthday wishes from everyone at ${school.name}! May your new year bring joy, wisdom, and bright achievements.`
  );
  const [signatoryName, setSignatoryName] = useState(defaultSignatoryName);
  const [signatoryTitle, setSignatoryTitle] = useState(defaultSignatoryTitle);
  const [design, setDesign] = useState<CardDesignState>({
    themeKey: matchingTemplates[0]?.themeKey ?? 'VANGUARD_ROYAL',
    primaryColor: matchingTemplates[0]?.primaryColor ?? '#0d3091',
    accentColor: matchingTemplates[0]?.accentColor ?? '#d97706',
    backgroundColor: matchingTemplates[0]?.backgroundColor ?? '#ffffff',
    textColor: matchingTemplates[0]?.textColor ?? '#0f172a',
    fontFamily: (matchingTemplates[0]?.fontFamily as CardDesignState['fontFamily']) ?? 'SERIF',
    photoPlacement:
      (matchingTemplates[0]?.photoPlacement as CardDesignState['photoPlacement']) ?? 'TOP_CENTER',
    mottoOrBadge: matchingTemplates[0]?.mottoOrBadge ?? 'BIRTHDAY CELEBRATION',
    photoZoom: 1,
    photoOffsetX: 0,
    photoOffsetY: 0,
  });

  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreviewOverride, setPhotoPreviewOverride] = useState<string | null>(null);
  const [activeCardId, setActiveCardId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const activePhotoSrc = photoPreviewOverride || selectedPerson?.photoUrl || null;
  const activeLoadedCard = useMemo(
    () => (activeCardId ? cards.find((c) => c.id === activeCardId) ?? null : null),
    [activeCardId, cards]
  );
  const selectedTemplateObj = useMemo(
    () => cardTemplates.find((t) => t.id === selectedTemplateId) ?? null,
    [cardTemplates, selectedTemplateId]
  );
  const activeSeal: StampSnapshotView | null = useMemo(() => {
    if (activeLoadedCard?.authoritySeal) {
      return parseStampSnapshotJson(activeLoadedCard.authoritySeal);
    }
    if (selectedTemplateObj?.showSchoolSeal === false) {
      return null;
    }
    return selectedPerson?.personType === 'STAFF'
      ? (authoritySeals?.defaultStaffSeal ?? null)
      : (authoritySeals?.defaultStudentSeal ?? null);
  }, [activeLoadedCard, selectedTemplateObj, selectedPerson, authoritySeals]);
  const displaySchoolName =
    activeSeal?.officialSchoolNameSnapshot || school.officialSchoolName || school.name;

  const applyPersonChoice = (key: string) => {
    setSelectedPersonKey(key);
    setActiveCardId(null);
    setPhotoFile(null);
    setPhotoPreviewOverride(null);
    const p = people.find((item) => `${item.personType}:${item.id}` === key);
    if (!p) return;
    const tpls = cardTemplates.filter((t) => t.audience === p.personType);
    const nextTpl = tpls[0] ?? cardTemplates[0];
    if (nextTpl) {
      setSelectedTemplateId(nextTpl.id);
      setDesign((prev) => ({
        ...prev,
        themeKey: nextTpl.themeKey,
        primaryColor: nextTpl.primaryColor,
        accentColor: nextTpl.accentColor,
        backgroundColor: nextTpl.backgroundColor,
        textColor: nextTpl.textColor,
        fontFamily: (nextTpl.fontFamily as CardDesignState['fontFamily']) || 'SERIF',
        photoPlacement:
          (nextTpl.photoPlacement as CardDesignState['photoPlacement']) || 'TOP_CENTER',
        mottoOrBadge: nextTpl.mottoOrBadge || 'BIRTHDAY CELEBRATION',
        photoZoom: 1,
        photoOffsetX: 0,
        photoOffsetY: 0,
      }));
    }
    setMessageText(
      p.personType === 'STAFF'
        ? `Happy Birthday ${p.fullName}! Everyone at ${school.name} celebrates your dedication in ${
            p.departmentName || p.position
          }. Wishing you peace and good health.`
        : `Happy Birthday ${p.firstName}! From all of us in ${
            p.classArmLabel || school.name
          }, we celebrate your kindness, hard work, and bright future!`
    );
  };

  const applyTemplate = (tplId: string) => {
    setSelectedTemplateId(tplId);
    const tpl = cardTemplates.find((t) => t.id === tplId);
    if (!tpl) return;
    setDesign((prev) => ({
      ...prev,
      themeKey: tpl.themeKey,
      primaryColor: tpl.primaryColor,
      accentColor: tpl.accentColor,
      backgroundColor: tpl.backgroundColor,
      textColor: tpl.textColor,
      fontFamily: (tpl.fontFamily as CardDesignState['fontFamily']) || 'SERIF',
      photoPlacement: (tpl.photoPlacement as CardDesignState['photoPlacement']) || 'TOP_CENTER',
      mottoOrBadge: tpl.mottoOrBadge || 'BIRTHDAY CELEBRATION',
    }));
    if (tpl.defaultSignatory) {
      setSignatoryName(tpl.defaultSignatory);
    }
  };

  const handlePhotoFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 3 * 1024 * 1024) {
      setError('Portrait photo must be 3 MB or less.');
      return;
    }
    setError(null);
    setPhotoFile(file);
    const url = URL.createObjectURL(file);
    setPhotoPreviewOverride(url);
  };

  const handleSaveCard = async (isRegenerate = false) => {
    if (!selectedPerson || !canGenerate) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      let res: Response;
      if (isRegenerate && activeCardId && !photoFile) {
        res = await fetch('/api/birthdays/cards', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            id: activeCardId,
            action: 'REGENERATE',
            headline,
            messageText,
            signatoryName,
            signatoryTitle,
            design,
          }),
        });
      } else {
        const fd = new FormData();
        fd.append('personType', selectedPerson.personType);
        fd.append('personId', selectedPerson.id);
        fd.append('cardTemplateId', selectedTemplateId);
        fd.append('headline', headline);
        fd.append('messageText', messageText);
        fd.append('signatoryName', signatoryName);
        fd.append('signatoryTitle', signatoryTitle);
        fd.append('designJson', JSON.stringify(design));
        if (photoFile) {
          fd.append('photo', photoFile);
        }
        res = await fetch('/api/birthdays/cards', {
          method: 'POST',
          body: fd,
        });
      }

      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(data?.error || 'Could not save birthday card.');
        return;
      }
      if (data?.card?.id) {
        setActiveCardId(data.card.id);
      }
      setNotice(
        isRegenerate
          ? `Regenerated birthday card for ${selectedPerson.fullName}.`
          : `Saved branded birthday card for ${selectedPerson.fullName}.`
      );
      await onSaved();
    } finally {
      setSaving(false);
    }
  };

  const handleDownloadPng = async () => {
    if (!selectedPerson) return;
    setExporting(true);
    setError(null);
    try {
      const canvas = document.createElement('canvas');
      canvas.width = 1200;
      canvas.height = 840;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      // Background & Borders
      ctx.fillStyle = design.backgroundColor || '#ffffff';
      ctx.fillRect(0, 0, 1200, 840);

      ctx.strokeStyle = design.primaryColor || '#0d3091';
      ctx.lineWidth = 10;
      ctx.strokeRect(24, 24, 1152, 792);

      ctx.strokeStyle = design.accentColor || '#d97706';
      ctx.lineWidth = 2;
      ctx.strokeRect(40, 40, 1120, 760);

      // Header band
      ctx.fillStyle = design.primaryColor || '#0d3091';
      ctx.fillRect(24, 24, 1152, 136);
      ctx.fillStyle = design.accentColor || '#d97706';
      ctx.fillRect(24, 156, 1152, 8);

      // School Logo or Crest
      if (school.hasLogo && school.logoUrl) {
        const logoImg = await loadImageElement(school.logoUrl);
        if (logoImg) {
          ctx.save();
          ctx.beginPath();
          ctx.arc(105, 92, 42, 0, Math.PI * 2);
          ctx.closePath();
          ctx.clip();
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(63, 50, 84, 84);
          const scale = Math.max(84 / logoImg.width, 84 / logoImg.height);
          const w = logoImg.width * scale;
          const h = logoImg.height * scale;
          ctx.drawImage(logoImg, 105 - w / 2, 92 - h / 2, w, h);
          ctx.restore();
        }
      } else {
        ctx.fillStyle = design.accentColor || '#d97706';
        ctx.beginPath();
        ctx.arc(105, 92, 38, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 26px Georgia, serif';
        ctx.textAlign = 'center';
        ctx.fillText(school.code || 'VSW', 105, 102);
      }

      const fontStack =
        design.fontFamily === 'SANS'
          ? 'Inter, Arial, sans-serif'
          : design.fontFamily === 'DISPLAY'
            ? 'Trebuchet MS, sans-serif'
            : 'Georgia, Times New Roman, serif';

      ctx.fillStyle = '#ffffff';
      ctx.font = `bold 32px ${fontStack}`;
      ctx.textAlign = 'center';
      ctx.fillText(displaySchoolName, 600, 84);

      ctx.fillStyle = '#fde68a';
      ctx.font = 'bold 16px Arial, sans-serif';
      ctx.fillText((design.mottoOrBadge || 'BIRTHDAY CELEBRATION').toUpperCase(), 600, 122);

      const isLeftFrame = design.photoPlacement === 'LEFT_FRAME';
      const photoSize = 180;
      const photoX = isLeftFrame ? 110 : 510;
      const photoY = isLeftFrame ? 250 : 190;

      if (activePhotoSrc) {
        const pImg = await loadImageElement(activePhotoSrc);
        if (pImg) {
          ctx.save();
          if (design.photoPlacement === 'CIRCLE_CENTER') {
            ctx.beginPath();
            ctx.arc(photoX + photoSize / 2, photoY + photoSize / 2, photoSize / 2, 0, Math.PI * 2);
            ctx.closePath();
            ctx.clip();
          } else {
            ctx.beginPath();
            ctx.roundRect(photoX, photoY, photoSize, photoSize, 18);
            ctx.closePath();
            ctx.clip();
          }
          const baseScale = Math.max(photoSize / pImg.width, photoSize / pImg.height);
          const zoomScale = baseScale * (design.photoZoom || 1);
          const drawW = pImg.width * zoomScale;
          const drawH = pImg.height * zoomScale;
          const dx =
            photoX + photoSize / 2 - drawW / 2 + ((design.photoOffsetX || 0) / 100) * photoSize;
          const dy =
            photoY + photoSize / 2 - drawH / 2 + ((design.photoOffsetY || 0) / 100) * photoSize;
          ctx.drawImage(pImg, dx, dy, drawW, drawH);
          ctx.restore();

          ctx.strokeStyle = design.accentColor || '#d97706';
          ctx.lineWidth = 4;
          if (design.photoPlacement === 'CIRCLE_CENTER') {
            ctx.beginPath();
            ctx.arc(photoX + photoSize / 2, photoY + photoSize / 2, photoSize / 2, 0, Math.PI * 2);
            ctx.stroke();
          } else {
            ctx.strokeRect(photoX, photoY, photoSize, photoSize);
          }
        }
      }

      const contentCenterX = isLeftFrame && activePhotoSrc ? 740 : 600;
      const textStartY = isLeftFrame ? 245 : activePhotoSrc ? 415 : 235;
      const maxTextW = isLeftFrame && activePhotoSrc ? 680 : 940;

      ctx.fillStyle = design.accentColor || '#d97706';
      ctx.font = 'bold 20px Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(headline.toUpperCase(), contentCenterX, textStartY);

      ctx.fillStyle = design.textColor || '#0f172a';
      ctx.font = `bold 44px ${fontStack}`;
      ctx.fillText(selectedPerson.fullName, contentCenterX, textStartY + 56);

      const subtitle =
        selectedPerson.personType === 'STUDENT'
          ? `${selectedPerson.classArmLabel ?? 'Student'} • ${
              selectedPerson.observedLabel ?? selectedPerson.birthdayLabel ?? 'Birthday'
            }`
          : `${[selectedPerson.position, selectedPerson.departmentName].filter(Boolean).join(' • ')} • ${
              selectedPerson.observedLabel ?? selectedPerson.birthdayLabel ?? 'Birthday'
            }`;
      ctx.fillStyle = design.primaryColor || '#0d3091';
      ctx.font = '600 20px Arial, sans-serif';
      ctx.fillText(subtitle, contentCenterX, textStartY + 92);

      ctx.fillStyle = design.textColor || '#1e293b';
      ctx.font = `24px ${fontStack}`;
      const wrapped = wrapCanvasText(ctx, messageText, maxTextW).slice(0, 5);
      wrapped.forEach((line, idx) => {
        ctx.fillText(line, contentCenterX, textStartY + 148 + idx * 34);
      });

      // Signatory footer
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(220, 710);
      ctx.lineTo(980, 710);
      ctx.stroke();

      ctx.fillStyle = design.primaryColor || '#0d3091';
      ctx.font = `bold 22px ${fontStack}`;
      ctx.textAlign = 'center';
      ctx.fillText(signatoryName || defaultSignatoryName, 600, 748);

      ctx.fillStyle = '#475569';
      ctx.font = '16px Arial, sans-serif';
      ctx.fillText(signatoryTitle || '', 600, 776);

      const sealSrc =
        activeSeal?.imageDataUrl ||
        (activeSeal?.renderedSvg
          ? `data:image/svg+xml;utf8,${encodeURIComponent(activeSeal.renderedSvg)}`
          : null);
      if (sealSrc) {
        const sealImg = await loadImageElement(sealSrc);
        if (sealImg) {
          ctx.save();
          ctx.globalAlpha = activeSeal?.opacity ?? 0.88;
          const box = 112;
          const scale = Math.min(box / sealImg.width, box / sealImg.height);
          const drawW = sealImg.width * scale;
          const drawH = sealImg.height * scale;
          ctx.drawImage(
            sealImg,
            998 + (box - drawW) / 2,
            682 + (box - drawH) / 2,
            drawW,
            drawH
          );
          ctx.restore();
        }
      }

      const url = canvas.toDataURL('image/png');
      const link = document.createElement('a');
      link.href = url;
      link.download = `${selectedPerson.fullName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-birthday-card.png`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } catch {
      setError('Could not render PNG export cleanly.');
    } finally {
      setExporting(false);
    }
  };

  const handlePrint = async () => {
    if (activeCardId && canGenerate) {
      await fetch('/api/birthdays/cards', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: activeCardId, action: 'MARK_PRINTED' }),
      }).catch(() => undefined);
    }
    window.print();
  };

  const handleLoadSavedCard = (card: BirthdayCardRow) => {
    const key =
      card.personType === 'STUDENT' && card.studentId
        ? `STUDENT:${card.studentId}`
        : card.personType === 'STAFF' && card.staffId
          ? `STAFF:${card.staffId}`
          : '';
    if (key) setSelectedPersonKey(key);
    setActiveCardId(card.id);
    setHeadline(card.headline);
    setMessageText(card.messageText);
    setSignatoryName(card.signatoryName || defaultSignatoryName);
    setSignatoryTitle(card.signatoryTitle || defaultSignatoryTitle);
    setPhotoFile(null);
    setPhotoPreviewOverride(card.photoUrl);
    try {
      const parsed = JSON.parse(card.designJson);
      setDesign((prev) => ({
        ...prev,
        ...parsed,
      }));
    } catch {
      // keep existing styling
    }
  };

  const fontClass =
    design.fontFamily === 'SANS'
      ? 'font-sans'
      : design.fontFamily === 'DISPLAY'
        ? 'font-mono tracking-tight'
        : 'font-serif';

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Controls Column */}
        <div className="no-print xl:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-amber-600" />
              School-Branded Card Studio
            </h3>
            {activeCardId && (
              <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                Saved Asset Linked
              </span>
            )}
          </div>

          {error && (
            <div className="p-2.5 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
              {error}
            </div>
          )}
          {notice && (
            <div className="p-2.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-800 dark:text-emerald-200">
              {notice}
            </div>
          )}

          <div className="space-y-3 text-xs">
            <div>
              <label
                htmlFor="bday-card-celebrant"
                className="block font-semibold text-slate-600 dark:text-slate-300 mb-1"
              >
                Celebrant (student or staff)
              </label>
              <select
                id="bday-card-celebrant"
                value={selectedPersonKey}
                onChange={(e) => applyPersonChoice(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
              >
                {people.map((p) => (
                  <option key={`${p.personType}:${p.id}`} value={`${p.personType}:${p.id}`}>
                    [{p.personType === 'STUDENT' ? p.classArmLabel || 'Student' : p.position}] {p.fullName}
                    {p.observedLabel ? ` — ${p.observedLabel}` : ''}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="bday-card-template"
                  className="block font-semibold text-slate-600 dark:text-slate-300 mb-1"
                >
                  Card design template
                </label>
                <select
                  id="bday-card-template"
                  value={selectedTemplateId}
                  onChange={(e) => applyTemplate(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                >
                  {cardTemplates.map((t) => (
                    <option key={t.id} value={t.id}>
                      [{t.audience}] {t.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="bday-card-palette"
                  className="block font-semibold text-slate-600 dark:text-slate-300 mb-1"
                >
                  School colour palette
                </label>
                <select
                  id="bday-card-palette"
                  value={design.themeKey}
                  onChange={(e) => {
                    const pal = APPROVED_PALETTES.find((p) => p.key === e.target.value);
                    if (!pal) return;
                    setDesign((prev) => ({
                      ...prev,
                      themeKey: pal.key,
                      primaryColor: pal.primaryColor,
                      accentColor: pal.accentColor,
                      backgroundColor: pal.backgroundColor,
                      textColor: pal.textColor,
                    }));
                  }}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                >
                  {APPROVED_PALETTES.map((pal) => (
                    <option key={pal.key} value={pal.key}>
                      {pal.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="bday-card-typography"
                  className="block font-semibold text-slate-600 dark:text-slate-300 mb-1"
                >
                  Typography
                </label>
                <select
                  id="bday-card-typography"
                  value={design.fontFamily}
                  onChange={(e) =>
                    setDesign((prev) => ({
                      ...prev,
                      fontFamily: e.target.value as CardDesignState['fontFamily'],
                    }))
                  }
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                >
                  <option value="SERIF">Classic academic serif</option>
                  <option value="SANS">Modern school sans</option>
                  <option value="DISPLAY">Ceremonial display</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="bday-card-photo-placement"
                  className="block font-semibold text-slate-600 dark:text-slate-300 mb-1"
                >
                  Photo placement
                </label>
                <select
                  id="bday-card-photo-placement"
                  value={design.photoPlacement}
                  onChange={(e) =>
                    setDesign((prev) => ({
                      ...prev,
                      photoPlacement: e.target.value as CardDesignState['photoPlacement'],
                    }))
                  }
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                >
                  <option value="TOP_CENTER">Top portrait frame</option>
                  <option value="CIRCLE_CENTER">Circular crest frame</option>
                  <option value="LEFT_FRAME">Left editorial split</option>
                </select>
              </div>
            </div>

            <div>
              <label
                htmlFor="bday-card-headline"
                className="block font-semibold text-slate-600 dark:text-slate-300 mb-1"
              >
                Celebration headline
              </label>
              <input
                id="bday-card-headline"
                type="text"
                value={headline}
                onChange={(e) => setHeadline(e.target.value)}
                maxLength={120}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
              />
            </div>

            <div>
              <label
                htmlFor="bday-card-message"
                className="block font-semibold text-slate-600 dark:text-slate-300 mb-1"
              >
                Personalised birthday message
              </label>
              <textarea
                id="bday-card-message"
                rows={3}
                value={messageText}
                onChange={(e) => setMessageText(e.target.value)}
                maxLength={1000}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="bday-card-signatory"
                  className="block font-semibold text-slate-600 dark:text-slate-300 mb-1"
                >
                  School signatory
                </label>
                <input
                  id="bday-card-signatory"
                  type="text"
                  value={signatoryName}
                  onChange={(e) => setSignatoryName(e.target.value)}
                  placeholder="Office of the Principal"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
              </div>
              <div>
                <label
                  htmlFor="bday-card-signatory-title"
                  className="block font-semibold text-slate-600 dark:text-slate-300 mb-1"
                >
                  Designation or title
                </label>
                <input
                  id="bday-card-signatory-title"
                  type="text"
                  value={signatoryTitle}
                  onChange={(e) => setSignatoryTitle(e.target.value)}
                  placeholder="Principal / Head of School"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
              </div>
            </div>

            {/* Portrait Upload & Aspect-Safe Crop Controls */}
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                  <ImageIcon className="h-3.5 w-3.5 text-pearl-700 dark:text-pearl-300" aria-hidden="true" />
                  Portrait photograph and framing
                </span>
                <div className="flex items-center gap-2">
                  <input
                    id="bday-card-photo-file"
                    ref={fileInputRef}
                    type="file"
                    aria-label="Upload portrait photograph"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={handlePhotoFileChange}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 font-semibold hover:bg-slate-100"
                  >
                    <Upload className="h-3 w-3" aria-hidden="true" />
                    Upload photo
                  </button>
                  {(photoPreviewOverride || photoFile) && (
                    <button
                      type="button"
                      onClick={() => {
                        setPhotoFile(null);
                        setPhotoPreviewOverride(null);
                      }}
                      className="text-[11px] text-slate-500 hover:text-red-600"
                    >
                      Reset
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <div>
                  <label htmlFor="bday-card-photo-zoom" className="block text-[10px] text-slate-500">
                    Zoom ({design.photoZoom.toFixed(1)}x)
                  </label>
                  <input
                    id="bday-card-photo-zoom"
                    type="range"
                    min="1"
                    max="2"
                    step="0.1"
                    value={design.photoZoom}
                    onChange={(e) =>
                      setDesign((prev) => ({ ...prev, photoZoom: Number(e.target.value) }))
                    }
                    className="w-full"
                  />
                </div>
                <div>
                  <label htmlFor="bday-card-photo-x" className="block text-[10px] text-slate-500">
                    Horizontal ({design.photoOffsetX}%)
                  </label>
                  <input
                    id="bday-card-photo-x"
                    type="range"
                    min="-40"
                    max="40"
                    step="5"
                    value={design.photoOffsetX}
                    onChange={(e) =>
                      setDesign((prev) => ({ ...prev, photoOffsetX: Number(e.target.value) }))
                    }
                    className="w-full"
                  />
                </div>
                <div>
                  <label htmlFor="bday-card-photo-y" className="block text-[10px] text-slate-500">
                    Vertical ({design.photoOffsetY}%)
                  </label>
                  <input
                    id="bday-card-photo-y"
                    type="range"
                    min="-40"
                    max="40"
                    step="5"
                    value={design.photoOffsetY}
                    onChange={(e) =>
                      setDesign((prev) => ({ ...prev, photoOffsetY: Number(e.target.value) }))
                    }
                    className="w-full"
                  />
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              {canGenerate && (
                <button
                  type="button"
                  disabled={saving || !selectedPerson}
                  onClick={() => handleSaveCard(false)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-pearl-800 hover:bg-pearl-700 text-white font-semibold disabled:opacity-50"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  {saving ? 'Saving...' : 'Generate & Save Card'}
                </button>
              )}
              {canGenerate && activeCardId && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => handleSaveCard(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Regenerate
                </button>
              )}
              <button
                type="button"
                disabled={exporting || !selectedPerson}
                onClick={handleDownloadPng}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-pearl-300 dark:border-pearl-700 text-pearl-800 dark:text-pearl-200 font-semibold hover:bg-pearl-50 dark:hover:bg-pearl-950/30"
              >
                <Download className="h-3.5 w-3.5" />
                {exporting ? 'Exporting...' : 'Download PNG'}
              </button>
              {activeCardId && (
                <a
                  href={`/api/birthdays/cards/${activeCardId}/image?type=card`}
                  download={`${selectedPerson?.fullName.replace(/\s+/g, '-') || 'birthday'}-card.svg`}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <Download className="h-3.5 w-3.5" />
                  SVG
                </a>
              )}
              <button
                type="button"
                onClick={handlePrint}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <Printer className="h-3.5 w-3.5" />
                Print
              </button>
            </div>
          </div>
        </div>

        {/* Live Branded Preview Sheet (also serves cleanly as Print target) */}
        <div className="xl:col-span-7 flex flex-col items-center justify-start">
          <div
            className={`w-full max-w-2xl rounded-2xl shadow-lg overflow-hidden border-4 ${fontClass}`}
            style={{
              backgroundColor: design.backgroundColor,
              borderColor: design.primaryColor,
              color: design.textColor,
            }}
          >
            {/* Header Banner */}
            <div
              className="px-6 py-4 flex items-center justify-between gap-4 border-b-4"
              style={{
                backgroundColor: design.primaryColor,
                borderColor: design.accentColor,
              }}
            >
              <div className="flex items-center gap-3 min-w-0">
                {school.hasLogo && school.logoUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={school.logoUrl}
                    alt={`${school.name} logo`}
                    className="h-12 w-12 rounded-full object-cover bg-white border-2 shrink-0"
                    style={{ borderColor: design.accentColor }}
                  />
                ) : (
                  <div
                    className="h-12 w-12 rounded-full flex items-center justify-center font-bold text-white shrink-0 text-sm"
                    style={{ backgroundColor: design.accentColor }}
                  >
                    {school.code || 'VSW'}
                  </div>
                )}
                <div className="min-w-0">
                  <div className="text-base sm:text-lg font-bold text-white truncate">
                    {displaySchoolName}
                  </div>
                  <div className="text-[10px] font-sans uppercase tracking-[0.2em] text-amber-200 truncate">
                    {design.mottoOrBadge || 'OFFICIAL BIRTHDAY CELEBRATION'}
                  </div>
                </div>
              </div>
              <Cake className="h-7 w-7 text-amber-300 shrink-0" />
            </div>

            {/* Inner Decorative Content Frame */}
            <div className="p-6 sm:p-8">
              <div
                className="rounded-xl border border-dashed p-6 sm:p-8"
                style={{ borderColor: design.accentColor }}
              >
                <div
                  className={
                    design.photoPlacement === 'LEFT_FRAME'
                      ? 'flex flex-col sm:flex-row items-center gap-6 text-center sm:text-left'
                      : 'flex flex-col items-center text-center gap-4'
                  }
                >
                  {/* Aspect-Ratio Locked Portrait Container */}
                  <div
                    className={`relative overflow-hidden shrink-0 border-4 bg-slate-100 flex items-center justify-center ${
                      design.photoPlacement === 'CIRCLE_CENTER'
                        ? 'h-32 w-32 rounded-full'
                        : 'h-36 w-36 rounded-xl'
                    }`}
                    style={{ borderColor: design.accentColor }}
                  >
                    {activePhotoSrc ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={activePhotoSrc}
                        alt={selectedPerson?.fullName || 'Celebrant portrait'}
                        className="h-full w-full object-cover select-none"
                        style={{
                          transform: `translate(${design.photoOffsetX}%, ${design.photoOffsetY}%) scale(${design.photoZoom})`,
                        }}
                      />
                    ) : (
                      <div className="flex flex-col items-center justify-center text-slate-400 p-2">
                        <Cake className="h-8 w-8 mb-1" />
                        <span className="text-[10px] font-sans">No Photo</span>
                      </div>
                    )}
                  </div>

                  <div className="flex-1 min-w-0 space-y-2.5">
                    <div
                      className="text-xs font-sans font-bold uppercase tracking-[0.2em]"
                      style={{ color: design.accentColor }}
                    >
                      {headline || 'HAPPY BIRTHDAY!'}
                    </div>
                    <h4 className="text-2xl sm:text-3xl font-bold leading-tight">
                      {selectedPerson?.fullName || 'Celebrant Name'}
                    </h4>
                    <div
                      className="text-xs font-sans font-semibold"
                      style={{ color: design.primaryColor }}
                    >
                      {selectedPerson
                        ? selectedPerson.personType === 'STUDENT'
                          ? `${selectedPerson.classArmLabel ?? 'Student'} • ${
                              selectedPerson.observedLabel ??
                              selectedPerson.birthdayLabel ??
                              'Birthday Milestone'
                            }`
                          : `${[selectedPerson.position, selectedPerson.departmentName]
                              .filter(Boolean)
                              .join(' • ')} • ${
                              selectedPerson.observedLabel ??
                              selectedPerson.birthdayLabel ??
                              'Birthday Milestone'
                            }`
                        : 'School Community'}
                    </div>

                    <div
                      className={`h-0.5 w-24 ${
                        design.photoPlacement === 'LEFT_FRAME' ? 'mx-auto sm:mx-0' : 'mx-auto'
                      }`}
                      style={{ backgroundColor: design.accentColor }}
                    />

                    <p className="text-sm sm:text-base leading-relaxed pt-1 whitespace-pre-wrap">
                      {messageText}
                    </p>
                  </div>
                </div>

                <div className="mt-8 pt-4 border-t border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-4">
                  <div className="hidden sm:block sm:w-20" />
                  <div className="text-center space-y-0.5 flex-1">
                    <div
                      className="text-sm font-bold"
                      style={{ color: design.primaryColor }}
                    >
                      {signatoryName || defaultSignatoryName}
                    </div>
                    {signatoryTitle && (
                      <div className="text-xs font-sans text-slate-500">{signatoryTitle}</div>
                    )}
                  </div>
                  <div className="sm:w-20 flex justify-center sm:justify-end">
                    <AuthorityStampMark
                      snapshot={activeSeal}
                      alt="School Authority Seal"
                      maxWidthPx={76}
                      maxHeightPx={76}
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>
          <p className="no-print text-[11px] text-slate-500 mt-2 text-center">
            Cards are stored privately in school object storage and are never published to public URLs.
          </p>
        </div>
      </div>

      {/* Saved Cards Library */}
      <div className="no-print bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            Generated Birthday Cards ({cards.length})
          </h3>
          <span className="text-xs text-slate-500">Click Load to preview, print, or regenerate</span>
        </div>

        {cards.length === 0 ? (
          <div className="text-xs text-slate-500 py-4">
            No birthday cards generated yet. Select a student or staff member above and click Generate &amp; Save Card.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {cards.map((c) => (
              <div
                key={c.id}
                className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2 flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                      {c.recipientDisplayName}
                    </span>
                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                      {getStatusLabel(c.status)}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {c.personType === 'STUDENT' ? 'Student' : 'Staff'} &bull; {c.templateName} &bull; {c.celebrationYear}
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2 mt-1">
                    {c.messageText}
                  </p>
                </div>
                <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800 text-[11px]">
                  <span className="text-slate-400 tabular-nums">
                    {formatDisplayDate(c.createdAt)}
                  </span>
                  <div className="flex items-center gap-2">
                    {c.cardAssetUrl && (
                      <a
                        href={c.cardAssetUrl}
                        download={`${c.recipientDisplayName.replace(/\s+/g, '-')}-card.svg`}
                        className="font-semibold text-pearl-700 dark:text-pearl-300 hover:underline"
                      >
                        SVG
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => handleLoadSavedCard(c)}
                      className="inline-flex items-center gap-1 font-semibold text-pearl-800 dark:text-pearl-300 hover:underline"
                    >
                      <span>Open in studio</span>
                      <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
