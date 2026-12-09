import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Download,
  Eye,
  Loader2,
  Mail,
  Pencil,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import { useToast } from '../../components/ToastProvider.tsx';
import { downloadReceiptPdf } from '../../lib/downloadReceiptPdf.ts';
import { useRouter } from '../../lib/router.tsx';
import { DONATION_PURPOSES, formatINR } from '../../server/validation.ts';
import type { DonationWithDonor } from '../../types.ts';

export function AdminDonationsPage({ token }: { token: string }) {
  const { navigate } = useRouter();
  const { showToast } = useToast();

  const initialParams = new URLSearchParams(window.location.search);
  const initialEmailFilter =
    initialParams.get('emailStatus') === 'unsent' ? 'unsent' : 'all';

  const [donations, setDonations] = useState<DonationWithDonor[]>([]);
  const [unsentPaidEmailCount, setUnsentPaidEmailCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState(initialEmailFilter === 'unsent' ? 'paid' : 'all');
  const [emailStatus, setEmailStatus] = useState(initialEmailFilter);
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [selected, setSelected] = useState<DonationWithDonor | null>(null);
  const [resendingId, setResendingId] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);

  // Edit donation/donor modal state
  const [editing, setEditing] = useState<DonationWithDonor | null>(null);
  const [editForm, setEditForm] = useState({
    full_name: '',
    mobile: '',
    email: '',
    pan_number: '',
    address: '',
    purpose: DONATION_PURPOSES[0] as string,
  });
  const [savingEdit, setSavingEdit] = useState(false);

  const loadDonations = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set('search', search.trim());
      if (status !== 'all') params.set('status', status);
      if (emailStatus !== 'all') params.set('emailStatus', emailStatus);
      if (fromDate) params.set('fromDate', fromDate);
      if (toDate) params.set('toDate', toDate);

      const res = await fetch(`/api/admin/donations?${params.toString()}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load donations.');
      setDonations(data.donations ?? []);
      setUnsentPaidEmailCount(Number(data.unsentPaidEmailCount ?? 0));
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Failed to load donations.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const timer = window.setTimeout(loadDonations, 180);
    return () => window.clearTimeout(timer);
  }, [search, status, emailStatus, fromDate, toDate, token]);

  const openEditModal = (d: DonationWithDonor) => {
    setEditing(d);
    setEditForm({
      full_name: d.donor.full_name,
      mobile: d.donor.mobile,
      email: d.donor.email,
      pan_number: d.donor.pan_number ?? '',
      address: d.donor.address ?? '',
      purpose: d.purpose,
    });
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setSavingEdit(true);
    try {
      const res = await fetch(`/api/admin/donations/${encodeURIComponent(editing.id)}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(editForm),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast('error', data.error || 'Failed to save changes.');
        return;
      }
      showToast('success', 'Donation and donor details updated.');
      if (selected && selected.id === editing.id && data.donation) {
        setSelected(data.donation);
      }
      setEditing(null);
      await loadDonations();
    } catch {
      showToast('error', 'Failed to save changes.');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDownloadPdf = async (receiptNumber: string) => {
    try {
      await downloadReceiptPdf({
        receiptNumber,
        adminToken: token,
      });
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Unable to download PDF receipt.');
    }
  };

  const handleSyncRazorpay = async () => {
    setSyncing(true);
    try {
      const res = await fetch('/api/admin/razorpay/sync', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to sync Razorpay payments.');
      const totalSynced = (data.reconciledPendingCount ?? 0) + (data.importedCount ?? 0);
      if (totalSynced > 0) {
        showToast(
          'success',
          `Synced ${totalSynced} captured payment${totalSynced === 1 ? '' : 's'} from Razorpay.`
        );
      } else {
        showToast('info', 'All captured Razorpay payments are already synced.');
      }
      await loadDonations();
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Failed to sync Razorpay payments.');
    } finally {
      setSyncing(false);
    }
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
    if (emailStatus !== 'all') params.set('emailStatus', emailStatus);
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

  const purposeOptions = Array.from(
    new Set([...DONATION_PURPOSES, editForm.purpose].filter(Boolean))
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display font-bold text-2xl text-[#0F2D5C]">
            Donations Management
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Search donors, edit donor details, track unsent receipt emails, download PDFs, and export CSV.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={syncing}
            onClick={handleSyncRazorpay}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#EA580C] hover:bg-[#C2410C] disabled:opacity-60 text-white text-sm font-semibold whitespace-nowrap"
          >
            <RefreshCw className={`w-4 h-4 ${syncing ? 'animate-spin' : ''}`} />
            <span>{syncing ? 'Syncing...' : 'Sync from Razorpay'}</span>
          </button>

          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#0F2D5C] hover:bg-[#1E3A8A] text-white text-sm font-semibold whitespace-nowrap"
          >
            <Download className="w-4 h-4" />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      {/* Unsent Receipt Email Notification Banner */}
      {unsentPaidEmailCount > 0 && (
        <div
          role="alert"
          className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3.5 flex flex-wrap items-center justify-between gap-3"
        >
          <div className="flex items-start sm:items-center gap-2.5 text-xs sm:text-sm text-amber-950">
            <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5 sm:mt-0" />
            <span>
              <strong>
                {unsentPaidEmailCount} paid donation{unsentPaidEmailCount === 1 ? '' : 's'}
              </strong>{' '}
              did not receive the receipt email yet. Review the failure reason or click the email icon to send now.
            </span>
          </div>
          {emailStatus === 'unsent' ? (
            <button
              type="button"
              onClick={() => {
                setEmailStatus('all');
                setStatus('all');
              }}
              className="px-3 py-1.5 rounded-lg border border-amber-300 bg-white hover:bg-amber-100/60 text-xs font-semibold text-amber-950 whitespace-nowrap"
            >
              Show All Donations
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                setStatus('paid');
                setEmailStatus('unsent');
              }}
              className="px-3 py-1.5 rounded-lg bg-[#EA580C] hover:bg-[#C2410C] text-xs font-semibold text-white whitespace-nowrap"
            >
              Show Unsent Emails ({unsentPaidEmailCount})
            </button>
          )}
        </div>
      )}

      {/* Filters */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-end">
        <div className="lg:col-span-4">
          <label className="block text-xs font-medium text-slate-600 mb-1">
            Search Donor / Receipt / Payment ID
          </label>
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Name, email, mobile, PAN, address, receipt #..."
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
                className={`flex-1 px-2 py-1.5 text-xs font-medium rounded-md transition-colors capitalize whitespace-nowrap ${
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
          <label className="block text-xs font-medium text-slate-600 mb-1">
            Email Status
          </label>
          <select
            value={emailStatus}
            onChange={(e) => {
              const val = e.target.value;
              setEmailStatus(val);
              if (val === 'unsent' || val === 'failed') {
                setStatus('paid');
              }
            }}
            className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
          >
            <option value="all">All Emails</option>
            <option value="unsent">Not Sent / Failed ({unsentPaidEmailCount})</option>
            <option value="sent">Sent Only</option>
          </select>
        </div>

        <div className="lg:col-span-3 grid grid-cols-2 gap-2">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">From Date</label>
            <input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="w-full px-2.5 py-2 rounded-lg border border-slate-300 text-xs focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">To Date</label>
            <input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className="w-full px-2.5 py-2 rounded-lg border border-slate-300 text-xs focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
            />
          </div>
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
                  <th className="px-3.5 py-3 whitespace-nowrap">Address</th>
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
                {donations.map((d) => {
                  const isPaidUnsent = d.payment_status === 'paid' && d.email_status !== 'sent';
                  return (
                    <tr
                      key={d.id}
                      className={
                        isPaidUnsent ? 'bg-amber-50/40 hover:bg-amber-50/70' : 'hover:bg-slate-50/70'
                      }
                    >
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
                      <td
                        className="px-3.5 py-3 text-slate-600 max-w-[200px] truncate"
                        title={d.donor.address || ''}
                      >
                        {d.donor.address || '—'}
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
                      <td className="px-3.5 py-3 whitespace-nowrap">
                        {d.payment_status !== 'paid' ? (
                          <span className="text-slate-400">—</span>
                        ) : d.email_status === 'sent' ? (
                          <span className="font-semibold text-emerald-700">SENT</span>
                        ) : d.email_status === 'failed' ? (
                          <div className="max-w-[210px]">
                            <span className="font-semibold text-red-700">NOT SENT · FAILED</span>
                            {d.last_email_error && (
                              <p
                                className="text-[11px] text-red-600 truncate mt-0.5"
                                title={d.last_email_error}
                              >
                                {d.last_email_error}
                              </p>
                            )}
                          </div>
                        ) : (
                          <div className="max-w-[210px]">
                            <span className="font-semibold text-amber-800">NOT SENT</span>
                            <p className="text-[11px] text-amber-700 truncate mt-0.5">
                              {d.last_email_error || 'Receipt email not sent yet'}
                            </p>
                          </div>
                        )}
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
                          <button
                            type="button"
                            onClick={() => openEditModal(d)}
                            title="Edit Donor & Donation Details"
                            className="p-1.5 rounded border border-slate-200 text-slate-600 hover:text-[#0F2D5C] hover:bg-slate-50"
                          >
                            <Pencil className="w-3.5 h-3.5" />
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
                                title={
                                  isPaidUnsent
                                    ? 'Email Not Sent — Click to Send Now'
                                    : 'Resend Receipt Email'
                                }
                                className={`p-1.5 rounded border disabled:opacity-50 ${
                                  isPaidUnsent
                                    ? 'border-[#EA580C] bg-[#EA580C] text-white hover:bg-[#C2410C]'
                                    : 'border-slate-200 text-slate-600 hover:text-[#EA580C] hover:bg-slate-50'
                                }`}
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
                  );
                })}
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
                <dd
                  className={`font-semibold ${
                    selected.email_status === 'sent'
                      ? 'text-emerald-700'
                      : selected.email_status === 'failed'
                        ? 'text-red-700'
                        : 'text-amber-700'
                  }`}
                >
                  {selected.payment_status !== 'paid'
                    ? 'NOT APPLICABLE'
                    : selected.email_status === 'sent'
                      ? `SENT (${selected.email_attempts} attempt${selected.email_attempts === 1 ? '' : 's'})`
                      : `NOT SENT · ${selected.email_status.toUpperCase()} (${selected.email_attempts} attempt${selected.email_attempts === 1 ? '' : 's'})`}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Payment Method</dt>
                <dd className="uppercase text-slate-900">{selected.payment_method || '—'}</dd>
              </div>
              {selected.payment_status === 'paid' && selected.email_status !== 'sent' && (
                <div className="col-span-2 rounded-lg border border-red-200 bg-red-50 p-2.5 text-xs text-red-800">
                  <strong>Receipt Email Not Sent:</strong>{' '}
                  {selected.last_email_error || 'No email delivery attempt succeeded yet.'}
                </div>
              )}
              {selected.failure_reason && (
                <div className="col-span-2 rounded-lg border border-red-200 bg-red-50 p-2.5 text-xs text-red-800">
                  Gateway Failure Reason: {selected.failure_reason}
                </div>
              )}
            </dl>

            <div className="pt-3 border-t border-slate-200 flex flex-wrap justify-end gap-2.5">
              <button
                type="button"
                onClick={() => openEditModal(selected)}
                className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-800 hover:bg-slate-50 inline-flex items-center gap-1.5"
              >
                <Pencil className="w-3.5 h-3.5" />
                <span>Edit Details</span>
              </button>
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
                    disabled={resendingId === selected.id}
                    onClick={() => handleResendEmail(selected.id)}
                    className="px-4 py-2 rounded-lg bg-[#EA580C] text-xs font-semibold text-white hover:bg-[#C2410C] disabled:opacity-60"
                  >
                    {selected.email_status === 'sent' ? 'Resend Email' : 'Send Email Now'}
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Edit Donation & Donor Details Modal */}
      {editing && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveEdit}
            className="bg-white rounded-xl border border-slate-200 max-w-lg w-full p-6 shadow-xl space-y-4"
          >
            <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-3">
              <div>
                <h2 className="font-display font-bold text-lg text-[#0F2D5C]">
                  Edit Donation &amp; Donor Details
                </h2>
                <p className="text-xs font-mono text-slate-500 mt-0.5">
                  {editing.receipt_number || editing.razorpay_order_id} · ₹{formatINR(editing.amount)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditing(null)}
                aria-label="Close edit modal"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Donor Name <span className="text-red-600">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={editForm.full_name}
                  onChange={(e) => setEditForm({ ...editForm, full_name: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Mobile Number <span className="text-red-600">*</span>
                </label>
                <input
                  type="tel"
                  required
                  value={editForm.mobile}
                  onChange={(e) => setEditForm({ ...editForm, mobile: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm tabular-nums"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Email Address <span className="text-red-600">*</span>
                </label>
                <input
                  type="email"
                  required
                  value={editForm.email}
                  onChange={(e) => setEditForm({ ...editForm, email: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  PAN Number
                </label>
                <input
                  type="text"
                  maxLength={10}
                  value={editForm.pan_number}
                  onChange={(e) =>
                    setEditForm({ ...editForm, pan_number: e.target.value.toUpperCase() })
                  }
                  placeholder="ABCDE1234F"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm font-mono uppercase"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Donation Purpose <span className="text-red-600">*</span>
                </label>
                <select
                  value={editForm.purpose}
                  onChange={(e) => setEditForm({ ...editForm, purpose: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm"
                >
                  {purposeOptions.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Address <span className="text-red-600">*</span>
                </label>
                <textarea
                  rows={2}
                  required
                  value={editForm.address}
                  onChange={(e) => setEditForm({ ...editForm, address: e.target.value })}
                  placeholder="Door No., Street, City, State, PIN Code"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
            </div>

            <div className="pt-3 border-t border-slate-200 flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingEdit}
                className="px-4 py-2 rounded-lg bg-[#0F2D5C] hover:bg-[#1E3A8A] disabled:opacity-60 text-xs font-semibold text-white"
              >
                {savingEdit ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
