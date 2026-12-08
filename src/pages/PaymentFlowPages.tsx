import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  Eye,
  Loader2,
  Mail,
  RefreshCw,
} from 'lucide-react';
import { motion } from 'motion/react';
import { useToast } from '../components/ToastProvider.tsx';
import { downloadReceiptPdf } from '../lib/downloadReceiptPdf.ts';
import { useRouter } from '../lib/router.tsx';
import { formatINR } from '../server/validation.ts';
import type { PublicPlatformConfig } from '../types.ts';

interface VerifiedDonationSummary {
  donationId: string;
  orderId: string;
  paymentId: string | null;
  status: 'pending' | 'paid' | 'failed';
  failureReason?: string | null;
  amount: number;
  purpose: string;
  donorName: string;
  receiptNumber: string | null;
  receiptToken: string | null;
  emailStatus: 'pending' | 'sent' | 'failed';
  emailError?: string | null;
  paidAt?: string | null;
}

export function PaymentProcessingPage() {
  const { search, navigate, navState } = useRouter();
  const stateObj = (navState ?? {}) as {
    orderId?: string;
    amount?: number;
    donorName?: string;
    pendingMessage?: string;
  };
  const params = new URLSearchParams(search);
  const orderId = params.get('orderId') || stateObj.orderId;

  useEffect(() => {
    if (!orderId) return;
    let active = true;
    const poll = async () => {
      try {
        const res = await fetch(`/api/donations/status/${encodeURIComponent(orderId)}`);
        if (!res.ok) return;
        const data = (await res.json()) as VerifiedDonationSummary;
        if (!active) return;
        if (data.status === 'paid') {
          navigate(`/payment/success/${encodeURIComponent(orderId)}`, { verification: data });
        } else if (data.status === 'failed') {
          navigate(`/payment/failure?orderId=${encodeURIComponent(orderId)}`, {
            reason: data.failureReason || 'Payment failed.',
          });
        }
      } catch {
        // Keep polling briefly
      }
    };
    const timer = window.setInterval(poll, 3000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [orderId, navigate]);

  return (
    <div className="bg-[#F8FAFC] min-h-[calc(100vh-4rem)] flex items-center justify-center px-4 py-16">
      <div className="max-w-md w-full bg-white rounded-xl border border-slate-200 p-8 text-center shadow-sm">
        <div className="mx-auto w-14 h-14 rounded-full bg-blue-50 flex items-center justify-center mb-5">
          <Loader2 className="w-7 h-7 text-[#1D4ED8] animate-spin" />
        </div>
        <h1 className="font-display font-bold text-2xl text-[#0F2D5C]">
          Verifying Your Payment
        </h1>
        <p className="mt-3 text-sm text-slate-600 leading-relaxed">
          {stateObj.pendingMessage ||
            'Please wait while we confirm payment capture with Razorpay and generate your official donation receipt.'}
        </p>
        {stateObj.amount && (
          <p className="mt-4 text-sm font-semibold text-slate-900 tabular-nums">
            Contribution: ₹{formatINR(stateObj.amount)}
          </p>
        )}
        <p className="mt-4 text-xs text-slate-500">
          Do not refresh or close this window.
        </p>
      </div>
    </div>
  );
}

export function PaymentSuccessPage({ orderId }: { orderId: string }) {
  const { navigate, navState } = useRouter();
  const { showToast } = useToast();
  const stateObj = (navState ?? {}) as { verification?: VerifiedDonationSummary };
  const [summary, setSummary] = useState<VerifiedDonationSummary | null>(
    stateObj.verification ?? null
  );
  const [loading, setLoading] = useState(!stateObj.verification);
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (summary && summary.orderId === orderId) return;
    let active = true;
    setLoading(true);
    fetch(`/api/donations/status/${encodeURIComponent(orderId)}`)
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Unable to load payment details.');
        if (active) setSummary(data);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Unable to load payment details.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [orderId, summary]);

  if (loading) {
    return (
      <div className="bg-[#F8FAFC] min-h-[calc(100vh-4rem)] flex items-center justify-center px-4 py-16">
        <div className="text-center">
          <Loader2 className="w-8 h-8 text-[#0F2D5C] animate-spin mx-auto mb-3" />
          <p className="text-sm text-slate-600">Loading verified receipt details...</p>
        </div>
      </div>
    );
  }

  if (error || !summary || summary.status !== 'paid') {
    return (
      <div className="bg-[#F8FAFC] min-h-[calc(100vh-4rem)] flex items-center justify-center px-4 py-16">
        <div className="max-w-md w-full bg-white rounded-xl border border-slate-200 p-8 text-center">
          <AlertCircle className="w-10 h-10 text-amber-600 mx-auto mb-4" />
          <h1 className="font-display font-bold text-xl text-[#0F2D5C]">
            Receipt Not Ready Yet
          </h1>
          <p className="mt-2 text-sm text-slate-600">
            {error || 'We could not confirm a paid status for this order yet.'}
          </p>
          <button
            type="button"
            onClick={() => navigate('/donate')}
            className="mt-6 px-5 py-2.5 rounded-lg bg-[#0F2D5C] text-white text-sm font-semibold"
          >
            Return to Donation Page
          </button>
        </div>
      </div>
    );
  }

  const canDownload = Boolean(summary.receiptNumber && summary.receiptToken);

  const handleDownloadPdf = async () => {
    if (!summary.receiptNumber || !summary.receiptToken || downloadingPdf) return;
    setDownloadingPdf(true);
    try {
      await downloadReceiptPdf({
        receiptNumber: summary.receiptNumber,
        receiptToken: summary.receiptToken,
      });
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Unable to download receipt PDF.');
    } finally {
      setDownloadingPdf(false);
    }
  };

  return (
    <div className="bg-[#F8FAFC] min-h-[calc(100vh-4rem)] py-12 px-4 sm:px-6">
      <div className="max-w-xl mx-auto bg-white rounded-xl border border-slate-200 shadow-sm p-6 sm:p-10">
        <motion.div
          initial={{ scale: 0.75, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
          className="mx-auto w-16 h-16 rounded-full bg-emerald-50 border border-emerald-200 flex items-center justify-center mb-5"
        >
          <CheckCircle2 className="w-9 h-9 text-emerald-600" />
        </motion.div>

        <div className="text-center">
          <h1 className="font-display font-bold text-2xl sm:text-3xl text-[#0F2D5C]">
            Thank You, {summary.donorName}
          </h1>
          <p className="mt-2 text-sm sm:text-base text-slate-600">
            Your contribution has been verified and received by KALVI 40.
          </p>
        </div>

        <div className="mt-8 rounded-xl border border-slate-200 bg-[#F8FAFC] divide-y divide-slate-200 text-sm">
          <div className="flex items-center justify-between px-4 py-3.5">
            <span className="text-slate-600">Donation Amount</span>
            <span className="font-display font-bold text-lg text-[#0F2D5C] tabular-nums">
              ₹{formatINR(summary.amount)}
            </span>
          </div>
          <div className="flex items-center justify-between px-4 py-3">
            <span className="text-slate-600">Receipt Number</span>
            <span className="font-mono font-semibold text-slate-900">
              {summary.receiptNumber}
            </span>
          </div>
          <div className="flex items-center justify-between px-4 py-3">
            <span className="text-slate-600">Payment ID</span>
            <span className="font-mono text-xs sm:text-sm text-slate-900">
              {summary.paymentId || 'N/A'}
            </span>
          </div>
          <div className="flex items-center justify-between px-4 py-3">
            <span className="text-slate-600">Purpose</span>
            <span className="font-medium text-slate-900 text-right">{summary.purpose}</span>
          </div>
        </div>

        {/* Authentic Email Confirmation Status */}
        <div
          className={`mt-5 rounded-lg border px-4 py-3 text-sm flex items-start gap-3 ${
            summary.emailStatus === 'sent'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : 'border-amber-200 bg-amber-50 text-amber-900'
          }`}
        >
          <Mail className="w-4 h-4 shrink-0 mt-0.5" />
          <div>
            {summary.emailStatus === 'sent' ? (
              <p>
                Official PDF receipt has been sent to your registered email address.
              </p>
            ) : (
              <p>
                Your official PDF receipt is ready below. Automatic email delivery could not be completed ({summary.emailError || 'SMTP pending'}); our team can resend it from the admin portal.
              </p>
            )}
          </div>
        </div>

        {/* Receipt Actions */}
        <div className="mt-7 flex flex-col sm:flex-row gap-3">
          {canDownload && (
            <button
              type="button"
              onClick={handleDownloadPdf}
              disabled={downloadingPdf}
              className="flex-1 inline-flex items-center justify-center gap-2 py-3 px-5 rounded-lg bg-[#EA580C] hover:bg-[#C2410C] disabled:opacity-60 text-white font-semibold text-sm transition-colors"
            >
              {downloadingPdf ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Download className="w-4 h-4" />
              )}
              <span>{downloadingPdf ? 'Preparing PDF...' : 'Download Receipt PDF'}</span>
            </button>
          )}

          {summary.receiptNumber && summary.receiptToken && (
            <button
              type="button"
              onClick={() =>
                navigate(
                  `/receipt/${encodeURIComponent(
                    summary.receiptNumber!
                  )}?token=${encodeURIComponent(summary.receiptToken!)}`
                )
              }
              className="flex-1 inline-flex items-center justify-center gap-2 py-3 px-5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-[#0F2D5C] font-semibold text-sm transition-colors"
            >
              <Eye className="w-4 h-4" />
              <span>Preview Receipt</span>
            </button>
          )}
        </div>

        <div className="mt-6 text-center">
          <button
            type="button"
            onClick={() => navigate('/')}
            className="text-sm font-medium text-slate-600 hover:text-[#0F2D5C]"
          >
            Return to KALVI 40 Home
          </button>
        </div>
      </div>
    </div>
  );
}

export function PaymentFailurePage({ config }: { config: PublicPlatformConfig }) {
  const { search, navigate, navState } = useRouter();
  const params = new URLSearchParams(search);
  const orderId = params.get('orderId');
  const stateObj = (navState ?? {}) as { reason?: string; retryDraft?: unknown };

  return (
    <div className="bg-[#F8FAFC] min-h-[calc(100vh-4rem)] flex items-center justify-center px-4 py-16">
      <div className="max-w-md w-full bg-white rounded-xl border border-slate-200 shadow-sm p-8 text-center">
        <div className="mx-auto w-14 h-14 rounded-full bg-red-50 border border-red-200 flex items-center justify-center mb-5">
          <AlertCircle className="w-8 h-8 text-red-600" />
        </div>
        <h1 className="font-display font-bold text-2xl text-slate-900">
          Payment Not Completed
        </h1>
        <p className="mt-3 text-sm text-slate-600 leading-relaxed">
          {stateObj.reason ||
            'Your payment could not be completed or verified. No official receipt has been issued.'}
        </p>
        {orderId && (
          <p className="mt-3 text-xs font-mono text-slate-500">Order Ref: {orderId}</p>
        )}

        <div className="mt-7 flex flex-col gap-3">
          <button
            type="button"
            onClick={() => navigate('/donate', { retryDraft: stateObj.retryDraft })}
            className="w-full inline-flex items-center justify-center gap-2 py-3 px-5 rounded-lg bg-[#EA580C] hover:bg-[#C2410C] text-white font-semibold text-sm transition-colors"
          >
            <RefreshCw className="w-4 h-4" />
            <span>Retry Payment</span>
          </button>
          <button
            type="button"
            onClick={() => navigate('/')}
            className="w-full py-2.5 px-4 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-medium text-sm transition-colors"
          >
            {config.settings.support_email
              ? `Support: ${config.settings.support_email}`
              : 'Return to Donation Portal'}
          </button>
        </div>
      </div>
    </div>
  );
}
