import React, { useEffect, useState } from 'react';
import { Download, Eye, Loader2, Mail, Search } from 'lucide-react';
import { useToast } from '../../components/ToastProvider.tsx';
import { downloadReceiptPdf } from '../../lib/downloadReceiptPdf.ts';
import { useRouter } from '../../lib/router.tsx';
import { formatINR } from '../../server/validation.ts';
import type { DonationWithDonor } from '../../types.ts';

export function AdminReceiptsPage({ token }: { token: string }) {
  const { navigate } = useRouter();
  const { showToast } = useToast();
  const [receipts, setReceipts] = useState<DonationWithDonor[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [resendingId, setResendingId] = useState<string | null>(null);

  const loadReceipts = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ status: 'paid' });
      if (search.trim()) params.set('search', search.trim());
      const res = await fetch(`/api/admin/donations?${params.toString()}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load receipts.');
      setReceipts((data.donations ?? []).filter((d: DonationWithDonor) => Boolean(d.receipt_number)));
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Failed to load receipts.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const t = window.setTimeout(loadReceipts, 180);
    return () => window.clearTimeout(t);
  }, [search, token]);

  const handleDownloadPdf = async (receiptNumber: string) => {
    try {
      await downloadReceiptPdf({
        receiptNumber,
        adminToken: token,
      });
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Failed to download PDF.');
    }
  };

  const handleResend = async (donationId: string) => {
    setResendingId(donationId);
    try {
      const res = await fetch(`/api/admin/donations/${encodeURIComponent(donationId)}/resend-email`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (res.ok && data.sent) {
        showToast('success', 'Receipt email delivered.');
      } else {
        showToast('error', data.error || 'Email delivery failed.');
      }
      await loadReceipts();
    } catch {
      showToast('error', 'Failed to resend receipt email.');
    } finally {
      setResendingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display font-bold text-2xl text-[#0F2D5C]">
            Receipt Management
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Official sequential receipts issued strictly after server-verified Razorpay payment capture.
          </p>
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search receipt # or donor..."
            className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
          />
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        {loading ? (
          <div className="p-12 flex items-center justify-center">
            <Loader2 className="w-6 h-6 text-[#0F2D5C] animate-spin" />
          </div>
        ) : receipts.length === 0 ? (
          <div className="p-12 text-center text-sm text-slate-500">
            No official receipts generated yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                <tr>
                  <th className="px-4 py-3">Receipt Number</th>
                  <th className="px-4 py-3">Donor Name</th>
                  <th className="px-4 py-3">Email</th>
                  <th className="px-4 py-3 text-right">Amount</th>
                  <th className="px-4 py-3">Email Status</th>
                  <th className="px-4 py-3">Issued Date</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {receipts.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-mono font-semibold text-[#0F2D5C]">
                      {r.receipt_number}
                    </td>
                    <td className="px-4 py-3 font-medium text-slate-900">{r.donor.full_name}</td>
                    <td className="px-4 py-3 text-slate-600">{r.donor.email}</td>
                    <td className="px-4 py-3 text-right font-mono font-semibold text-slate-900 tabular-nums">
                      ₹{formatINR(r.amount)}
                    </td>
                    <td className="px-4 py-3">
                      {r.email_status === 'sent' ? (
                        <span className="text-xs font-semibold text-emerald-700">SENT</span>
                      ) : r.email_status === 'failed' ? (
                        <div className="max-w-[220px]">
                          <span className="text-xs font-semibold text-red-700">
                            NOT SENT · FAILED
                          </span>
                          {r.last_email_error && (
                            <p
                              className="text-[11px] text-red-600 truncate mt-0.5"
                              title={r.last_email_error}
                            >
                              {r.last_email_error}
                            </p>
                          )}
                        </div>
                      ) : (
                        <div className="max-w-[220px]">
                          <span className="text-xs font-semibold text-amber-800">NOT SENT</span>
                          <p className="text-[11px] text-amber-700 truncate mt-0.5">
                            {r.last_email_error || 'Receipt email not sent yet'}
                          </p>
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600 tabular-nums">
                      {new Date(r.paid_at ?? r.created_at).toLocaleDateString('en-IN')}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            navigate(`/receipt/${encodeURIComponent(r.receipt_number!)}`)
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>Preview</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDownloadPdf(r.receipt_number!)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>PDF</span>
                        </button>
                        <button
                          type="button"
                          disabled={resendingId === r.id}
                          onClick={() => handleResend(r.id)}
                          className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded text-xs font-medium text-white disabled:opacity-50 ${
                            r.email_status === 'sent'
                              ? 'bg-[#0F2D5C] hover:bg-[#1E3A8A]'
                              : 'bg-[#EA580C] hover:bg-[#C2410C]'
                          }`}
                        >
                          <Mail className="w-3.5 h-3.5" />
                          <span>
                            {r.email_status === 'sent'
                              ? 'Resend'
                              : r.email_status === 'failed'
                                ? 'Retry Email'
                                : 'Send Email'}
                          </span>
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
