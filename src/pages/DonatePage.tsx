import React from 'react';
import { ArrowLeft, Building2, CheckCircle2, FileText, ShieldCheck } from 'lucide-react';
import { DonationFormCard } from '../components/DonationFormCard.tsx';
import { KalviLogo } from '../components/KalviLogo.tsx';
import { useRouter } from '../lib/router.tsx';
import type { DonationFormInput, PublicPlatformConfig } from '../types.ts';

export function DonatePage({ config }: { config: PublicPlatformConfig }) {
  const { navigate, navState } = useRouter();
  const { settings } = config;
  const stateObj = (navState ?? {}) as { retryDraft?: Partial<DonationFormInput> };

  return (
    <div className="relative bg-[#F4F7FC] min-h-[calc(100vh-4rem)] overflow-hidden">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-[340px] sm:h-[390px] bg-gradient-to-br from-[#08307B] via-[#0B46AA] to-[#1261D8]"
      >
        <svg viewBox="0 0 1440 390" preserveAspectRatio="none" className="w-full h-full">
          <path
            d="M0,320 C360,255 860,340 1440,265 L1440,390 L0,390 Z"
            fill="#F4F7FC"
          />
        </svg>
      </div>

      <div className="relative max-w-6xl mx-auto px-4 sm:px-6 pt-6 pb-14 sm:pt-8 sm:pb-16">
        <button
          type="button"
          onClick={() => navigate('/')}
          className="inline-flex items-center gap-2 text-sm font-medium text-blue-100 hover:text-white mb-6 transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Donation Portal</span>
        </button>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-7 items-stretch">
          <div className="lg:col-span-5 flex flex-col">
            <div className="flex-1 rounded-2xl border border-slate-200/80 bg-white shadow-[0_14px_38px_-14px_rgba(11,59,140,0.16)] p-6 space-y-5">
              <div className="flex items-center gap-3">
                <KalviLogo customLogoUrl={settings.custom_logo_data_url} size={44} />
                <div>
                  <p className="text-xs font-semibold text-[#1D4ED8]">
                    {settings.organization_name || 'KALVI 40'}
                  </p>
                  <p className="text-sm font-semibold text-[#0F2D5C]">
                    {settings.legal_issuer_name || 'BumbleB TRUST'}
                  </p>
                </div>
              </div>

              <div>
                <h1 className="font-display font-bold text-2xl text-[#0F2D5C] text-balance">
                  Complete Your Donation
                </h1>
                <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                  Every contribution directly supports educational access, student learning kits, and school programs at {settings.organization_name || 'KALVI 40'}.
                </p>
              </div>

              <div className="border-t border-slate-100 pt-4 space-y-3 text-xs text-slate-600">
                <div className="flex items-start gap-2.5">
                  <ShieldCheck className="w-4 h-4 text-[#1D4ED8] shrink-0 mt-0.5" />
                  <span>Server-side Razorpay signature &amp; capture verification</span>
                </div>
                <div className="flex items-start gap-2.5">
                  <FileText className="w-4 h-4 text-[#1D4ED8] shrink-0 mt-0.5" />
                  <span>Unique sequential receipt number &amp; downloadable PDF</span>
                </div>
                <div className="flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-[#1D4ED8] shrink-0 mt-0.5" />
                  <span>Immediate receipt email sent to your registered inbox</span>
                </div>
              </div>

              {(settings.registration_number || settings.registered_address) && (
                <div className="border-t border-slate-100 pt-4 flex items-start gap-2.5 text-xs text-slate-600">
                  <Building2 className="w-4 h-4 text-[#0F2D5C] shrink-0 mt-0.5" />
                  <div>
                    {settings.registration_number && (
                      <p className="font-medium text-slate-800">{settings.registration_number}</p>
                    )}
                    {settings.registered_address && (
                      <p className="mt-0.5 text-slate-500 leading-relaxed">
                        {settings.registered_address}
                      </p>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className="lg:col-span-7">
            <DonationFormCard config={config} initialDraft={stateObj.retryDraft} />
          </div>
        </div>
      </div>
    </div>
  );
}
