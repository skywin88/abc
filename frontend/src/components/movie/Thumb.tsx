"use client";

import Image from "next/image";
import { useState, type SyntheticEvent } from "react";

interface ThumbProps {
  src: string | null;
  fallbackSrc?: string | null;
  alt: string;
  sizes: string;
  className?: string;
  priority?: boolean;
  rounded?: boolean;
  /** "top" giup anh doc 2:3 khong bi cat phan dau nhan vat. */
  objectPosition?: "center" | "top";
  /** Ty le mong muon de tu doi sang fallbackSrc neu anh lech qua nhieu. */
  expectedAspect?: "landscape" | "portrait";
}

/**
 * Anh phim phu kin khung chua. Nguon phim doi khi tra ve link anh hong hoac
 * lech ty le ngang/doc, nen tu chuyen sang fallbackSrc hoac o giu cho muot.
 */
export function Thumb({
  src,
  fallbackSrc = null,
  alt,
  sizes,
  className = "",
  priority = false,
  objectPosition = "center",
  expectedAspect,
}: ThumbProps) {
  const [failedPrimary, setFailedPrimary] = useState<string | null>(null);
  const [failedFallback, setFailedFallback] = useState<string | null>(null);

  const primaryBroken = !src || failedPrimary === src;
  const activeSrc = !primaryBroken
    ? src
    : fallbackSrc && fallbackSrc !== src && failedFallback !== fallbackSrc
      ? fallbackSrc
      : null;

  function handleError() {
    if (!primaryBroken && src) {
      setFailedPrimary(src);
    } else if (activeSrc) {
      setFailedFallback(activeSrc);
    }
  }

  function handleLoad(event: SyntheticEvent<HTMLImageElement>) {
    if (!expectedAspect || primaryBroken || !fallbackSrc || fallbackSrc === src || !src) return;
    const img = event.currentTarget;
    if (!img.naturalWidth || !img.naturalHeight) return;
    const ratio = img.naturalWidth / img.naturalHeight;
    const wrongForPortrait = expectedAspect === "portrait" && ratio > 1.35;
    const wrongForLandscape = expectedAspect === "landscape" && ratio < 0.85;
    if (wrongForPortrait || wrongForLandscape) {
      setFailedPrimary(src);
    }
  }

  if (!activeSrc) {
    return (
      <div
        className={`grid size-full place-items-center bg-surface text-muted ${className}`}
        aria-hidden="true"
      >
        <span className="px-2 text-center text-xs">Không có ảnh</span>
      </div>
    );
  }

  const posClass = objectPosition === "top" ? "object-top" : "object-center";

  return (
    <Image
      src={activeSrc}
      alt={alt}
      fill
      sizes={sizes}
      priority={priority}
      onError={handleError}
      onLoad={handleLoad}
      className={`object-cover ${posClass} ${className}`}
    />
  );
}
