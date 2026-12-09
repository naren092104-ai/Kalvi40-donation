import React, { useEffect, useState } from 'react';
import { ArrowLeft, Download, Loader2, Printer } from 'lucide-react';
import { KalviLogo } from '../components/KalviLogo.tsx';
import { useToast } from '../components/ToastProvider.tsx';
import { downloadReceiptPdf } from '../lib/downloadReceiptPdf.ts';
import { useRouter } from '../lib/router.tsx';
import { formatINR, numberToIndianWords } from '../server/validation.ts';
import type { DonationWithDonor, PlatformSettings } from '../types.ts';

export function ReceiptPreviewPage({
  receiptNumber,
  adminToken,
}: {
  receiptNumber: string;
  adminToken: string | null;
}) {
  const { search, navigate } = useRouter();
  const { showToast } = useToast();
  const params = new URLSearchParams(search);
  const tokenParam = params.get('token');

  const [donation, setDonation] = useState<DonationWithDonor | null>(null);
  const [settings, setSettings] = useState<PlatformSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');

    const headers: Record<string, string> = {};
    if (adminToken) {
      headers.Authorization = `Bearer ${adminToken}`;
    }
    const qs = tokenParam ? `?token=${encodeURIComponent(tokenParam)}` : '';

    fetch(`/api/receipts/${encodeURIComponent(receiptNumber)}/preview${qs}`, {
      headers,
    })
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Unable to load receipt preview.');
        if (active) {
          setDonation(data.donation);
          setSettings(data.settings);
        }
      })
      .catch((err) => {
        if (active) {
          setError(err instanceof Error ? err.message : 'Unable to load receipt preview.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [receiptNumber, tokenParam, adminToken]);

  const handleDownloadPdf = async () => {
    try {
      await downloadReceiptPdf({
        receiptNumber,
        receiptToken: tokenParam,
        adminToken,
      });
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Failed to download PDF receipt.');
    }
  };

  if (loading) {
    return (
      <div className="bg-[#F8FAFC] min-h-[calc(100vh-4rem)] flex items-center justify-center p-8">
        <Loader2 className="w-8 h-8 text-[#0F2D5C] animate-spin" />
      </div>
    );
  }

  if (error || !donation || !settings) {
    return (
      <div className="bg-[#F8FAFC] min-h-[calc(100vh-4rem)] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white rounded-xl border border-slate-200 p-8 text-center">
          <h1 className="font-display font-bold text-xl text-[#0F2D5C]">
            Receipt Unavailable
          </h1>
          <p className="mt-2 text-sm text-slate-600">
            {error || 'Official receipt could not be loaded.'}
          </p>
          <button
            type="button"
            onClick={() => navigate('/')}
            className="mt-6 px-5 py-2.5 rounded-lg bg-[#0F2D5C] text-white text-sm font-semibold"
          >
            Back to Home
          </button>
        </div>
      </div>
    );
  }

  const receiptDateUpper = new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'Asia/Kolkata',
  })
    .format(new Date(donation.paid_at ?? donation.created_at))
    .toUpperCase();

  const txNumericDate = new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone: 'Asia/Kolkata',
  })
    .format(new Date(donation.paid_at ?? donation.created_at))
    .replace(/\//g, '-');

  const rawOrgName = (settings.organization_name || 'KALVI40').trim();
  const brandTitle = /^kalvi\s*40$/i.test(rawOrgName) ? 'KALVI40' : rawOrgName;
  const legalIssuer = (settings.legal_issuer_name || '').trim();
  const amountStr = `${formatINR(donation.amount)}/-`;
  const wordsClean = numberToIndianWords(donation.amount)
    .replace(/^Rupees\s+/i, '')
    .replace(/\s+Only$/i, '');

  const donorDisplay = donation.donor.pan_number
    ? `${donation.donor.full_name} (PAN: ${donation.donor.pan_number})`
    : donation.donor.full_name;
  const donorAddress = donation.donor.address?.trim() || '';
  const hasAddress = donorAddress.length > 0;

  const regText = settings.registration_number?.trim()
    ? settings.registration_number.trim().startsWith('(')
      ? settings.registration_number.trim()
      : `(${settings.registration_number.trim()})`
    : '';

  return (
    <div className="bg-[#F1F5F9] min-h-[calc(100vh-4rem)] py-8 px-4 sm:px-6">
      <div className="max-w-4xl mx-auto">
        {/* Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-3 mb-5 no-print">
          <button
            type="button"
            onClick={() => navigate(adminToken ? '/admin/receipts' : '/')}
            className="inline-flex items-center gap-2 text-sm font-medium text-slate-700 hover:text-[#0F2D5C]"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>{adminToken ? 'Back to Receipt Management' : 'Back to Home'}</span>
          </button>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-sm font-medium text-slate-800"
            >
              <Printer className="w-4 h-4" />
              <span>Print</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadPdf}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#EA580C] hover:bg-[#C2410C] text-sm font-semibold text-white"
            >
              <Download className="w-4 h-4" />
              <span>Download PDF</span>
            </button>
          </div>
        </div>

        {/* Classic Physical-Style Horizontal Receipt Slip */}
        <div className="bg-white border border-slate-300 shadow-sm rounded-md p-5 sm:p-8 text-slate-800">
          {/* Header with Logo & Centered KALVI40 + Legal Trust Details */}
          <div className="relative flex flex-col items-center text-center pb-4">
            <div className="sm:absolute sm:left-0 sm:top-0 mb-3 sm:mb-0">
              <KalviLogo customLogoUrl={settings.custom_logo_data_url} size={56} />
            </div>

            <h1 className="font-display font-bold text-xl sm:text-2xl text-[#0F2D5C] tracking-tight leading-none">
              {brandTitle}
            </h1>
            {legalIssuer && legalIssuer.toLowerCase() !== brandTitle.toLowerCase() && (
              <p className="mt-1.5 text-xs font-bold tracking-wide text-slate-800">
                {legalIssuer}
              </p>
            )}
            {regText && (
              <p className="mt-1 text-xs font-semibold text-slate-700">{regText}</p>
            )}
            {settings.registered_address && (
              <p className="mt-0.5 text-xs font-semibold text-slate-700 max-w-xl">
                {settings.registered_address}
              </p>
            )}
          </div>

          {/* Row 2: R. No. | [ RECEIPT ] | Date */}
          <div className="mt-2 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-baseline gap-2 text-sm">
              <span className="font-semibold text-slate-800 whitespace-nowrap">R. No. :</span>
              <span className="font-mono font-bold text-[#1E3A8A] border-b border-dotted border-slate-500 px-2 pb-0.5 min-w-[155px]">
                {donation.receipt_number}
              </span>
            </div>

            <div className="bg-[#0F2D5C] text-white font-display font-bold text-xs tracking-widest px-5 py-1.5 self-start sm:self-auto">
              RECEIPT
            </div>

            <div className="flex items-baseline gap-2 text-sm">
              <span className="font-semibold text-slate-800 whitespace-nowrap">Date :</span>
              <span className="font-mono font-bold text-[#1E3A8A] border-b border-dotted border-slate-500 px-2 pb-0.5 min-w-[115px]">
                {receiptDateUpper}
              </span>
            </div>
          </div>

          {/* Body Dotted Lines */}
          <div className="mt-6 space-y-4 text-sm sm:text-[15px]">
            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
              <span className="italic text-slate-800">Received with thanks from Mr./Mrs.</span>
              <span className="flex-1 min-w-[180px] font-semibold text-[#1E3A8A] border-b border-dotted border-slate-500 px-2 pb-0.5">
                {donorDisplay}
              </span>
              <span className="italic text-slate-800">the sum of</span>
            </div>

            {hasAddress && (
              <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                <span className="italic text-slate-800">Address :</span>
                <span className="flex-1 min-w-[200px] font-semibold text-sm text-[#1E3A8A] border-b border-dotted border-slate-500 px-2 pb-0.5">
                  {donorAddress}
                </span>
              </div>
            )}

            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
              <span className="font-semibold italic text-slate-800">Rs.</span>
              <span className="font-bold text-[#1E3A8A] tabular-nums border-b border-dotted border-slate-500 px-2 pb-0.5 min-w-[95px]">
                {amountStr}
              </span>
              <span className="italic text-slate-800">(Rupees</span>
              <span className="flex-1 min-w-[180px] font-semibold text-[#1E3A8A] border-b border-dotted border-slate-500 px-2 pb-0.5">
                {wordsClean}
              </span>
              <span className="italic text-slate-800">only)</span>
            </div>

            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
              <span className="italic text-slate-800">towards</span>
              <span className="flex-1 min-w-[200px] font-semibold text-[#1E3A8A] border-b border-dotted border-slate-500 px-2 pb-0.5">
                Donation - {brandTitle} ({donation.purpose})
              </span>
            </div>

            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
              <span className="italic text-slate-800">by Online / UPI / Card :</span>
              <span className="flex-1 min-w-[180px] font-semibold text-xs sm:text-sm text-[#1E3A8A] border-b border-dotted border-slate-500 px-2 pb-0.5">
                Online ({(donation.payment_method || 'ONLINE').toUpperCase()}) ·{' '}
                {donation.razorpay_payment_id || donation.razorpay_order_id}
              </span>
              <span className="font-semibold italic text-slate-800">Dt.</span>
              <span className="font-mono font-bold text-xs sm:text-sm text-[#1E3A8A] border-b border-dotted border-slate-500 px-2 pb-0.5 min-w-[95px]">
                {txNumericDate}
              </span>
            </div>
          </div>

          {/* Bottom 3-Column Footer */}
          <div className="mt-8 pt-2 grid grid-cols-1 sm:grid-cols-12 gap-6 items-end">
            <div className="sm:col-span-4">
              <div className="flex items-baseline gap-2">
                <span className="font-bold italic text-xl text-slate-800">Rs.</span>
                <span className="font-bold text-xl text-[#1E3A8A] tabular-nums border-b border-slate-700 px-2 pb-0.5 min-w-[120px]">
                  {amountStr}
                </span>
              </div>
              <p className="mt-2 text-[11px] text-slate-500">
                Donor: {donation.donor.mobile} · {donation.donor.email}
              </p>
            </div>

            <div className="sm:col-span-4">
              <div className="border border-slate-400 px-3 py-2.5 text-center min-h-[62px] flex flex-col justify-center">
                {settings.tax_exemption_verified && settings.tax_exemption_text.trim() ? (
                  <p className="text-[11px] font-semibold text-slate-700 leading-snug">
                    {settings.tax_exemption_text}
                  </p>
                ) : (
                  <>
                    <p className="text-[11px] font-bold text-[#0F2D5C]">
                      VERIFIED DIGITAL RECEIPT
                    </p>
                    <p className="mt-0.5 text-[10px] font-mono text-slate-500 truncate">
                      Order: {donation.razorpay_order_id}
                    </p>
                    <p className="mt-0.5 text-[10px] font-bold text-emerald-700">
                      STATUS: VERIFIED PAID
                    </p>
                  </>
                )}
              </div>
            </div>

            <div className="sm:col-span-4 text-center">
              <p className="text-xs font-bold text-slate-800">For {legalIssuer || brandTitle}</p>
              <div className="mt-6 border-t border-slate-500 pt-1">
                {settings.authorized_signatory_name && (
                  <p className="text-xs italic font-semibold text-[#1E3A8A]">
                    {settings.authorized_signatory_name}
                  </p>
                )}
                <p className="text-xs font-bold text-slate-800">
                  {settings.authorized_signatory_title || 'Managing Trustee'}
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
