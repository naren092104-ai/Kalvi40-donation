import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  CreditCard,
  Lock,
  Mail,
  MapPin,
  Phone,
  ShieldCheck,
  User,
} from 'lucide-react';
import {
  buildRazorpayCheckoutDisplayConfig,
  resolveRazorpayCheckoutMode,
} from '../lib/razorpayCheckoutConfig.ts';
import { useRouter } from '../lib/router.tsx';
import {
  DONATION_PURPOSES,
  SUGGESTED_AMOUNTS,
  formatINR,
  validateDonationInput,
} from '../server/validation.ts';
import type { DonationFormInput, PublicPlatformConfig } from '../types.ts';
import { useToast } from './ToastProvider.tsx';

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => {
      open: () => void;
      on: (event: string, cb: (res: Record<string, unknown>) => void) => void;
    };
  }
}

function loadRazorpayScript(): Promise<boolean> {
  return new Promise((resolve) => {
    if (window.Razorpay) {
      resolve(true);
      return;
    }
    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://checkout.razorpay.com/v1/checkout.js"]'
    );
    if (existing) {
      existing.addEventListener('load', () => resolve(true));
      existing.addEventListener('error', () => resolve(false));
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

export function DonationFormCard({
  config,
  initialDraft,
}: {
  config: PublicPlatformConfig;
  initialDraft?: Partial<DonationFormInput>;
}) {
  const { navigate } = useRouter();
  const { showToast } = useToast();
  const { settings, integrations } = config;

  const [fullName, setFullName] = useState(initialDraft?.fullName ?? '');
  const [mobile, setMobile] = useState(initialDraft?.mobile ?? '');
  const [email, setEmail] = useState(initialDraft?.email ?? '');
  const [panNumber, setPanNumber] = useState(initialDraft?.panNumber ?? '');
  const [amountInput, setAmountInput] = useState(
    initialDraft?.amount ? String(initialDraft.amount) : '1000'
  );
  const [purpose, setPurpose] = useState(initialDraft?.purpose ?? DONATION_PURPOSES[0]);
  const [address, setAddress] = useState(initialDraft?.address ?? '');
  const [consentAccepted, setConsentAccepted] = useState(
    initialDraft?.consentAccepted ?? false
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [gatewayError, setGatewayError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [testUpiId, setTestUpiId] = useState('');

  const isFormTestMode =
    integrations.razorpayConfigured &&
    resolveRazorpayCheckoutMode(integrations.razorpayMode, integrations.razorpayKeyId) === 'test';

  useEffect(() => {
    if (integrations.razorpayConfigured) {
      loadRazorpayScript().catch(() => {});
    }
  }, [integrations.razorpayConfigured]);

  const numericAmount = Number(amountInput);
  const displayAmount =
    Number.isFinite(numericAmount) && numericAmount > 0 ? formatINR(numericAmount) : null;

  const panThreshold =
    settings.pan_mandatory_above_amount !== null &&
    settings.pan_mandatory_above_amount !== undefined &&
    Number(settings.pan_mandatory_above_amount) > 0
      ? Number(settings.pan_mandatory_above_amount)
      : null;
  const isPanRequiredByAmount =
    panThreshold !== null && Number.isFinite(numericAmount) && numericAmount > panThreshold;
  const effectivePanRequired =
    panThreshold !== null ? isPanRequiredByAmount : settings.pan_field_mode === 'required';
  const showPanField = settings.pan_field_mode !== 'hidden' || isPanRequiredByAmount;

  const handleSelectSuggested = (amt: number) => {
    setAmountInput(String(amt));
    setErrors((prev) => {
      const next = { ...prev };
      delete next.amount;
      if (panThreshold !== null && amt <= panThreshold) {
        delete next.panNumber;
      }
      return next;
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setGatewayError('');

    const draft: DonationFormInput = {
      fullName,
      mobile,
      email,
      panNumber,
      amount: numericAmount,
      purpose,
      address,
      consentAccepted,
    };

    const clientErrors = validateDonationInput(draft, {
      minAmount: settings.min_donation_amount,
      maxAmount: settings.max_donation_amount,
      panMode: settings.pan_field_mode,
      panMandatoryAboveAmount: settings.pan_mandatory_above_amount,
    });

    if (Object.keys(clientErrors).length > 0) {
      setErrors(clientErrors);
      showToast('error', 'Please review the highlighted fields before continuing.');
      return;
    }

    setErrors({});
    setSubmitting(true);

    try {
      let orderRes: Response;
      try {
        orderRes = await fetch('/api/donations/create-order', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(draft),
        });
      } catch {
        // Retry once in case of transient keep-alive socket drop / server reload
        await new Promise((r) => setTimeout(r, 450));
        orderRes = await fetch('/api/donations/create-order', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(draft),
        });
      }

      const rawText = await orderRes.text();
      let orderData: Record<string, unknown> = {};
      if (rawText) {
        try {
          orderData = JSON.parse(rawText) as Record<string, unknown>;
        } catch {
          orderData = {};
        }
      }

      if (!orderRes.ok) {
        if (orderData.errors && typeof orderData.errors === 'object') {
          setErrors(orderData.errors as Record<string, string>);
        }
        const msg =
          (typeof orderData.error === 'string' && orderData.error) ||
          `Donation server returned HTTP ${orderRes.status}. Please refresh the page and try again.`;
        setGatewayError(msg);
        showToast('error', msg);
        setSubmitting(false);
        return;
      }

      if (!orderData.orderId || !orderData.keyId) {
        const msg = 'Incomplete payment order received from server. Please try again.';
        setGatewayError(msg);
        showToast('error', msg);
        setSubmitting(false);
        return;
      }

      const orderId = String(orderData.orderId);
      const keyId = String(orderData.keyId);
      const amountPaise = Number(orderData.amountPaise);
      const currency = String(orderData.currency || 'INR');
      const donorName = String(orderData.donorName || draft.fullName);
      const donorEmail = String(orderData.donorEmail || draft.email);
      const donorMobile = String(orderData.donorMobile || draft.mobile);
      const checkoutMode = resolveRazorpayCheckoutMode(
        typeof orderData.razorpayMode === 'string'
          ? orderData.razorpayMode
          : integrations.razorpayMode,
        keyId
      );
      const checkoutDisplayConfig = buildRazorpayCheckoutDisplayConfig(checkoutMode);

      const sdkLoaded = await loadRazorpayScript();
      if (!sdkLoaded || !window.Razorpay) {
        const msg =
          'Unable to load Razorpay Checkout SDK. Please check your internet connection and retry.';
        setGatewayError(msg);
        showToast('error', msg);
        setSubmitting(false);
        return;
      }

      let handledOutcome = false;

      try {
        const trimmedTestVpa = checkoutMode === 'test' ? testUpiId.trim() : '';
        const rzp = new window.Razorpay({
          key: keyId,
          amount: amountPaise,
          currency,
          name: settings.organization_name || 'KALVI 40',
          description: draft.purpose,
          order_id: orderId,
          prefill: {
            name: donorName,
            email: donorEmail,
            contact: donorMobile,
            ...(trimmedTestVpa ? { vpa: trimmedTestVpa } : {}),
          },
          config: checkoutDisplayConfig,
          notes: {
            purpose: draft.purpose,
          },
          theme: {
            color: '#0F2D5C',
          },
          handler: async (response: {
            razorpay_order_id: string;
            razorpay_payment_id: string;
            razorpay_signature: string;
          }) => {
            handledOutcome = true;
            navigate('/payment/processing', {
              orderId,
              amount: draft.amount,
              donorName: draft.fullName,
            });

            try {
              const verifyRes = await fetch('/api/donations/verify-payment', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(response),
              });
              const verifyText = await verifyRes.text();
              let verifyData: Record<string, unknown> = {};
              try {
                verifyData = verifyText ? (JSON.parse(verifyText) as Record<string, unknown>) : {};
              } catch {
                verifyData = {};
              }

              if (verifyRes.ok && verifyData.status === 'paid') {
                navigate(`/payment/success/${encodeURIComponent(orderId)}`, {
                  verification: verifyData,
                });
              } else if (verifyRes.status === 202) {
                navigate(`/payment/processing?orderId=${encodeURIComponent(orderId)}`, {
                  orderId,
                  pendingMessage:
                    typeof verifyData.message === 'string' ? verifyData.message : undefined,
                });
              } else {
                navigate(`/payment/failure?orderId=${encodeURIComponent(orderId)}`, {
                  reason:
                    (typeof verifyData.error === 'string' && verifyData.error) ||
                    'Payment verification failed.',
                  retryDraft: draft,
                });
              }
            } catch {
              navigate(`/payment/failure?orderId=${encodeURIComponent(orderId)}`, {
                reason:
                  'Network error while verifying payment. Please check status or contact support.',
                retryDraft: draft,
              });
            }
          },
          modal: {
            ondismiss: async () => {
              setSubmitting(false);
              if (handledOutcome) return;
              await fetch('/api/donations/payment-failed', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  razorpay_order_id: orderId,
                  reason: 'Payment checkout was closed before completion.',
                }),
              }).catch(() => {});
              navigate(`/payment/failure?orderId=${encodeURIComponent(orderId)}`, {
                reason: 'Payment checkout was cancelled before completion.',
                retryDraft: draft,
              });
            },
          },
        });

        rzp.on('payment.failed', async (failEvent: Record<string, unknown>) => {
          handledOutcome = true;
          setSubmitting(false);
          const errObj = (failEvent.error ?? {}) as Record<string, unknown>;
          const metaObj = (errObj.metadata ?? {}) as Record<string, unknown>;
          const reason =
            (errObj.description as string | undefined) ||
            (errObj.reason as string | undefined) ||
            'Payment failed at the payment gateway.';

          await fetch('/api/donations/payment-failed', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              razorpay_order_id: orderId,
              razorpay_payment_id: metaObj.payment_id ?? null,
              reason,
            }),
          }).catch(() => {});

          navigate(`/payment/failure?orderId=${encodeURIComponent(orderId)}`, {
            reason,
            retryDraft: draft,
          });
        });

        rzp.open();
      } catch (sdkErr) {
        const sdkMsg =
          sdkErr instanceof Error && sdkErr.message
            ? `Unable to open Razorpay Checkout: ${sdkErr.message}`
            : 'Unable to open Razorpay Checkout window. Please refresh and try again.';
        setGatewayError(sdkMsg);
        showToast('error', sdkMsg);
        setSubmitting(false);
      }
    } catch (networkErr) {
      const detail =
        networkErr instanceof Error && networkErr.message ? ` (${networkErr.message})` : '';
      const msg = `Unable to connect to the donation server${detail}. Please refresh the page and try again.`;
      setGatewayError(msg);
      showToast('error', msg);
      setSubmitting(false);
    }
  };

  return (
    <div className="flex-1 bg-white rounded-2xl border border-slate-200/80 shadow-[0_14px_38px_-14px_rgba(11,59,140,0.16)] overflow-hidden flex flex-col justify-between">
      {/* Razorpay-style Card Top Header */}
      <div className="px-6 sm:px-7 pt-6 pb-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display font-bold text-xl text-[#0F2D5C]">
            Payment Details
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Min ₹{formatINR(settings.min_donation_amount)} – Max ₹
            {formatINR(settings.max_donation_amount)} · Instant official receipt
          </p>
        </div>
        <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
          <ShieldCheck className="w-4 h-4" />
          <span>
            {integrations.razorpayConfigured
              ? integrations.razorpayMode === 'test'
                ? 'Razorpay Test Mode'
                : '256-bit Secured'
              : 'Razorpay Setup Required'}
          </span>
        </div>
      </div>

      <form onSubmit={handleSubmit} noValidate className="p-6 sm:p-7 space-y-5 flex-1 flex flex-col justify-between">
        <div className="space-y-5">
          {/* 1. Amount Selector */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-slate-800">
                Donation Amount <span className="text-red-600">*</span>
              </label>
              <span className="text-[11px] text-slate-400">Choose preset or enter custom</span>
            </div>

            <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
              {SUGGESTED_AMOUNTS.filter(
                (amt) =>
                  amt >= settings.min_donation_amount && amt <= settings.max_donation_amount
              ).map((amt) => {
                const active = numericAmount === amt;
                return (
                  <button
                    key={amt}
                    type="button"
                    onClick={() => handleSelectSuggested(amt)}
                    className={`h-10 px-2.5 rounded-lg border text-xs sm:text-sm font-semibold tabular-nums transition-all whitespace-nowrap inline-flex items-center justify-center gap-1.5 ${
                      active
                        ? 'bg-[#0B3B8C] text-white border-[#0B3B8C] shadow-xs'
                        : 'bg-white text-slate-800 border-slate-200 hover:border-[#1D4ED8] hover:bg-[#EFF6FF]/60'
                    }`}
                  >
                    {active && <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />}
                    <span>₹{formatINR(amt)}</span>
                  </button>
                );
              })}
            </div>

            <div className="relative">
              <span className="absolute left-3.5 top-1/2 -translate-y-1/2 font-display font-bold text-base text-[#0F2D5C]">
                ₹
              </span>
              <input
                type="number"
                inputMode="decimal"
                min={settings.min_donation_amount}
                max={settings.max_donation_amount}
                step="1"
                value={amountInput}
                onChange={(e) => {
                  const val = e.target.value;
                  setAmountInput(val);
                  const num = Number(val);
                  if (panThreshold !== null && Number.isFinite(num) && num <= panThreshold) {
                    setErrors((prev) => {
                      if (!prev.panNumber) return prev;
                      const next = { ...prev };
                      delete next.panNumber;
                      return next;
                    });
                  }
                }}
                placeholder="Enter amount"
                aria-label="Custom donation amount in INR"
                className={`w-full h-11 pl-8 pr-14 rounded-lg border text-base font-bold tabular-nums text-[#0F2D5C] bg-[#F8FAFC] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1D4ED8] transition-colors ${
                  errors.amount ? 'border-red-400 bg-red-50/40' : 'border-slate-200'
                }`}
              />
              <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-400">
                INR
              </span>
            </div>
            {errors.amount && <p className="text-xs text-red-600">{errors.amount}</p>}
          </div>

          {/* 2. Purpose & Donor Details */}
          <div className="space-y-3.5">
            <div>
              <label htmlFor="donor-purpose" className="block text-xs font-semibold text-slate-800 mb-1.5">
                Donation Purpose <span className="text-red-600">*</span>
              </label>
              <select
                id="donor-purpose"
                value={purpose}
                onChange={(e) => setPurpose(e.target.value)}
                className="w-full h-10 px-3.5 rounded-lg border border-slate-200 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
              >
                {DONATION_PURPOSES.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
              {errors.purpose && <p className="mt-1 text-xs text-red-600">{errors.purpose}</p>}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label htmlFor="donor-name" className="block text-xs font-semibold text-slate-800 mb-1.5">
                  Full Name <span className="text-red-600">*</span>
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-[#1D4ED8]/70 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="donor-name"
                    type="text"
                    required
                    autoComplete="name"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Enter full name"
                    className={`w-full h-10 pl-9 pr-3.5 rounded-lg border text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#1D4ED8] ${
                      errors.fullName ? 'border-red-400 bg-red-50/30' : 'border-slate-200'
                    }`}
                  />
                </div>
                {errors.fullName && <p className="mt-1 text-xs text-red-600">{errors.fullName}</p>}
              </div>

              <div>
                <label htmlFor="donor-mobile" className="block text-xs font-semibold text-slate-800 mb-1.5">
                  Mobile Number <span className="text-red-600">*</span>
                </label>
                <div className="relative">
                  <Phone className="w-4 h-4 text-[#1D4ED8]/70 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="donor-mobile"
                    type="tel"
                    required
                    autoComplete="tel"
                    value={mobile}
                    onChange={(e) => setMobile(e.target.value)}
                    placeholder="10-digit mobile number"
                    className={`w-full h-10 pl-9 pr-3.5 rounded-lg border text-sm text-slate-900 tabular-nums focus:outline-none focus:ring-2 focus:ring-[#1D4ED8] ${
                      errors.mobile ? 'border-red-400 bg-red-50/30' : 'border-slate-200'
                    }`}
                  />
                </div>
                {errors.mobile && <p className="mt-1 text-xs text-red-600">{errors.mobile}</p>}
              </div>
            </div>

            <div
              className={`grid grid-cols-1 ${
                showPanField ? 'sm:grid-cols-2' : ''
              } gap-3.5`}
            >
              <div>
                <label htmlFor="donor-email" className="block text-xs font-semibold text-slate-800 mb-1.5">
                  Email Address <span className="text-red-600">*</span>
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-[#1D4ED8]/70 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="donor-email"
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@example.com"
                    className={`w-full h-10 pl-9 pr-3.5 rounded-lg border text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#1D4ED8] ${
                      errors.email ? 'border-red-400 bg-red-50/30' : 'border-slate-200'
                    }`}
                  />
                </div>
                {errors.email && <p className="mt-1 text-xs text-red-600">{errors.email}</p>}
              </div>

              {showPanField && (
                <div>
                  <label htmlFor="donor-pan" className="block text-xs font-semibold text-slate-800 mb-1.5">
                    PAN Number{' '}
                    {effectivePanRequired ? (
                      <span className="text-red-600">*</span>
                    ) : (
                      <span className="text-slate-400 font-normal">(Optional)</span>
                    )}
                  </label>
                  <div className="relative">
                    <CreditCard className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="donor-pan"
                      type="text"
                      required={effectivePanRequired}
                      maxLength={10}
                      value={panNumber}
                      onChange={(e) => setPanNumber(e.target.value.toUpperCase())}
                      placeholder="ABCDE1234F"
                      className={`w-full h-10 pl-9 pr-3.5 rounded-lg border text-sm font-mono uppercase text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#1D4ED8] ${
                        errors.panNumber ? 'border-red-400 bg-red-50/30' : 'border-slate-200'
                      }`}
                    />
                  </div>
                  {isPanRequiredByAmount && !errors.panNumber && panThreshold !== null && (
                    <p className="mt-1 text-[11px] font-medium text-[#0F2D5C]">
                      Mandatory for donations above ₹{formatINR(panThreshold)}.
                    </p>
                  )}
                  {!isPanRequiredByAmount && !errors.panNumber && panThreshold !== null && (
                    <p className="mt-1 text-[11px] text-slate-500">
                      Optional up to ₹{formatINR(panThreshold)} · Mandatory above ₹
                      {formatINR(panThreshold)}.
                    </p>
                  )}
                  {errors.panNumber && (
                    <p className="mt-1 text-xs text-red-600">{errors.panNumber}</p>
                  )}
                </div>
              )}
            </div>

            <div>
              <label htmlFor="donor-address" className="block text-xs font-semibold text-slate-800 mb-1.5">
                Address <span className="text-red-600">*</span>
              </label>
              <div className="relative">
                <MapPin className="w-4 h-4 text-[#1D4ED8]/70 absolute left-3 top-3 pointer-events-none" />
                <textarea
                  id="donor-address"
                  rows={2}
                  required
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="Door No., Street, City, State, PIN Code"
                  className={`w-full pl-9 pr-3.5 py-2 rounded-lg border text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#1D4ED8] ${
                    errors.address ? 'border-red-400 bg-red-50/30' : 'border-slate-200'
                  }`}
                />
              </div>
              {errors.address && <p className="mt-1 text-xs text-red-600">{errors.address}</p>}
            </div>
          </div>

          {/* Consent */}
          <div>
            <label className="flex items-start gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={consentAccepted}
                onChange={(e) => setConsentAccepted(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-[#0B3B8C] focus:ring-[#1D4ED8]"
              />
              <span className="text-xs text-slate-600 leading-relaxed">
                I confirm this is a voluntary contribution and agree to the{' '}
                <button
                  type="button"
                  onClick={() => navigate('/terms')}
                  className="text-[#1D4ED8] underline hover:text-[#0F2D5C]"
                >
                  Terms &amp; Conditions
                </button>{' '}
                and{' '}
                <button
                  type="button"
                  onClick={() => navigate('/privacy')}
                  className="text-[#1D4ED8] underline hover:text-[#0F2D5C]"
                >
                  Privacy Policy
                </button>
                .
              </span>
            </label>
            {errors.consentAccepted && (
              <p className="mt-1.5 text-xs text-red-600">{errors.consentAccepted}</p>
            )}
          </div>

          {isFormTestMode && (
            <div className="rounded-xl border border-blue-200 bg-[#EFF6FF]/70 px-4 py-3 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-semibold text-[#0F2D5C]">
                  Test Mode UPI Collect (QR Disabled)
                </p>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      setTestUpiId((prev) =>
                        prev === 'success@razorpay' ? '' : 'success@razorpay'
                      )
                    }
                    className={`px-2.5 py-1 rounded-md border text-[11px] font-mono font-medium transition-colors ${
                      testUpiId === 'success@razorpay'
                        ? 'bg-emerald-700 text-white border-emerald-700'
                        : 'bg-white text-emerald-800 border-emerald-300 hover:bg-emerald-50'
                    }`}
                  >
                    success@razorpay
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setTestUpiId((prev) =>
                        prev === 'failure@razorpay' ? '' : 'failure@razorpay'
                      )
                    }
                    className={`px-2.5 py-1 rounded-md border text-[11px] font-mono font-medium transition-colors ${
                      testUpiId === 'failure@razorpay'
                        ? 'bg-red-700 text-white border-red-700'
                        : 'bg-white text-red-800 border-red-300 hover:bg-red-50'
                    }`}
                  >
                    failure@razorpay
                  </button>
                </div>
              </div>
              <input
                type="text"
                value={testUpiId}
                onChange={(e) => setTestUpiId(e.target.value)}
                placeholder="Optional: prefill test UPI ID (e.g. success@razorpay or failure@razorpay)"
                aria-label="Optional test mode UPI ID"
                className="w-full h-9 px-3 rounded-lg border border-blue-200 bg-white text-xs font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
              />
              <p className="text-[11px] text-slate-600 leading-relaxed">
                Test UPI QR scanning is disabled to prevent &quot;QR Not Valid&quot;. Select a test VPA above or enter <span className="font-mono font-semibold">success@razorpay</span> / <span className="font-mono font-semibold">failure@razorpay</span> inside Razorpay Checkout → UPI.
              </p>
            </div>
          )}

          {gatewayError && (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs sm:text-sm text-red-900 flex items-start gap-2.5"
            >
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
              <p className="leading-relaxed">{gatewayError}</p>
            </div>
          )}
        </div>

        {/* Razorpay-style Pay Action Button + Payment Rail Strip */}
        <div className="space-y-4 pt-5">
          <button
            type="submit"
            disabled={submitting}
            className="w-full h-12 px-5 rounded-xl bg-[#F97316] hover:bg-[#EA580C] disabled:opacity-60 text-white font-semibold text-base transition-colors flex items-center justify-center gap-2 shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[#F97316]"
          >
            <Lock className="w-4 h-4" />
            <span>
              {submitting
                ? 'Opening Razorpay Checkout...'
                : `Proceed to Pay ${displayAmount ? `₹${displayAmount}` : 'Now'}`}
            </span>
            <ArrowRight className="w-4 h-4" />
          </button>

          {/* Powered by Razorpay + UPI App Strip */}
          <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500">
            <div className="inline-flex items-center gap-1.5">
              <span className="text-[11px] text-slate-400">Powered by</span>
              <span className="font-display font-bold text-[#0F2D5C] tracking-tight">
                Razorpay
              </span>
            </div>

            {isFormTestMode ? (
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] font-medium text-slate-600">
                <span>UPI Collect:</span>
                <span className="font-mono text-emerald-700">success@razorpay</span>
                <span className="text-slate-300" aria-hidden="true">/</span>
                <span className="font-mono text-red-700">failure@razorpay</span>
                <span className="text-slate-300" aria-hidden="true">|</span>
                <span className="inline-flex items-center gap-1">
                  <CreditCard className="w-3.5 h-3.5 text-[#0F2D5C]" />
                  <span>Cards &amp; NetBanking</span>
                </span>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-semibold">
                <span className="text-slate-700">UPI</span>
                <span className="text-slate-300" aria-hidden="true">|</span>
                <span className="text-[#1A73E8]">G Pay</span>
                <span className="text-[#5F259F]">PhonePe</span>
                <span className="text-[#00BAF2]">Paytm</span>
                <span className="text-[#E67E22]">BHIM</span>
                <span className="text-slate-300" aria-hidden="true">|</span>
                <span className="text-slate-600 font-medium inline-flex items-center gap-1">
                  <CreditCard className="w-3.5 h-3.5 text-[#0F2D5C]" />
                  <span>Cards &amp; NetBanking</span>
                </span>
              </div>
            )}
          </div>
        </div>
      </form>
    </div>
  );
}
