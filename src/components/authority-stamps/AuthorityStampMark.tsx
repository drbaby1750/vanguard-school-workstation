'use client';

import React from 'react';

export interface StampSnapshotView {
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
}

export function parseStampSnapshotJson(
  raw: string | StampSnapshotView | null | undefined
): StampSnapshotView | null {
  if (!raw) return null;
  if (typeof raw === 'object') return raw;
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as StampSnapshotView) : null;
  } catch {
    return null;
  }
}

/**
 * Reusable Authority Stamp visual overlay preserving image quality, transparency,
 * and proportions without obstructing underlying document fields.
 */
export function AuthorityStampMark({
  snapshot,
  imageUrl,
  alt = 'Official School Authority Stamp',
  maxWidthPx,
  maxHeightPx,
  className = '',
}: {
  snapshot?: StampSnapshotView | null;
  imageUrl?: string | null;
  alt?: string;
  maxWidthPx?: number;
  maxHeightPx?: number;
  className?: string;
}) {
  const src =
    snapshot?.imageDataUrl ||
    (snapshot?.renderedSvg
      ? `data:image/svg+xml;utf8,${encodeURIComponent(snapshot.renderedSvg)}`
      : null) ||
    imageUrl ||
    null;

  if (!src) return null;

  const width = maxWidthPx ?? snapshot?.widthPx ?? 140;
  const height = maxHeightPx ?? snapshot?.heightPx ?? 140;
  const opacity = snapshot?.opacity ?? 0.92;

  return (
    <div
      className={`inline-flex items-center justify-center select-none pointer-events-none shrink-0 ${className}`}
      style={{
        maxWidth: `${width}px`,
        maxHeight: `${height}px`,
        opacity,
      }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src}
        alt={alt}
        className="w-full h-full object-contain"
        style={{ maxWidth: `${width}px`, maxHeight: `${height}px` }}
      />
    </div>
  );
}
