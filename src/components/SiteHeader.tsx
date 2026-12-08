import React, { useState } from 'react';
import { Heart, Lock, Menu, X } from 'lucide-react';
import { useRouter } from '../lib/router.tsx';
import type { PlatformSettings } from '../types.ts';
import { KalviLogo } from './KalviLogo.tsx';

export function SiteHeader({ settings }: { settings: PlatformSettings }) {
  const { pathname, navigate } = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleNav = (target: string) => {
    setMobileOpen(false);
    navigate(target);
  };

  return (
    <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-sm border-b border-slate-200/80 no-print">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
        {/* Zone 1: Single-line Brand Wordmark */}
        <button
          type="button"
          onClick={() => handleNav('/')}
          className="flex items-center gap-2.5 text-left whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8] rounded-md py-1"
        >
          <KalviLogo customLogoUrl={settings.custom_logo_data_url} size={36} />
          <span className="font-display font-bold text-lg tracking-tight text-[#0F2D5C]">
            {settings.organization_name || 'KALVI 40'}
          </span>
        </button>

        {/* Zone 2: Clean single-line Donation Portal navigation including Admin Login */}
        <nav
          aria-label="Primary navigation"
          className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600"
        >
          <button
            type="button"
            onClick={() => handleNav('/')}
            className={`px-3 py-1.5 rounded-lg transition-colors whitespace-nowrap shrink-0 ${
              pathname === '/' || pathname === '/donate'
                ? 'bg-[#EFF6FF] text-[#0B3B8C] font-semibold'
                : 'hover:text-[#0F2D5C] hover:underline underline-offset-4'
            }`}
          >
            Donate
          </button>
          <button
            type="button"
            onClick={() => handleNav('/privacy')}
            className={`hover:text-[#0F2D5C] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 py-2 ${
              pathname === '/privacy' ? 'text-[#0F2D5C] font-semibold' : ''
            }`}
          >
            Privacy Policy
          </button>
          <button
            type="button"
            onClick={() => handleNav('/terms')}
            className={`hover:text-[#0F2D5C] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 py-2 ${
              pathname === '/terms' ? 'text-[#0F2D5C] font-semibold' : ''
            }`}
          >
            Terms
          </button>
          <button
            type="button"
            onClick={() => handleNav('/admin/login')}
            className="inline-flex items-center gap-1.5 hover:text-[#0F2D5C] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 py-2"
          >
            <Lock className="w-3.5 h-3.5" />
            <span>Admin Login</span>
          </button>
        </nav>

        {/* Zone 3: Primary Donate CTA + Mobile Hamburger */}
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => handleNav('/donate')}
            className="hidden sm:inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#F97316] hover:bg-[#EA580C] rounded-lg shadow-xs transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[#F97316]"
          >
            <Heart className="w-4 h-4 fill-white/20" />
            <span>Donate Now</span>
          </button>

          <button
            type="button"
            onClick={() => setMobileOpen((o) => !o)}
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileOpen}
            className="md:hidden inline-flex items-center justify-center w-11 h-11 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50"
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="md:hidden border-t border-slate-200 bg-white px-4 py-4 space-y-1">
          <button
            type="button"
            onClick={() => handleNav('/')}
            className="block w-full text-left px-3 py-2.5 rounded-lg text-base font-medium text-slate-800 hover:bg-slate-50"
          >
            Donate
          </button>
          <button
            type="button"
            onClick={() => handleNav('/privacy')}
            className="block w-full text-left px-3 py-2.5 rounded-lg text-base font-medium text-slate-800 hover:bg-slate-50"
          >
            Privacy Policy
          </button>
          <button
            type="button"
            onClick={() => handleNav('/terms')}
            className="block w-full text-left px-3 py-2.5 rounded-lg text-base font-medium text-slate-800 hover:bg-slate-50"
          >
            Terms &amp; Conditions
          </button>
          <button
            type="button"
            onClick={() => handleNav('/admin/login')}
            className="flex items-center gap-2 w-full text-left px-3 py-2.5 rounded-lg text-base font-medium text-[#0F2D5C] hover:bg-slate-50"
          >
            <Lock className="w-4 h-4" />
            <span>Admin Login</span>
          </button>
          <div className="pt-2">
            <button
              type="button"
              onClick={() => handleNav('/donate')}
              className="w-full py-3 px-4 rounded-lg bg-[#EA580C] text-white font-semibold text-center hover:bg-[#C2410C]"
            >
              Donate Now
            </button>
          </div>
        </div>
      )}
    </header>
  );
}
