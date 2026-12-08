import React, { useState } from 'react';
import { BookOpen } from 'lucide-react';

export const DEFAULT_KALVI_LOGO_SRC = '/assets/aistudio/IMG-20261207-WA0052_adaf7ec4.jpg';

export function KalviLogo({
  customLogoUrl,
  size = 36,
  inverted = false,
}: {
  customLogoUrl?: string;
  size?: number;
  inverted?: boolean;
}) {
  const [imgFailed, setImgFailed] = useState(false);
  const safeDataUrl =
    customLogoUrl &&
    /^data:image\/(png|jpeg|jpg|svg\+xml);base64,[A-Za-z0-9+/=]+$/.test(customLogoUrl.trim())
      ? customLogoUrl.trim()
      : null;

  const activeSrc = safeDataUrl || DEFAULT_KALVI_LOGO_SRC;

  if (!imgFailed) {
    return (
      <span
        className={`inline-flex items-center justify-center rounded-full overflow-hidden shrink-0 ${
          inverted ? 'bg-white ring-2 ring-white/90' : 'bg-white ring-1 ring-slate-200'
        }`}
        style={{ width: size, height: size }}
      >
        <img
          src={activeSrc}
          alt="KALVI 40 Logo"
          width={size}
          height={size}
          onError={() => setImgFailed(true)}
          className="w-full h-full object-cover scale-[1.04]"
        />
      </span>
    );
  }

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className="shrink-0"
    >
      <rect
        x="2"
        y="2"
        width="44"
        height="44"
        rx="10"
        fill={inverted ? '#FFFFFF' : '#0F2D5C'}
      />
      <circle cx="24" cy="16" r="4.5" fill="#EA580C" />
      <path
        d="M12 31.5C15.5 29.5 20.5 29.5 24 31.5C27.5 29.5 32.5 29.5 36 31.5V22.5C32.5 20.5 27.5 20.5 24 22.5C20.5 20.5 15.5 20.5 12 22.5V31.5Z"
        stroke={inverted ? '#0F2D5C' : '#FFFFFF'}
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path d="M24 22.5V31.5" stroke="#EA580C" strokeWidth="2" strokeLinecap="round" />
      <path d="M15 36.5H33" stroke={inverted ? '#1D4ED8' : '#93C5FD'} strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

export function SafeImage({
  src,
  alt,
  className,
  fallbackTitle,
}: {
  src: string;
  alt: string;
  className?: string;
  fallbackTitle?: string;
}) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-[#0F2D5C] to-[#1E3A8A] text-white p-6 text-center ${className ?? ''}`}
      >
        <BookOpen className="w-10 h-10 text-blue-200 mb-3" />
        <p className="font-display font-semibold text-sm text-blue-50">
          {fallbackTitle || alt}
        </p>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}
