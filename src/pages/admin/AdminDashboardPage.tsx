import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Loader2,
  RefreshCw,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { useToast } from '../../components/ToastProvider.tsx';
import { useRouter } from '../../lib/router.tsx';
import { formatINR } from '../../server/validation.ts';
import type {
  DashboardStats,
  DonationWithDonor,
  PaymentWebhookEvent,
  RazorpayCapturedPayment,
  RazorpayStatusSummary,
} from '../../types.ts';

export function AdminDashboardPage({ token }: { token: string }) {
  const { navigate } = useRouter();
  const { showToast } = useToast();
  const [loading, setLoading] = useState(true);
  const [testingConn, setTestingConn] = useState(false);
  const [syncingPayments, setSyncingPayments] = useState(false);
  const [error, setError] = useState('');
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [recentDonations, setRecentDonations] = useState<DonationWithDonor[]>([]);
  const [webhookEvents, setWebhookEvents] = useState<PaymentWebhookEvent[]>([]);
  const [razorpayStatus, setRazorpayStatus] = useState<RazorpayStatusSummary | null>(null);
  const [capturedPayments, setCapturedPayments] = useState<RazorpayCapturedPayment[]>([]);
  const [capturedPaymentsError, setCapturedPaymentsError] = useState<string | null>(null);

  const loadData = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/admin/dashboard', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load dashboard.');
      setStats(data.stats);
      setRecentDonations(data.recentDonations ?? []);
      setWebhookEvents(data.webhookEvents ?? []);
      setRazorpayStatus(data.razorpayStatus ?? null);
      setCapturedPayments(data.capturedPayments ?? []);
      setCapturedPaymentsError(data.capturedPaymentsError ?? null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load dashboard.');
    } finally {
      setLoading(false);
    }
  };

  const handleSyncCapturedPayments = async () => {
    setSyncingPayments(true);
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
        showToast('info', 'All captured Razorpay payments are already recorded.');
      }
      await loadData();
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Razorpay sync failed.');
    } finally {
      setSyncingPayments(false);
    }
  };

  const handleTestConnection = async () => {
    setTestingConn(true);
    try {
      const res = await fetch('/api/admin/razorpay/verify-connection', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to test Razorpay connection.');
      setRazorpayStatus(data.razorpayStatus);
      if (data.razorpayStatus?.connectionStatus === 'connected') {
        showToast('success', 'Razorpay API connection verified.');
      } else {
        showToast('error', data.razorpayStatus?.statusMessage || 'Razorpay authentication failed.');
      }
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Connection test failed.');
    } finally {
      setTestingConn(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [token]);

  if (loading && !stats) {
    return (
      <div className="py-20 flex items-center justify-center">
        <Loader2 className="w-7 h-7 text-[#0F2D5C] animate-spin" />
      </div>
    );
  }

  if (error && !stats) {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 p-6 text-sm text-red-900">
        {error}
      </div>
    );
  }

  const cards = [
    {
      label: 'Total Donations',
      value: `₹${formatINR(stats?.totalDonationsAmount ?? 0)}`,
      sub: 'Verified captured volume',
    },
    {
      label: 'Successful Payments',
      value: String(stats?.totalSuccessfulTransactions ?? 0),
      sub: 'Paid & receipted orders',
    },
    {
      label: 'Total Donors',
      value: String(stats?.totalDonors ?? 0),
      sub: 'Unique verified contributors',
    },
    {
      label: "Today's Donations",
      value: `₹${formatINR(stats?.todaysDonationsAmount ?? 0)}`,
      sub: `${stats?.todaysDonationsCount ?? 0} verified today`,
    },
    {
      label: 'Pending Payments',
      value: String(stats?.pendingPaymentsCount ?? 0),
      sub: 'Awaiting checkout or webhook',
    },
    {
      label: 'Failed Payments',
      value: String(stats?.failedPaymentsCount ?? 0),
      sub: 'Cancelled or declined attempts',
    },
  ];

  const isConnected = razorpayStatus?.connectionStatus === 'connected';
  const isAuthFailed = razorpayStatus?.connectionStatus === 'auth_failed';

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display font-bold text-2xl text-[#0F2D5C]">
            Donation Overview
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Real-time verified transactions, Razorpay gateway diagnostics, and donor totals.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={loadData}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-sm font-medium text-slate-700"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={() => navigate('/admin/donations')}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#0F2D5C] hover:bg-[#1E3A8A] text-white text-sm font-semibold"
          >
            <span>Manage Donations</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Unsent Receipt Emails Alert */}
      {(stats?.unsentEmailsCount ?? 0) > 0 && (
        <div
          role="alert"
          className="rounded-xl border border-amber-300 bg-amber-50 px-5 py-3.5 flex flex-wrap items-center justify-between gap-3"
        >
          <div className="flex items-start sm:items-center gap-2.5 text-xs sm:text-sm text-amber-950">
            <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5 sm:mt-0" />
            <span>
              <strong>
                {stats?.unsentEmailsCount} paid donation
                {stats?.unsentEmailsCount === 1 ? '' : 's'}
              </strong>{' '}
              did not receive the receipt email.
            </span>
          </div>
          <button
            type="button"
            onClick={() => navigate('/admin/donations?emailStatus=unsent')}
            className="px-3.5 py-1.5 rounded-lg bg-[#EA580C] hover:bg-[#C2410C] text-xs font-semibold text-white whitespace-nowrap"
          >
            View &amp; Send Emails
          </button>
        </div>
      )}

      {/* Razorpay Integration Status Card */}
      {razorpayStatus && (
        <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <ShieldCheck className="w-5 h-5 text-[#0F2D5C]" />
              <h2 className="font-display font-semibold text-base text-[#0F2D5C]">
                Razorpay Payment Gateway Integration
              </h2>
            </div>
            <button
              type="button"
              disabled={testingConn}
              onClick={handleTestConnection}
              className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-60 text-xs font-semibold text-slate-700"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${testingConn ? 'animate-spin' : ''}`} />
              <span>{testingConn ? 'Verifying...' : 'Test Connection'}</span>
            </button>
          </div>

          <div className="p-5 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
              <div className="rounded-lg bg-slate-50 border border-slate-200 p-3.5">
                <p className="text-slate-500">Payment Gateway Status</p>
                <p
                  className={`mt-1.5 font-semibold flex items-center gap-1.5 ${
                    isConnected
                      ? 'text-emerald-700'
                      : isAuthFailed
                        ? 'text-red-700'
                        : 'text-amber-700'
                  }`}
                >
                  {isConnected ? (
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                  ) : isAuthFailed ? (
                    <XCircle className="w-4 h-4 shrink-0" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                  )}
                  <span>
                    {isConnected
                      ? 'Active & Ready'
                      : isAuthFailed
                        ? 'Authentication Failed'
                        : razorpayStatus.gatewayStatus === 'not_configured'
                          ? 'Not Configured'
                          : 'Gateway Error'}
                  </span>
                </p>
              </div>

              <div className="rounded-lg bg-slate-50 border border-slate-200 p-3.5">
                <p className="text-slate-500">Razorpay Mode</p>
                <p className="mt-1.5 font-semibold text-slate-900">
                  {razorpayStatus.mode === 'test'
                    ? 'Test Mode (rzp_test_)'
                    : razorpayStatus.mode === 'live'
                      ? 'Live Mode (rzp_live_)'
                      : 'Unconfigured'}
                </p>
              </div>

              <div className="rounded-lg bg-slate-50 border border-slate-200 p-3.5">
                <p className="text-slate-500">API Key Configuration</p>
                <p className="mt-1.5 font-mono text-slate-900">
                  {razorpayStatus.keyIdMasked || 'Key ID: Not Set'}
                </p>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  Secret Key: {razorpayStatus.secretMask}
                </p>
              </div>

              <div className="rounded-lg bg-slate-50 border border-slate-200 p-3.5">
                <p className="text-slate-500">Connection Status</p>
                <p
                  className={`mt-1.5 font-semibold ${
                    isConnected
                      ? 'text-emerald-700'
                      : isAuthFailed
                        ? 'text-red-700'
                        : 'text-amber-700'
                  }`}
                >
                  {isConnected
                    ? 'Connected (Verified)'
                    : isAuthFailed
                      ? 'Rejected by Razorpay API'
                      : razorpayStatus.connectionStatus === 'not_configured'
                        ? 'Awaiting Secrets'
                        : 'Connection Error'}
                </p>
                <p className="mt-0.5 text-[11px] text-slate-500 tabular-nums">
                  Checked {new Date(razorpayStatus.checkedAt).toLocaleTimeString('en-IN')}
                </p>
              </div>
            </div>

            <div
              className={`rounded-lg border px-4 py-3 text-xs leading-relaxed ${
                isConnected
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                  : isAuthFailed
                    ? 'border-red-200 bg-red-50 text-red-900'
                    : 'border-amber-200 bg-amber-50 text-amber-900'
              }`}
            >
              {razorpayStatus.statusMessage}
            </div>
          </div>
        </section>
      )}

      {/* 6 Required Dashboard Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
        {cards.map((c) => (
          <div
            key={c.label}
            className="rounded-xl border border-slate-200 bg-white p-5"
          >
            <p className="text-xs font-medium text-slate-500">{c.label}</p>
            <p className="mt-2 font-display font-bold text-2xl sm:text-3xl text-[#0F2D5C] tabular-nums">
              {c.value}
            </p>
            <p className="mt-1.5 text-xs text-slate-500">{c.sub}</p>
          </div>
        ))}
      </div>

      {/* Live Razorpay Captured Payments (Who All Paid in Razorpay) */}
      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display font-semibold text-base text-[#0F2D5C]">
              Razorpay Captured Payments
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Live list of donors whose payments are captured in Razorpay ({capturedPayments.length}{' '}
              total
              {capturedPayments.filter((p) => !p.linkedDonationId).length > 0
                ? `, ${capturedPayments.filter((p) => !p.linkedDonationId).length} unsynced`
                : ''}
              )
            </p>
          </div>
          <button
            type="button"
            disabled={syncingPayments}
            onClick={handleSyncCapturedPayments}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-[#EA580C] hover:bg-[#C2410C] disabled:opacity-60 text-white text-xs font-semibold whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncingPayments ? 'animate-spin' : ''}`} />
            <span>{syncingPayments ? 'Syncing...' : 'Sync Captured Payments'}</span>
          </button>
        </div>

        {capturedPaymentsError ? (
          <div className="p-6 text-xs text-amber-800 bg-amber-50">{capturedPaymentsError}</div>
        ) : capturedPayments.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            No captured payments found in Razorpay for the active API keys yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                <tr>
                  <th className="px-4 py-3 whitespace-nowrap">Donor / Payer</th>
                  <th className="px-4 py-3 whitespace-nowrap">Contact</th>
                  <th className="px-4 py-3 whitespace-nowrap">Method &amp; Details</th>
                  <th className="px-4 py-3 whitespace-nowrap">Payment / Order ID</th>
                  <th className="px-4 py-3 text-right whitespace-nowrap">Amount</th>
                  <th className="px-4 py-3 whitespace-nowrap">Receipt</th>
                  <th className="px-4 py-3 whitespace-nowrap">Captured At</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {capturedPayments.map((p) => (
                  <tr key={p.paymentId} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <p className="font-medium text-slate-900">{p.donorName}</p>
                      <p className="text-xs text-slate-500">{p.purpose}</p>
                    </td>
                    <td className="px-4 py-3 text-xs">
                      <p className="text-slate-800">{p.email || '—'}</p>
                      <p className="font-mono text-slate-500">{p.contact || '—'}</p>
                    </td>
                    <td className="px-4 py-3 text-xs">
                      <span className="font-mono font-semibold uppercase text-slate-800">
                        {p.method || '—'}
                      </span>
                      {p.methodDetails && (
                        <p className="font-mono text-slate-500">{p.methodDetails}</p>
                      )}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs">
                      <p className="text-slate-900">{p.paymentId}</p>
                      <p className="text-slate-500">{p.orderId || 'Direct Payment'}</p>
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                      ₹{formatINR(p.amount)}
                    </td>
                    <td className="px-4 py-3 text-xs whitespace-nowrap">
                      {p.linkedReceiptNumber ? (
                        <button
                          type="button"
                          onClick={() =>
                            navigate(`/receipt/${encodeURIComponent(p.linkedReceiptNumber!)}`)
                          }
                          className="font-mono font-semibold text-[#1D4ED8] hover:underline"
                        >
                          {p.linkedReceiptNumber}
                        </button>
                      ) : (
                        <span className="font-semibold text-amber-700">Not Synced</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600 tabular-nums whitespace-nowrap">
                      {new Date(p.createdAt).toLocaleString('en-IN')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Transaction History */}
      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <h2 className="font-display font-semibold text-base text-[#0F2D5C]">
            Transaction History
          </h2>
          <button
            type="button"
            onClick={() => navigate('/admin/donations')}
            className="text-xs font-semibold text-[#1D4ED8] hover:underline"
          >
            View All Donations
          </button>
        </div>

        {recentDonations.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            No donation transactions recorded yet. Once donors initiate checkout, records will appear here.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                <tr>
                  <th className="px-4 py-3">Receipt No.</th>
                  <th className="px-4 py-3">Donor</th>
                  <th className="px-4 py-3">Purpose</th>
                  <th className="px-4 py-3">Method</th>
                  <th className="px-4 py-3 text-right">Amount</th>
                  <th className="px-4 py-3">Payment Status</th>
                  <th className="px-4 py-3">Email Status</th>
                  <th className="px-4 py-3">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {recentDonations.map((d) => (
                  <tr key={d.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-mono text-xs text-slate-800 whitespace-nowrap">
                      {d.receipt_number || '—'}
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-medium text-slate-900">{d.donor.full_name}</p>
                      <p className="text-xs text-slate-500">{d.donor.email}</p>
                    </td>
                    <td className="px-4 py-3 text-slate-600">{d.purpose}</td>
                    <td className="px-4 py-3 text-xs font-mono uppercase text-slate-600 whitespace-nowrap">
                      {d.payment_method || '—'}
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                      ₹{formatINR(d.amount)}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span
                        className={`text-xs font-semibold ${
                          d.payment_status === 'paid'
                            ? 'text-emerald-700'
                            : d.payment_status === 'failed'
                              ? 'text-red-700'
                              : 'text-amber-700'
                        }`}
                      >
                        {d.payment_status.toUpperCase()}
                      </span>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      {d.payment_status !== 'paid' ? (
                        <span className="text-xs text-slate-400">—</span>
                      ) : d.email_status === 'sent' ? (
                        <span className="text-xs font-semibold text-emerald-700">SENT</span>
                      ) : d.email_status === 'failed' ? (
                        <div className="max-w-[200px]">
                          <span className="text-xs font-semibold text-red-700">
                            NOT SENT · FAILED
                          </span>
                          {d.last_email_error && (
                            <p
                              className="text-[11px] text-red-600 truncate"
                              title={d.last_email_error}
                            >
                              {d.last_email_error}
                            </p>
                          )}
                        </div>
                      ) : (
                        <span className="text-xs font-semibold text-amber-800">NOT SENT</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600 tabular-nums whitespace-nowrap">
                      {new Date(d.paid_at ?? d.created_at).toLocaleDateString('en-IN')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Webhook Events */}
      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200">
          <h2 className="font-display font-semibold text-base text-[#0F2D5C]">
            Razorpay Webhook Audit Log
          </h2>
        </div>
        {webhookEvents.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            No Razorpay webhook events processed yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 font-semibold text-slate-600">
                <tr>
                  <th className="px-4 py-3">Event ID</th>
                  <th className="px-4 py-3">Event Type</th>
                  <th className="px-4 py-3">Order ID</th>
                  <th className="px-4 py-3">Processing Status</th>
                  <th className="px-4 py-3">Processed At</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-mono">
                {webhookEvents.map((ev) => (
                  <tr key={ev.id}>
                    <td className="px-4 py-2.5 text-slate-700 truncate max-w-[180px]">
                      {ev.event_id}
                    </td>
                    <td className="px-4 py-2.5 text-slate-900">{ev.event_type}</td>
                    <td className="px-4 py-2.5 text-slate-600">{ev.razorpay_order_id || '—'}</td>
                    <td className="px-4 py-2.5 font-sans font-semibold text-slate-800">
                      {ev.processing_status}
                    </td>
                    <td className="px-4 py-2.5 text-slate-600 tabular-nums">
                      {new Date(ev.processed_at).toLocaleString('en-IN')}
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
