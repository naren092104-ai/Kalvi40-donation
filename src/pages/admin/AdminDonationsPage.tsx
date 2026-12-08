import React, { useEffect, useState } from 'react';
import { Download, Eye, Loader2, Mail, Search, X } from 'lucide-react';
import { useToast } from '../../components/ToastProvider.tsx';
import { useRouter } from '../../lib/router.tsx';
import { formatINR } from '../../server/validation.ts';
import type { DonationWithDonor } from '../../types.ts';

export function AdminDonationsPage({ token }: { token: string }) {
  const { navigate } = useRouter();
  const { showToast } = useToast();

  const [donations, setDonations] = useState<DonationWithDonor[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [selected, setSelected] = useState<DonationWithDonor | null>(null);
  const [resendingId, setResendingId] = useState<string | null>(null);

  const loadDonations = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set('search', search.trim());
      if (status !== 'all') params.set('status', status);
      if (fromDate) params.set('fromDate', fromDate);
      if (toDate) params.set('toDate', toDate);

      const res = await fetch(`/api/admin/donations?${params.toString()}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load donations.');
      setDonations(data.donations ?? []);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Failed to load donations.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const timer = window.setTimeout(loadDonations, 180);
    return () => window.clearTimeout(timer);
  }, [search, status, fromDate, toDate, token]);

  const handleDownloadPdf = async (receiptNumber: string) => {
    const res = await fetch(`/api/receipts/${encodeURIComponent(receiptNumber)}/pdf`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) {
      showToast('error', 'Unable to download PDF receipt.');
      return;
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `KALVI40_Donation_Receipt_${receiptNumber}.pdf`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleResendEmail = async (donationId: string) => {
    setResendingId(donationId);
    try {
      const res = await fetch(`/api/admin/donations/${encodeURIComponent(donationId)}/resend-email`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok) {
        showToast('error', data.error || 'Could not send receipt email.');
      } else if (data.sent) {
        showToast('success', 'Receipt email sent to donor.');
      } else {
        showToast('error', data.error || 'Email provider failed to send receipt.');
      }
      await loadDonations();
      if (selected && selected.id === donationId && data.donation) {
        setSelected(data.donation);
      }
    } catch {
      showToast('error', 'Failed to retry email delivery.');
    } finally {
      setResendingId(null);
    }
  };

  const handleExportCsv = async () => {
    const params = new URLSearchParams();
    if (search.trim()) params.set('search', search.trim());
    if (status !== 'all') params.set('status', status);
    if (fromDate) params.set('fromDate', fromDate);
    if (toDate) params.set('toDate', toDate);

    const res = await fetch(`/api/admin/donations/export.csv?${params.toString()}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) {
      showToast('error', 'Failed to export CSV.');
      return;
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `KALVI40_Donations_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display font-bold text-2xl text-[#0F2D5C]">
            Donations Management
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Search donors, filter transactions, download PDF receipts, retry failed emails, and export CSV.
          </p>
        </div>

        <button
          type="button"
          onClick={handleExportCsv}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#0F2D5C] hover:bg-[#1E3A8A] text-white text-sm font-semibold whitespace-nowrap"
        >
          <Download className="w-4 h-4" />
          <span>Export CSV</span>
        </button>
      </div>

      {/* Filters */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-end">
        <div className="lg:col-span-5">
          <label className="block text-xs font-medium text-slate-600 mb-1">
            Search Donor / Receipt / Payment ID
          </label>
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Name, email, mobile, PAN, receipt #..."
              className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
            />
          </div>
        </div>

        <div className="lg:col-span-3">
          <label className="block text-xs font-medium text-slate-600 mb-1">
            Payment Status
          </label>
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(['all', 'paid', 'pending', 'failed'] as const).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setStatus(s)}
                className={`flex-1 px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors capitalize ${
                  status === s
                    ? 'bg-white text-[#0F2D5C] shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {s}
              </button>
            ))}
          </div>
        </div>

        <div className="lg:col-span-2">
          <label className="block text-xs font-medium text-slate-600 mb-1">From Date</label>
          <input
            type="date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
          />
        </div>

        <div className="lg:col-span-2">
          <label className="block text-xs font-medium text-slate-600 mb-1">To Date</label>
          <input
            type="date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
          />
        </div>
      </div>

      {/* Table */}
      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        {loading ? (
          <div className="p-12 flex items-center justify-center">
            <Loader2 className="w-6 h-6 text-[#0F2D5C] animate-spin" />
          </div>
        ) : donations.length === 0 ? (
          <div className="p-12 text-center text-sm text-slate-500">
            No donations match the current search or filter criteria.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 font-semibold text-slate-600">
                <tr>
                  <th className="px-3.5 py-3 whitespace-nowrap">Receipt Number</th>
                  <th className="px-3.5 py-3 whitespace-nowrap">Donor Name</th>
                  <th className="px-3.5 py-3 whitespace-nowrap">Mobile</th>
                  <th className="px-3.5 py-3 whitespace-nowrap">Email</th>
                  <th className="px-3.5 py-3 whitespace-nowrap">PAN</th>
                  <th className="px-3.5 py-3 text-right whitespace-nowrap">Amount</th>
                  <th className="px-3.5 py-3 whitespace-nowrap">Payment ID</th>
                  <th className="px-3.5 py-3 whitespace-nowrap">Payment Status</th>
                  <th className="px-3.5 py-3 whitespace-nowrap">Receipt Status</th>
                  <th className="px-3.5 py-3 whitespace-nowrap">Email Status</th>
                  <th className="px-3.5 py-3 whitespace-nowrap">Donation Date</th>
                  <th className="px-3.5 py-3 text-right whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {donations.map((d) => (
                  <tr key={d.id} className="hover:bg-slate-50/70">
                    <td className="px-3.5 py-3 font-mono text-slate-900 whitespace-nowrap">
                      {d.receipt_number || '—'}
                    </td>
                    <td className="px-3.5 py-3 font-medium text-slate-900 whitespace-nowrap">
                      {d.donor.full_name}
                    </td>
                    <td className="px-3.5 py-3 font-mono text-slate-700 whitespace-nowrap">
                      {d.donor.mobile}
                    </td>
                    <td className="px-3.5 py-3 text-slate-700 whitespace-nowrap">
                      {d.donor.email}
                    </td>
                    <td className="px-3.5 py-3 font-mono text-slate-600 whitespace-nowrap">
                      {d.donor.pan_number || '—'}
                    </td>
                    <td className="px-3.5 py-3 text-right font-mono font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                      ₹{formatINR(d.amount)}
                    </td>
                    <td className="px-3.5 py-3 font-mono text-slate-600 whitespace-nowrap">
                      {d.razorpay_payment_id || '—'}
                    </td>
                    <td className="px-3.5 py-3 font-semibold whitespace-nowrap">
                      <span
                        className={
                          d.payment_status === 'paid'
                            ? 'text-emerald-700'
                            : d.payment_status === 'failed'
                              ? 'text-red-700'
                              : 'text-amber-700'
                        }
                      >
                        {d.payment_status.toUpperCase()}
                      </span>
                    </td>
                    <td className="px-3.5 py-3 font-medium text-slate-700 whitespace-nowrap capitalize">
                      {d.receipt_status}
                    </td>
                    <td className="px-3.5 py-3 font-semibold whitespace-nowrap">
                      <span
                        className={
                          d.email_status === 'sent'
                            ? 'text-emerald-700'
                            : d.email_status === 'failed'
                              ? 'text-red-700'
                              : 'text-slate-500'
                        }
                      >
                        {d.email_status.toUpperCase()}
                      </span>
                    </td>
                    <td className="px-3.5 py-3 text-slate-600 tabular-nums whitespace-nowrap">
                      {new Date(d.paid_at ?? d.created_at).toLocaleDateString('en-IN')}
                    </td>
                    <td className="px-3.5 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setSelected(d)}
                          title="View Details"
                          className="p-1.5 rounded border border-slate-200 text-slate-600 hover:text-[#0F2D5C] hover:bg-slate-50"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                        {d.payment_status === 'paid' && d.receipt_number && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleDownloadPdf(d.receipt_number!)}
                              title="Download PDF Receipt"
                              className="p-1.5 rounded border border-slate-200 text-slate-600 hover:text-[#0F2D5C] hover:bg-slate-50"
                            >
                              <Download className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={resendingId === d.id}
                              onClick={() => handleResendEmail(d.id)}
                              title="Resend Receipt Email"
                              className="p-1.5 rounded border border-slate-200 text-slate-600 hover:text-[#EA580C] hover:bg-slate-50 disabled:opacity-50"
                            >
                              {resendingId === d.id ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Mail className="w-3.5 h-3.5" />
                              )}
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Donor & Transaction Detail Modal */}
      {selected && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 max-w-lg w-full p-6 shadow-xl space-y-5">
            <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4">
              <div>
                <h2 className="font-display font-bold text-lg text-[#0F2D5C]">
                  Transaction &amp; Donor Details
                </h2>
                <p className="text-xs font-mono text-slate-500 mt-0.5">
                  {selected.receipt_number || selected.razorpay_order_id}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelected(null)}
                aria-label="Close modal"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
              <div>
                <dt className="text-xs text-slate-500">Donor Name</dt>
                <dd className="font-semibold text-slate-900">{selected.donor.full_name}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Amount</dt>
                <dd className="font-mono font-bold text-[#0F2D5C]">
                  ₹{formatINR(selected.amount)}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Mobile</dt>
                <dd className="font-mono text-slate-900">{selected.donor.mobile}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Email</dt>
                <dd className="text-slate-900 break-all">{selected.donor.email}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">PAN</dt>
                <dd className="font-mono text-slate-900">{selected.donor.pan_number || '—'}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Purpose</dt>
                <dd className="text-slate-900">{selected.purpose}</dd>
              </div>
              <div className="col-span-2">
                <dt className="text-xs text-slate-500">Address</dt>
                <dd className="text-slate-900">{selected.donor.address || '—'}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Razorpay Order ID</dt>
                <dd className="font-mono text-xs text-slate-800 break-all">
                  {selected.razorpay_order_id}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Razorpay Payment ID</dt>
                <dd className="font-mono text-xs text-slate-800 break-all">
                  {selected.razorpay_payment_id || '—'}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Email Status</dt>
                <dd className="font-semibold text-slate-900">
                  {selected.email_status.toUpperCase()} ({selected.email_attempts} attempt
                  {selected.email_attempts === 1 ? '' : 's'})
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Payment Method</dt>
                <dd className="uppercase text-slate-900">{selected.payment_method || '—'}</dd>
              </div>
              {selected.last_email_error && (
                <div className="col-span-2 rounded-lg border border-red-200 bg-red-50 p-2.5 text-xs text-red-800">
                  Last Email Error: {selected.last_email_error}
                </div>
              )}
              {selected.failure_reason && (
                <div className="col-span-2 rounded-lg border border-red-200 bg-red-50 p-2.5 text-xs text-red-800">
                  Gateway Failure Reason: {selected.failure_reason}
                </div>
              )}
            </dl>

            <div className="pt-3 border-t border-slate-200 flex flex-wrap justify-end gap-2.5">
              {selected.payment_status === 'paid' && selected.receipt_number && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setSelected(null);
                      navigate(`/receipt/${encodeURIComponent(selected.receipt_number!)}`);
                    }}
                    className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                  >
                    Preview Receipt
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDownloadPdf(selected.receipt_number!)}
                    className="px-4 py-2 rounded-lg bg-[#0F2D5C] text-xs font-semibold text-white hover:bg-[#1E3A8A]"
                  >
                    Download PDF
                  </button>
                  <button
                    type="button"
                    onClick={() => handleResendEmail(selected.id)}
                    className="px-4 py-2 rounded-lg bg-[#EA580C] text-xs font-semibold text-white hover:bg-[#C2410C]"
                  >
                    Resend Email
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
