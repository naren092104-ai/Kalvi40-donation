import crypto from 'node:crypto';
import Razorpay from 'razorpay';
import type { RazorpayCapturedPayment, RazorpayStatusSummary } from '../types.ts';

function cleanEnvValue(raw: string | undefined): string {
  if (!raw) return '';
  let val = raw.replace(/[\u200B-\u200D\uFEFF]/g, '').trim();
  if (
    (val.startsWith('"') && val.endsWith('"')) ||
    (val.startsWith("'") && val.endsWith("'"))
  ) {
    val = val.slice(1, -1).trim();
  }
  return val.replace(/\s+/g, '');
}

function maskKeyId(keyId: string): string {
  if (!keyId) return '';
  if (keyId.length <= 12) return `${keyId.slice(0, 4)}••••`;
  return `${keyId.slice(0, 9)}••••${keyId.slice(-4)}`;
}

export function isRazorpayConfigured(): boolean {
  return Boolean(
    cleanEnvValue(process.env.RAZORPAY_KEY_ID) &&
      cleanEnvValue(process.env.RAZORPAY_KEY_SECRET)
  );
}

export function getRazorpayPublicKeyId(): string | null {
  return cleanEnvValue(process.env.RAZORPAY_KEY_ID) || null;
}

export function getRazorpayMode(): 'test' | 'live' | 'sandbox' {
  if (!isRazorpayConfigured()) return 'sandbox';
  const keyId = cleanEnvValue(process.env.RAZORPAY_KEY_ID);
  if (keyId.startsWith('rzp_test_')) return 'test';
  if (keyId.startsWith('rzp_live_')) return 'live';
  return 'test';
}

export function validateRazorpayCredentialPair(): {
  valid: boolean;
  mode: 'test' | 'live' | 'unconfigured';
  keyId: string;
  keySecret: string;
  error?: string;
} {
  const keyId = cleanEnvValue(process.env.RAZORPAY_KEY_ID);
  const keySecret = cleanEnvValue(process.env.RAZORPAY_KEY_SECRET);

  if (!keyId && !keySecret) {
    return {
      valid: false,
      mode: 'unconfigured',
      keyId: '',
      keySecret: '',
      error:
        'Razorpay API credentials (RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET) are not configured in Settings → Secrets.',
    };
  }

  if (!keyId) {
    return {
      valid: false,
      mode: 'unconfigured',
      keyId: '',
      keySecret,
      error: 'RAZORPAY_KEY_ID is missing in Settings → Secrets.',
    };
  }

  if (!keySecret) {
    const mode = keyId.startsWith('rzp_live_') ? 'live' : keyId.startsWith('rzp_test_') ? 'test' : 'unconfigured';
    return {
      valid: false,
      mode,
      keyId,
      keySecret: '',
      error: 'RAZORPAY_KEY_SECRET is missing in Settings → Secrets.',
    };
  }

  if (!keyId.startsWith('rzp_test_') && !keyId.startsWith('rzp_live_')) {
    return {
      valid: false,
      mode: 'unconfigured',
      keyId,
      keySecret,
      error:
        'RAZORPAY_KEY_ID has an invalid format. It must start with rzp_test_ (Test Mode) or rzp_live_ (Live Mode).',
    };
  }

  const mode: 'test' | 'live' = keyId.startsWith('rzp_live_') ? 'live' : 'test';

  if (keySecret.startsWith('rzp_test_') || keySecret.startsWith('rzp_live_')) {
    return {
      valid: false,
      mode,
      keyId,
      keySecret,
      error:
        'RAZORPAY_KEY_SECRET contains a Key ID (starts with rzp_). Replace it with your matching Razorpay Key Secret in Settings → Secrets.',
    };
  }

  if (keySecret.length < 12) {
    return {
      valid: false,
      mode,
      keyId,
      keySecret,
      error:
        'RAZORPAY_KEY_SECRET appears incomplete or invalid. Copy the full Key Secret from Razorpay Dashboard.',
    };
  }

  return {
    valid: true,
    mode,
    keyId,
    keySecret,
  };
}

export function extractRazorpayErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof Error && err.message) {
    return err.message;
  }
  if (err && typeof err === 'object') {
    const obj = err as { error?: { description?: unknown; reason?: unknown }; description?: unknown };
    if (typeof obj.error?.description === 'string' && obj.error.description.trim()) {
      return obj.error.description.trim();
    }
    if (typeof obj.error?.reason === 'string' && obj.error.reason.trim()) {
      return obj.error.reason.trim();
    }
    if (typeof obj.description === 'string' && obj.description.trim()) {
      return obj.description.trim();
    }
  }
  return fallback;
}

function formatAuthError(mode: 'test' | 'live' | 'unconfigured', keyId: string): string {
  const prefix = keyId.startsWith('rzp_live_')
    ? 'rzp_live_...'
    : keyId.startsWith('rzp_test_')
      ? 'rzp_test_...'
      : 'configured key';
  const expectedSecretHint =
    mode === 'live'
      ? 'Ensure RAZORPAY_KEY_ID (rzp_live_...) is paired with its matching Live Key Secret'
      : 'Ensure RAZORPAY_KEY_ID (rzp_test_...) is paired with its matching Test Key Secret';
  return `Razorpay rejected the Key ID (${prefix}) and Key Secret pair. ${expectedSecretHint} from Razorpay Dashboard → Account & Settings → API Keys in Settings → Secrets.`;
}

function getRazorpayClient(): { client: Razorpay; mode: 'test' | 'live'; keyId: string } {
  const check = validateRazorpayCredentialPair();
  if (!check.valid || check.mode === 'unconfigured') {
    throw new Error(check.error || 'Razorpay API credentials are not configured on the server.');
  }
  return {
    client: new Razorpay({
      key_id: check.keyId,
      key_secret: check.keySecret,
    }),
    mode: check.mode,
    keyId: check.keyId,
  };
}

export async function verifyRazorpayConnection(): Promise<RazorpayStatusSummary> {
  const check = validateRazorpayCredentialPair();
  const webhookSecretConfigured = Boolean(cleanEnvValue(process.env.RAZORPAY_WEBHOOK_SECRET));
  const checkedAt = new Date().toISOString();

  if (!check.keyId && !check.keySecret) {
    return {
      gatewayStatus: 'not_configured',
      mode: 'unconfigured',
      keyIdConfigured: false,
      keySecretConfigured: false,
      webhookSecretConfigured,
      keyIdMasked: null,
      secretMask: 'Not Set',
      connectionStatus: 'not_configured',
      statusMessage:
        'RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET are not set in Settings → Secrets.',
      checkedAt,
    };
  }

  if (!check.valid || check.mode === 'unconfigured') {
    return {
      gatewayStatus: 'auth_failed',
      mode: check.mode,
      keyIdConfigured: Boolean(check.keyId),
      keySecretConfigured: Boolean(check.keySecret),
      webhookSecretConfigured,
      keyIdMasked: check.keyId ? maskKeyId(check.keyId) : null,
      secretMask: check.keySecret ? 'Configured (Hidden)' : 'Not Set',
      connectionStatus: 'auth_failed',
      statusMessage: check.error || 'Invalid Razorpay credential configuration.',
      checkedAt,
    };
  }

  try {
    const client = new Razorpay({
      key_id: check.keyId,
      key_secret: check.keySecret,
    });
    await client.orders.all({ count: 1 });
    return {
      gatewayStatus: 'ready',
      mode: check.mode,
      keyIdConfigured: true,
      keySecretConfigured: true,
      webhookSecretConfigured,
      keyIdMasked: maskKeyId(check.keyId),
      secretMask: 'Configured (Hidden)',
      connectionStatus: 'connected',
      statusMessage:
        check.mode === 'test'
          ? 'Connected to Razorpay Test Mode API. Ready for test orders and checkout.'
          : 'Connected to Razorpay Live Mode API. Ready for live donations.',
      checkedAt,
    };
  } catch (err) {
    const rawMsg = extractRazorpayErrorMessage(err, 'Unable to reach Razorpay API.');
    const isAuthErr = rawMsg.toLowerCase().includes('authentication failed');
    return {
      gatewayStatus: isAuthErr ? 'auth_failed' : 'error',
      mode: check.mode,
      keyIdConfigured: true,
      keySecretConfigured: true,
      webhookSecretConfigured,
      keyIdMasked: maskKeyId(check.keyId),
      secretMask: 'Configured (Hidden)',
      connectionStatus: isAuthErr ? 'auth_failed' : 'error',
      statusMessage: isAuthErr ? formatAuthError(check.mode, check.keyId) : rawMsg,
      checkedAt,
    };
  }
}

export async function createRazorpayOrder(params: {
  amountInRupees: number;
  receiptRef: string;
  notes: Record<string, string>;
}): Promise<{ id: string; amount: number; currency: string }> {
  const { client, mode, keyId } = getRazorpayClient();
  const amountPaise = Math.round(params.amountInRupees * 100);
  try {
    const order = await client.orders.create({
      amount: amountPaise,
      currency: 'INR',
      receipt: params.receiptRef.slice(0, 40),
      notes: params.notes,
    });
    return {
      id: order.id,
      amount: Number(order.amount),
      currency: order.currency,
    };
  } catch (err) {
    const rawMsg = extractRazorpayErrorMessage(
      err,
      'Razorpay order creation failed. Verify API Key ID and Secret.'
    );
    if (rawMsg.toLowerCase().includes('authentication failed')) {
      throw new Error(formatAuthError(mode, keyId));
    }
    throw new Error(rawMsg);
  }
}

export function verifyRazorpayCheckoutSignature(params: {
  orderId: string;
  paymentId: string;
  signature: string;
  secretOverride?: string;
}): boolean {
  const secret = cleanEnvValue(params.secretOverride ?? process.env.RAZORPAY_KEY_SECRET);
  if (!secret || !params.orderId || !params.paymentId || !params.signature) {
    return false;
  }
  const payload = `${params.orderId}|${params.paymentId}`;
  const expected = crypto.createHmac('sha256', secret).update(payload).digest('hex');
  const expectedBuf = Buffer.from(expected, 'utf8');
  const actualBuf = Buffer.from(params.signature.trim(), 'utf8');
  if (expectedBuf.length !== actualBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(expectedBuf, actualBuf);
}

export function verifyRazorpayWebhookSignature(params: {
  rawBody: Buffer;
  signatureHeader: string | undefined;
  webhookSecretOverride?: string;
}): boolean {
  const secret = cleanEnvValue(params.webhookSecretOverride ?? process.env.RAZORPAY_WEBHOOK_SECRET);
  if (!secret || !params.signatureHeader) {
    return false;
  }
  const expected = crypto.createHmac('sha256', secret).update(params.rawBody).digest('hex');
  const expectedBuf = Buffer.from(expected, 'utf8');
  const actualBuf = Buffer.from(params.signatureHeader.trim(), 'utf8');
  if (expectedBuf.length !== actualBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(expectedBuf, actualBuf);
}

export async function fetchAndVerifyCapturedPayment(params: {
  paymentId: string;
  expectedOrderId: string;
  expectedAmountPaise: number;
}): Promise<{ verified: boolean; method: string | null; status: string; reason?: string }> {
  const { client } = getRazorpayClient();
  const payment = await client.payments.fetch(params.paymentId);

  if (payment.order_id !== params.expectedOrderId) {
    return {
      verified: false,
      method: payment.method ?? null,
      status: payment.status,
      reason: 'Payment order ID mismatch.',
    };
  }

  if (Number(payment.amount) !== params.expectedAmountPaise) {
    return {
      verified: false,
      method: payment.method ?? null,
      status: payment.status,
      reason: 'Payment amount mismatch.',
    };
  }

  if (payment.status === 'captured') {
    return {
      verified: true,
      method: payment.method ?? null,
      status: payment.status,
    };
  }

  if (payment.status === 'authorized') {
    const captured = await client.payments.capture(
      params.paymentId,
      params.expectedAmountPaise,
      'INR'
    );
    return {
      verified: captured.status === 'captured',
      method: captured.method ?? payment.method ?? null,
      status: captured.status,
      reason: captured.status === 'captured' ? undefined : `Payment status is ${captured.status}`,
    };
  }

  return {
    verified: false,
    method: payment.method ?? null,
    status: payment.status,
    reason: `Payment not captured (status: ${payment.status}).`,
  };
}

export async function fetchRazorpayCapturedPayments(
  count = 50
): Promise<RazorpayCapturedPayment[]> {
  const { client, mode, keyId } = getRazorpayClient();
  const safeCount = Math.min(Math.max(Math.trunc(count), 1), 100);
  try {
    const res = await client.payments.all({ count: safeCount });
    const items = Array.isArray(res?.items) ? res.items : [];
    const results: RazorpayCapturedPayment[] = [];

    for (const raw of items) {
      const p = raw as unknown as Record<string, unknown>;
      const status = typeof p.status === 'string' ? p.status : '';
      const captured = Boolean(p.captured) || status === 'captured';
      if (!captured) continue;

      const notes =
        p.notes && typeof p.notes === 'object' && !Array.isArray(p.notes)
          ? (p.notes as Record<string, unknown>)
          : {};
      const card =
        p.card && typeof p.card === 'object' && !Array.isArray(p.card)
          ? (p.card as Record<string, unknown>)
          : null;

      const email = String(p.email ?? notes.donor_email ?? notes.email ?? '').trim();
      const contact = String(p.contact ?? notes.donor_mobile ?? notes.mobile ?? '').trim();
      const donorNameRaw = String(
        notes.donor_name ?? notes.name ?? notes.full_name ?? card?.name ?? ''
      ).trim();
      const donorName =
        donorNameRaw || (email && email.includes('@') ? email.split('@')[0] : '') || 'Razorpay Donor';
      const purpose = String(notes.purpose ?? 'General Education Fund').trim() || 'General Education Fund';

      const method = typeof p.method === 'string' ? p.method : null;
      const vpa = typeof p.vpa === 'string' && p.vpa.trim() ? p.vpa.trim() : null;
      const bank = typeof p.bank === 'string' && p.bank.trim() ? p.bank.trim() : null;
      const wallet = typeof p.wallet === 'string' && p.wallet.trim() ? p.wallet.trim() : null;
      const cardLast4 = typeof card?.last4 === 'string' && card.last4.trim() ? `•••• ${card.last4.trim()}` : null;
      const methodDetails = vpa || bank || wallet || cardLast4 || null;

      const amountPaise = Number(p.amount ?? 0);
      const createdSec = Number(p.created_at ?? 0);
      const createdAt =
        Number.isFinite(createdSec) && createdSec > 0
          ? new Date(createdSec * 1000).toISOString()
          : new Date().toISOString();

      results.push({
        paymentId: String(p.id ?? ''),
        orderId: typeof p.order_id === 'string' && p.order_id.trim() ? p.order_id.trim() : null,
        amount: Math.round((amountPaise / 100) * 100) / 100,
        currency: String(p.currency ?? 'INR'),
        status,
        captured: true,
        method,
        methodDetails,
        donorName,
        email,
        contact,
        purpose,
        createdAt,
        linkedDonationId: null,
        linkedReceiptNumber: null,
        linkedPaymentStatus: null,
      });
    }

    return results;
  } catch (err) {
    const rawMsg = extractRazorpayErrorMessage(
      err,
      'Failed to fetch captured payments from Razorpay.'
    );
    if (rawMsg.toLowerCase().includes('authentication failed')) {
      throw new Error(formatAuthError(mode, keyId));
    }
    throw new Error(rawMsg);
  }
}
