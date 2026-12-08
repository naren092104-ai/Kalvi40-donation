import React, { useState } from 'react';
import { BookOpen, Building2, FileText, Mail, Phone, ShieldCheck } from 'lucide-react';
import classroomHeroImg from '../assets/images/kalvi_hero_classroom_1796625130563.jpg';
import { DonationFormCard } from '../components/DonationFormCard.tsx';
import { KalviLogo } from '../components/KalviLogo.tsx';
import type { PublicPlatformConfig } from '../types.ts';

export function HomePage({ config }: { config: PublicPlatformConfig }) {
  const { settings } = config;
  const [imgFailed, setImgFailed] = useState(false);

  const impactItems = [
    { label: 'Students Supported', value: settings.impact_students_supported },
    { label: 'Schools Reached', value: settings.impact_schools_reached },
    { label: 'Volunteers Engaged', value: settings.impact_volunteers_engaged },
    { label: 'Educational Initiatives', value: settings.impact_educational_initiatives },
  ].filter((item) => Boolean(item.value && item.value.trim()));

  return (
    <div className="relative bg-[#F4F7FC] min-h-[calc(100vh-4rem)] overflow-hidden">
      {/* Sweeping Cobalt-Navy Curved Wave Top Backdrop */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-[360px] sm:h-[420px] bg-gradient-to-br from-[#08307B] via-[#0B46AA] to-[#1261D8]"
      >
        {/* Subtle atmospheric arc depth */}
        <svg
          viewBox="0 0 1440 420"
          preserveAspectRatio="none"
          className="w-full h-full"
        >
          <path
            d="M0,0 L1440,0 L1440,260 C1120,335 760,210 380,290 C190,330 70,360 0,340 Z"
            fill="rgba(255,255,255,0.04)"
          />
          <path
            d="M0,345 C360,275 860,365 1440,285 L1440,420 L0,420 Z"
            fill="#F4F7FC"
          />
        </svg>
      </div>

      <section className="relative max-w-6xl mx-auto px-4 sm:px-6 pt-7 pb-14 sm:pt-9 sm:pb-16">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-7 items-stretch">
          {/* Left Column: Campaign Visual, Mission & Legal Trust Details */}
          <div className="lg:col-span-5 flex flex-col gap-5">
            <div className="flex-1 bg-white rounded-2xl border border-slate-200/80 shadow-[0_14px_38px_-14px_rgba(11,59,140,0.16)] overflow-hidden flex flex-col">
              {/* Inset Campaign Hero Photo */}
              <div className="p-3.5 pb-0">
                <div className="relative aspect-[16/10] rounded-xl bg-[#0F2D5C] overflow-hidden">
                  {!imgFailed ? (
                    <img
                      src={classroomHeroImg}
                      alt="Children learning happily together in a KALVI 40 supported classroom"
                      referrerPolicy="no-referrer"
                      onError={() => setImgFailed(true)}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full bg-gradient-to-br from-[#0F2D5C] to-[#1E3A8A] flex items-center justify-center p-6 text-white/90 text-sm font-medium">
                      KALVI 40 Educational Support Program
                    </div>
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-slate-950/80 via-slate-950/20 to-transparent" />
                  <div className="absolute bottom-3 left-3.5 right-3.5 flex items-center gap-2.5 text-white">
                    <KalviLogo customLogoUrl={settings.custom_logo_data_url} size={40} inverted />
                    <div className="min-w-0">
                      <p className="font-display font-bold text-sm leading-tight truncate">
                        {settings.organization_name || 'KALVI 40'}
                      </p>
                      <p className="text-xs text-blue-100/95 truncate">
                        A {settings.legal_issuer_name || 'BumbleB TRUST'} Initiative
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              {/* Campaign Narrative & Tinted Highlight Rows */}
              <div className="p-6 pt-5 flex-1 flex flex-col justify-between space-y-5">
                <div className="space-y-5">
                  <div>
                    <h1 className="font-display font-bold text-[#0F2D5C] text-[clamp(1.55rem,2.4vw,2rem)] leading-[1.18] tracking-tight text-balance">
                      Be the Reason Behind{' '}
                      <span className="relative inline-block">
                        a Child&apos;s Bright Future
                        <svg
                          aria-hidden="true"
                          viewBox="0 0 260 12"
                          preserveAspectRatio="none"
                          className="absolute -bottom-1.5 left-0 w-full h-2.5 text-[#F97316]"
                        >
                          <path
                            d="M2,8 Q130,1 258,7"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="3.2"
                            strokeLinecap="round"
                          />
                        </svg>
                      </span>
                    </h1>
                    <p className="mt-3.5 text-sm text-slate-600 leading-relaxed">
                      Your contribution helps empower children through quality education and meaningful learning opportunities.
                    </p>
                  </div>

                  <div className="space-y-3 pt-1">
                    <div className="flex items-start gap-3.5 rounded-xl bg-slate-50/80 p-3">
                      <div className="w-9 h-9 rounded-lg bg-[#FFF7ED] text-[#EA580C] flex items-center justify-center shrink-0">
                        <BookOpen className="w-4 h-4" />
                      </div>
                      <div>
                        <p className="text-xs font-semibold text-slate-900">
                          Direct Mobile UPI App Checkout
                        </p>
                        <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                          Pay securely using Google Pay, PhonePe, Paytm, BHIM UPI, QR Code, Cards, or Net Banking.
                        </p>
                      </div>
                    </div>

                    <div className="flex items-start gap-3.5 rounded-xl bg-slate-50/80 p-3">
                      <div className="w-9 h-9 rounded-lg bg-[#EFF6FF] text-[#1D4ED8] flex items-center justify-center shrink-0">
                        <FileText className="w-4 h-4" />
                      </div>
                      <div>
                        <p className="text-xs font-semibold text-slate-900">
                          Instant Official PDF Receipt
                        </p>
                        <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                          Download your numbered receipt PDF immediately and receive an email copy after payment.
                        </p>
                      </div>
                    </div>

                    <div className="flex items-start gap-3.5 rounded-xl bg-slate-50/80 p-3">
                      <div className="w-9 h-9 rounded-lg bg-[#ECFDF5] text-[#059669] flex items-center justify-center shrink-0">
                        <ShieldCheck className="w-4 h-4" />
                      </div>
                      <div>
                        <p className="text-xs font-semibold text-slate-900">
                          Secure &amp; Trusted Payments
                        </p>
                        <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                          Every transaction is encrypted and verified on our server before issuing an official receipt.
                        </p>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Legal Trust & Address Footer inside Left Sheet */}
                <div className="border-t border-slate-100 pt-4 space-y-2 text-xs text-slate-600">
                  <div className="flex items-start gap-2.5">
                    <Building2 className="w-4 h-4 text-[#0F2D5C] shrink-0 mt-0.5" />
                    <div>
                      <p className="font-semibold text-slate-900">
                        {settings.legal_issuer_name || settings.organization_name || 'KALVI 40'}
                      </p>
                      {settings.registration_number && (
                        <p className="mt-0.5 text-slate-600">{settings.registration_number}</p>
                      )}
                      {settings.registered_address && (
                        <p className="mt-0.5 text-slate-500 leading-relaxed">
                          {settings.registered_address}
                        </p>
                      )}
                    </div>
                  </div>

                  {(settings.support_email || settings.support_phone) && (
                    <div className="pt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-slate-600">
                      {settings.support_email && (
                        <span className="inline-flex items-center gap-1.5">
                          <Mail className="w-3.5 h-3.5 text-[#1D4ED8]" />
                          {settings.support_email}
                        </span>
                      )}
                      {settings.support_phone && (
                        <span className="inline-flex items-center gap-1.5">
                          <Phone className="w-3.5 h-3.5 text-[#1D4ED8]" />
                          {settings.support_phone}
                        </span>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Optional Verified Impact Metrics (only if set in Admin Settings) */}
            {impactItems.length > 0 && (
              <div className="grid grid-cols-2 gap-3">
                {impactItems.map((item) => (
                  <div
                    key={item.label}
                    className="rounded-xl border border-slate-200 bg-white px-4 py-3.5"
                  >
                    <p className="text-[11px] font-medium text-slate-500">{item.label}</p>
                    <p className="mt-1 font-display font-bold text-lg text-[#0F2D5C] tabular-nums">
                      {item.value}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Right Column: Razorpay-Style Payment & Donation Card */}
          <div id="donate" className="lg:col-span-7 flex flex-col">
            <DonationFormCard config={config} />
          </div>
        </div>
      </section>
    </div>
  );
}
