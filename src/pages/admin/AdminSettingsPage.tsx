import React, { useEffect, useState } from 'react';
import { Loader2, Save, Trash2, Upload } from 'lucide-react';
import { KalviLogo } from '../../components/KalviLogo.tsx';
import { useToast } from '../../components/ToastProvider.tsx';
import type { PlatformSettings, RazorpayStatusSummary } from '../../types.ts';

export function AdminSettingsPage({
  token,
  onSettingsUpdated,
}: {
  token: string;
  onSettingsUpdated: (settings: PlatformSettings) => void;
}) {
  const { showToast } = useToast();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState<PlatformSettings | null>(null);
  const [razorpayStatus, setRazorpayStatus] = useState<RazorpayStatusSummary | null>(null);
  const [integrations, setIntegrations] = useState<{
    razorpayConfigured: boolean;
    razorpayMode?: 'test' | 'live' | 'sandbox';
    emailConfigured: boolean;
    databaseMode: string;
  } | null>(null);

  useEffect(() => {
    setLoading(true);
    fetch('/api/admin/settings', {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((res) => res.json())
      .then((data) => {
        setForm(data.settings);
        setIntegrations(data.integrations);
        setRazorpayStatus(data.razorpayStatus ?? null);
      })
      .catch(() => {
        showToast('error', 'Failed to load settings.');
      })
      .finally(() => setLoading(false));
  }, [token]);

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !form) return;
    if (file.size > 900_000) {
      showToast('error', 'Logo image must be smaller than 900 KB.');
      return;
    }
    if (!['image/png', 'image/jpeg', 'image/svg+xml'].includes(file.type)) {
      showToast('error', 'Please upload a PNG, JPEG, or SVG logo file.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setForm({ ...form, custom_logo_data_url: reader.result });
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form) return;
    if (
      panUiMode === 'above_amount' &&
      (!form.pan_mandatory_above_amount || Number(form.pan_mandatory_above_amount) < 1)
    ) {
      showToast('error', 'Please enter the donation amount above which PAN is required.');
      return;
    }
    setSaving(true);
    try {
      const payload: PlatformSettings = {
        ...form,
        pan_field_mode:
          panUiMode === 'above_amount'
            ? 'optional'
            : panUiMode === 'required'
              ? 'required'
              : panUiMode === 'hidden'
                ? 'hidden'
                : 'optional',
        pan_mandatory_above_amount:
          panUiMode === 'optional' || panUiMode === 'required'
            ? null
            : form.pan_mandatory_above_amount,
      };
      const res = await fetch('/api/admin/settings', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast('error', data.error || 'Failed to save settings.');
        return;
      }
      setForm(data.settings);
      onSettingsUpdated(data.settings);
      showToast('success', 'Settings saved and applied across website and receipts.');
    } catch {
      showToast('error', 'Failed to save settings.');
    } finally {
      setSaving(false);
    }
  };

  const panUiMode: 'above_amount' | 'optional' | 'required' | 'hidden' = !form
    ? 'optional'
    : form.pan_field_mode === 'hidden'
      ? 'hidden'
      : form.pan_mandatory_above_amount !== null &&
          form.pan_mandatory_above_amount !== undefined &&
          Number(form.pan_mandatory_above_amount) > 0
        ? 'above_amount'
        : form.pan_field_mode === 'required'
          ? 'required'
          : 'optional';

  if (loading || !form) {
    return (
      <div className="py-20 flex items-center justify-center">
        <Loader2 className="w-7 h-7 text-[#0F2D5C] animate-spin" />
      </div>
    );
  }

  return (
    <form onSubmit={handleSave} className="space-y-8 max-w-4xl">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display font-bold text-2xl text-[#0F2D5C]">
            Platform &amp; Receipt Settings
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Configure legal receipt issuer details, branding logo, donation limits, PAN requirement, and impact figures.
          </p>
        </div>

        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#EA580C] hover:bg-[#C2410C] disabled:opacity-60 text-white text-sm font-semibold"
        >
          <Save className="w-4 h-4" />
          <span>{saving ? 'Saving...' : 'Save Settings'}</span>
        </button>
      </div>

      {/* Branding & Logo */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-5">
        <h2 className="font-display font-semibold text-base text-[#0F2D5C] pb-3 border-b border-slate-100">
          Branding &amp; Logo
        </h2>
        <div className="flex flex-wrap items-center gap-5">
          <div className="p-2 rounded-lg border border-slate-200 bg-slate-50">
            <KalviLogo customLogoUrl={form.custom_logo_data_url} size={56} />
          </div>
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 cursor-pointer">
                <Upload className="w-3.5 h-3.5" />
                <span>Upload Official Logo (PNG/JPG/SVG)</span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/svg+xml"
                  onChange={handleLogoUpload}
                  className="hidden"
                />
              </label>
              {form.custom_logo_data_url && (
                <button
                  type="button"
                  onClick={() => setForm({ ...form, custom_logo_data_url: '' })}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-red-200 text-xs font-medium text-red-700 hover:bg-red-50"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Reset to Default</span>
                </button>
              )}
            </div>
            <p className="text-xs text-slate-500">
              Uploaded logo appears in the website header, footer, receipt preview, and generated PDF receipts (PNG/JPG recommended for PDF embedding).
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Display Brand Name
            </label>
            <input
              type="text"
              value={form.organization_name}
              onChange={(e) => setForm({ ...form, organization_name: e.target.value })}
              className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Legal Issuer Name (on Receipts)
            </label>
            <input
              type="text"
              value={form.legal_issuer_name}
              onChange={(e) => setForm({ ...form, legal_issuer_name: e.target.value })}
              className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm"
            />
          </div>
        </div>
      </section>

      {/* Legal Receipt & Tax Exemption Details */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
        <h2 className="font-display font-semibold text-base text-[#0F2D5C] pb-3 border-b border-slate-100">
          Legal Receipt &amp; Signatory Details
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Trust / Society / NGO Registration Number
            </label>
            <input
              type="text"
              value={form.registration_number}
              onChange={(e) => setForm({ ...form, registration_number: e.target.value })}
              placeholder="Enter official registration number"
              className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Authorized Signatory Name
            </label>
            <input
              type="text"
              value={form.authorized_signatory_name}
              onChange={(e) => setForm({ ...form, authorized_signatory_name: e.target.value })}
              placeholder="e.g. Managing Trustee Name"
              className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Signatory Title
            </label>
            <input
              type="text"
              value={form.authorized_signatory_title}
              onChange={(e) => setForm({ ...form, authorized_signatory_title: e.target.value })}
              className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Registered Address
            </label>
            <input
              type="text"
              value={form.registered_address}
              onChange={(e) => setForm({ ...form, registered_address: e.target.value })}
              placeholder="Official registered office address"
              className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm"
            />
          </div>
        </div>

        <div className="pt-2 space-y-3">
          <label className="flex items-start gap-3 cursor-pointer">
            <input
              type="checkbox"
              checked={form.tax_exemption_verified}
              onChange={(e) =>
                setForm({ ...form, tax_exemption_verified: e.target.checked })
              }
              className="mt-1 h-4 w-4 rounded border-slate-300 text-[#0F2D5C]"
            />
            <span className="text-xs text-slate-700 leading-relaxed">
              <strong>Tax exemption details are legally verified</strong> — Only enable this if KALVI 40 holds valid active tax exemption approval (e.g. 80G / 12A) and enter the exact verified statutory statement below.
            </span>
          </label>

          {form.tax_exemption_verified && (
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Verified Tax Exemption Notice (Printed on Receipts)
              </label>
              <textarea
                rows={2}
                value={form.tax_exemption_text}
                onChange={(e) => setForm({ ...form, tax_exemption_text: e.target.value })}
                placeholder="Enter exact verified 80G / tax exemption approval reference and wording"
                className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm"
              />
            </div>
          )}
        </div>
      </section>

      {/* Donation Limits & Form Configuration */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
        <h2 className="font-display font-semibold text-base text-[#0F2D5C] pb-3 border-b border-slate-100">
          Donation Form &amp; Support Settings
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Minimum Donation (₹)
            </label>
            <input
              type="number"
              min={1}
              value={form.min_donation_amount}
              onChange={(e) =>
                setForm({ ...form, min_donation_amount: Number(e.target.value) })
              }
              className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm tabular-nums"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Maximum Donation (₹)
            </label>
            <input
              type="number"
              min={10}
              value={form.max_donation_amount}
              onChange={(e) =>
                setForm({ ...form, max_donation_amount: Number(e.target.value) })
              }
              className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm tabular-nums"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              PAN Number Requirement
            </label>
            <select
              value={panUiMode}
              onChange={(e) => {
                const next = e.target.value as 'above_amount' | 'optional' | 'required' | 'hidden';
                if (next === 'above_amount') {
                  setForm({
                    ...form,
                    pan_field_mode: 'optional',
                    pan_mandatory_above_amount:
                      form.pan_mandatory_above_amount && form.pan_mandatory_above_amount > 0
                        ? form.pan_mandatory_above_amount
                        : 2000,
                  });
                } else if (next === 'optional') {
                  setForm({
                    ...form,
                    pan_field_mode: 'optional',
                    pan_mandatory_above_amount: null,
                  });
                } else if (next === 'required') {
                  setForm({
                    ...form,
                    pan_field_mode: 'required',
                    pan_mandatory_above_amount: null,
                  });
                } else {
                  setForm({
                    ...form,
                    pan_field_mode: 'hidden',
                  });
                }
              }}
              className="w-full px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-sm"
            >
              <option value="above_amount">Optional · Mandatory above set amount</option>
              <option value="optional">Optional for all donations</option>
              <option value="required">Always required for all donations</option>
              <option value="hidden">Hidden (unless above set amount)</option>
            </select>
          </div>
          {(panUiMode === 'above_amount' || panUiMode === 'hidden') && (
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Require PAN Above Amount (₹)
              </label>
              <input
                type="number"
                min={1}
                required={panUiMode === 'above_amount'}
                value={form.pan_mandatory_above_amount ?? ''}
                onChange={(e) => {
                  const raw = e.target.value.trim();
                  setForm({
                    ...form,
                    pan_field_mode: panUiMode === 'hidden' ? 'hidden' : 'optional',
                    pan_mandatory_above_amount: raw === '' ? null : Number(raw),
                  });
                }}
                placeholder="e.g. 2000"
                className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm tabular-nums"
              />
              <p className="mt-1 text-[11px] text-slate-500">
                {panUiMode === 'hidden'
                  ? 'PAN field appears and becomes mandatory only when donation exceeds this amount.'
                  : 'PAN stays optional up to this amount and becomes mandatory above it.'}
              </p>
            </div>
          )}
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Support Email
            </label>
            <input
              type="email"
              value={form.support_email}
              onChange={(e) => setForm({ ...form, support_email: e.target.value })}
              placeholder="donations@kalvi40.org"
              className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Support Phone
            </label>
            <input
              type="text"
              value={form.support_phone}
              onChange={(e) => setForm({ ...form, support_phone: e.target.value })}
              placeholder="+91 ..."
              className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm"
            />
          </div>
        </div>
      </section>

      {/* Impact Statistics (Editable from Admin) */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
        <h2 className="font-display font-semibold text-base text-[#0F2D5C] pb-3 border-b border-slate-100">
          Public Impact Statistics
        </h2>
        <p className="text-xs text-slate-500">
          Only verified figures entered here are displayed on the public homepage. Leave blank if you prefer not to publish a number yet.
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Students Supported
            </label>
            <input
              type="text"
              value={form.impact_students_supported}
              onChange={(e) =>
                setForm({ ...form, impact_students_supported: e.target.value })
              }
              placeholder="e.g. 450+"
              className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm tabular-nums"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Schools Reached
            </label>
            <input
              type="text"
              value={form.impact_schools_reached}
              onChange={(e) =>
                setForm({ ...form, impact_schools_reached: e.target.value })
              }
              placeholder="e.g. 18"
              className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm tabular-nums"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Volunteers Engaged
            </label>
            <input
              type="text"
              value={form.impact_volunteers_engaged}
              onChange={(e) =>
                setForm({ ...form, impact_volunteers_engaged: e.target.value })
              }
              placeholder="e.g. 65"
              className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm tabular-nums"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Educational Initiatives
            </label>
            <input
              type="text"
              value={form.impact_educational_initiatives}
              onChange={(e) =>
                setForm({ ...form, impact_educational_initiatives: e.target.value })
              }
              placeholder="e.g. 12"
              className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm tabular-nums"
            />
          </div>
        </div>
      </section>

      {/* Server Environment Configuration Overview */}
      {integrations && (
        <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-3">
          <h2 className="font-display font-semibold text-base text-[#0F2D5C] pb-3 border-b border-slate-100">
            Backend Integrations (Configured via Server Environment Secrets)
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
            <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200">
              <p className="text-slate-500">Database Storage</p>
              <p className="mt-1 font-semibold text-slate-900">
                {integrations.databaseMode === 'supabase'
                  ? 'Supabase PostgreSQL (Connected)'
                  : 'Local Preview Store (Set SUPABASE_URL & SUPABASE_SERVICE_ROLE_KEY for Supabase)'}
              </p>
            </div>
            <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200">
              <p className="text-slate-500">Razorpay Gateway</p>
              <p
                className={`mt-1 font-semibold ${
                  razorpayStatus?.connectionStatus === 'connected'
                    ? 'text-emerald-700'
                    : razorpayStatus?.connectionStatus === 'auth_failed'
                      ? 'text-red-700'
                      : 'text-slate-900'
                }`}
              >
                {razorpayStatus
                  ? razorpayStatus.connectionStatus === 'connected'
                    ? razorpayStatus.mode === 'test'
                      ? `Connected · Test Mode (${razorpayStatus.keyIdMasked})`
                      : `Connected · Live Mode (${razorpayStatus.keyIdMasked})`
                    : razorpayStatus.statusMessage
                  : integrations.razorpayConfigured
                    ? 'Configured (Server Keys Present)'
                    : 'Pending (Set RAZORPAY_KEY_ID & RAZORPAY_KEY_SECRET)'}
              </p>
            </div>
            <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200">
              <p className="text-slate-500">SMTP Receipt Email</p>
              <p className="mt-1 font-semibold text-slate-900">
                {integrations.emailConfigured
                  ? 'Configured (SMTP Ready)'
                  : 'Pending (Set SMTP_HOST, SMTP_USER, SMTP_PASS)'}
              </p>
            </div>
          </div>
        </section>
      )}
    </form>
  );
}
