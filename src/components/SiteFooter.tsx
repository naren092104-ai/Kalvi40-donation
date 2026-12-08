import React from 'react';
import { useRouter } from '../lib/router.tsx';
import type { PlatformSettings } from '../types.ts';
import { KalviLogo } from './KalviLogo.tsx';

export function SiteFooter({ settings }: { settings: PlatformSettings }) {
  const { navigate } = useRouter();
  const orgName = settings.organization_name || 'KALVI 40';

  return (
    <footer className="bg-[#0F2D5C] text-slate-200 border-t border-[#1E3A8A] no-print">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-12">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-10">
          <div>
            <div className="flex items-center gap-2.5 mb-4">
              <KalviLogo customLogoUrl={settings.custom_logo_data_url} size={32} inverted />
              <span className="font-display font-bold text-lg text-white">{orgName}</span>
            </div>
            <p className="text-sm text-blue-100/85 leading-relaxed max-w-sm">
              Empowering children through accessible, quality education and community learning opportunities.
            </p>
            {settings.registration_number && (
              <p className="mt-3 text-xs font-mono text-blue-200/80">
                Reg. No: {settings.registration_number}
              </p>
            )}
          </div>

          <div>
            <h3 className="font-display font-semibold text-sm text-white mb-4">Quick Links</h3>
            <ul className="space-y-2.5 text-sm text-blue-100/85">
              <li>
                <button type="button" onClick={() => navigate('/')} className="hover:text-white transition-colors">
                  Donation Portal
                </button>
              </li>
              <li>
                <button type="button" onClick={() => navigate('/donate')} className="hover:text-white transition-colors">
                  Donate Now
                </button>
              </li>
              <li>
                <button type="button" onClick={() => navigate('/admin/login')} className="hover:text-white transition-colors">
                  Admin Login
                </button>
              </li>
            </ul>
          </div>

          <div>
            <h3 className="font-display font-semibold text-sm text-white mb-4">Governance &amp; Legal</h3>
            <ul className="space-y-2.5 text-sm text-blue-100/85">
              <li>
                <button type="button" onClick={() => navigate('/privacy')} className="hover:text-white transition-colors">
                  Privacy Policy
                </button>
              </li>
              <li>
                <button type="button" onClick={() => navigate('/terms')} className="hover:text-white transition-colors">
                  Terms &amp; Conditions
                </button>
              </li>
              {settings.support_email && (
                <li className="pt-1 text-blue-100">Support: {settings.support_email}</li>
              )}
              {settings.support_phone && (
                <li className="text-blue-100">Phone: {settings.support_phone}</li>
              )}
              {settings.registered_address && (
                <li className="text-xs text-blue-200/80 leading-relaxed">
                  {settings.registered_address}
                </li>
              )}
            </ul>
          </div>
        </div>

        <div className="mt-10 pt-6 border-t border-blue-800/60 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-blue-200/80">
          <p>© {new Date().getFullYear()} {settings.legal_issuer_name || orgName}. All rights reserved.</p>
          <p>Secured online contributions via Razorpay</p>
        </div>
      </div>
    </footer>
  );
}
