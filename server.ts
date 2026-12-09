import dotenv from 'dotenv';
dotenv.config({ override: true });
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type Request, type Response } from 'express';
import {
  authenticateAdmin,
  claimInitialAdmin,
  getAdminAuthStatus,
  hashPassword,
  isEnvAdminConfigured,
  requireAdmin,
  verifyAdminToken,
  type AuthenticatedAdminRequest,
} from './src/server/auth.ts';
import {
  claimWebhookEventIdempotent,
  createAdminUser,
  createPendingDonation,
  deleteAdminUserById,
  getDashboardStats,
  getDatabaseMode,
  getDonationWithDonorById,
  getDonationWithDonorByOrderId,
  getDonationWithDonorByReceiptNumber,
  getPlatformSettings,
  listAdminUsers,
  listDonationsForAdmin,
  listDonorsWithSummary,
  listWebhookEvents,
  markDonationFailedIfPending,
  updateDonationPurposeById,
  updateDonorById,
  updatePlatformSettings,
  updateWebhookEventStatus,
  upsertDonor,
} from './src/server/db.ts';
import { isEmailConfigured } from './src/server/email.ts';
import {
  fulfillVerifiedDonation,
  resendReceiptEmailOnly,
  syncCapturedRazorpayPayments,
} from './src/server/fulfillment.ts';
import { generateReceiptPdfBuffer } from './src/server/pdf.ts';
import {
  createRazorpayOrder,
  extractRazorpayErrorMessage,
  fetchAndVerifyCapturedPayment,
  getRazorpayMode,
  getRazorpayPublicKeyId,
  isRazorpayConfigured,
  validateRazorpayCredentialPair,
  verifyRazorpayCheckoutSignature,
  verifyRazorpayConnection,
  verifyRazorpayWebhookSignature,
} from './src/server/razorpay.ts';
import {
  isValidEmail,
  isValidMobile,
  isValidPan,
  normalizeMobile,
  normalizePan,
  sanitizeCsvCell,
  validateDonationInput,
} from './src/server/validation.ts';
import type { DonationFormInput, PlatformSettings } from './src/types.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function authorizeReceiptAccess(
  req: Request,
  receiptToken: string | null | undefined
): boolean {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const admin = verifyAdminToken(authHeader.slice(7).trim());
    if (admin) return true;
  }
  const tokenParam = typeof req.query.token === 'string' ? req.query.token.trim() : '';
  if (!tokenParam || !receiptToken) return false;
  const a = Buffer.from(tokenParam, 'utf8');
  const b = Buffer.from(receiptToken, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function createApiApp() {
  const app = express();
  app.set('trust proxy', 1);

  // Basic security headers
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  // 1. Razorpay Webhook Endpoint — MUST use raw body BEFORE express.json()
  app.post(
    '/api/webhooks/razorpay',
    express.raw({ type: 'application/json', limit: '1mb' }),
    async (req: Request, res: Response) => {
      const signature = req.headers['x-razorpay-signature'] as string | undefined;
      const rawBody = Buffer.isBuffer(req.body) ? req.body : Buffer.from('');

      if (!verifyRazorpayWebhookSignature({ rawBody, signatureHeader: signature })) {
        res.status(401).json({ error: 'Invalid webhook signature.' });
        return;
      }

      let payload: Record<string, unknown>;
      try {
        payload = JSON.parse(rawBody.toString('utf8')) as Record<string, unknown>;
      } catch {
        res.status(400).json({ error: 'Malformed JSON webhook body.' });
        return;
      }

      const eventType = String(payload.event || 'unknown');
      const paymentEntity = ((payload.payload as Record<string, unknown> | undefined)?.payment as
        | { entity?: Record<string, unknown> }
        | undefined)?.entity;
      const orderEntity = ((payload.payload as Record<string, unknown> | undefined)?.order as
        | { entity?: Record<string, unknown> }
        | undefined)?.entity;

      const orderId =
        (paymentEntity?.order_id as string | undefined) ??
        (orderEntity?.id as string | undefined) ??
        null;
      const paymentId = (paymentEntity?.id as string | undefined) ?? null;

      const headerEventId = req.headers['x-razorpay-event-id'] as string | undefined;
      const eventId =
        headerEventId?.trim() ||
        crypto
          .createHash('sha256')
          .update(`${eventType}:${orderId ?? ''}:${paymentId ?? ''}:${rawBody.toString('utf8')}`)
          .digest('hex');

      try {
        const { alreadyProcessed } = await claimWebhookEventIdempotent({
          event_id: eventId,
          event_type: eventType,
          razorpay_order_id: orderId,
          razorpay_payment_id: paymentId,
        });

        if (alreadyProcessed) {
          res.status(200).json({ status: 'duplicate_ignored' });
          return;
        }

        if (eventType === 'payment.captured' || eventType === 'order.paid') {
          if (!orderId || !paymentId) {
            await updateWebhookEventStatus(eventId, 'ignored');
            res.status(200).json({ status: 'ignored_missing_ids' });
            return;
          }

          const existing = await getDonationWithDonorByOrderId(orderId);
          if (!existing) {
            await updateWebhookEventStatus(eventId, 'ignored');
            res.status(200).json({ status: 'ignored_unknown_order' });
            return;
          }

          const paidAmountPaise = Number(paymentEntity?.amount ?? orderEntity?.amount_paid ?? 0);
          const expectedPaise = Math.round(existing.amount * 100);
          if (paidAmountPaise > 0 && paidAmountPaise !== expectedPaise) {
            await updateWebhookEventStatus(eventId, 'failed');
            res.status(400).json({ error: 'Amount mismatch on webhook.' });
            return;
          }

          const method = paymentEntity?.method ? String(paymentEntity.method) : null;
          await fulfillVerifiedDonation({
            razorpay_order_id: orderId,
            razorpay_payment_id: paymentId,
            payment_method: method,
          });
          await updateWebhookEventStatus(eventId, 'processed');
          res.status(200).json({ status: 'processed' });
          return;
        }

        if (eventType === 'payment.failed') {
          if (orderId) {
            const desc =
              (paymentEntity?.error_description as string | undefined) ||
              (paymentEntity?.error_reason as string | undefined) ||
              'Payment failed at gateway.';
            await markDonationFailedIfPending({
              razorpay_order_id: orderId,
              razorpay_payment_id: paymentId,
              failure_reason: desc,
            });
          }
          await updateWebhookEventStatus(eventId, 'processed');
          res.status(200).json({ status: 'processed_failure' });
          return;
        }

        await updateWebhookEventStatus(eventId, 'ignored');
        res.status(200).json({ status: 'ignored' });
      } catch (err) {
        console.error('Webhook processing error:', err);
        await updateWebhookEventStatus(eventId, 'failed').catch(() => {});
        res.status(500).json({ error: 'Webhook processing failed.' });
      }
    }
  );

  // Standard JSON parser for all remaining routes
  app.use(express.json({ limit: '4mb' }));

  // Health check endpoint
  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  // 2. Public Platform Config (non-secret)
  app.get('/api/public/config', async (_req: Request, res: Response) => {
    try {
      const [settings, databaseMode] = await Promise.all([
        getPlatformSettings(),
        getDatabaseMode(),
      ]);
      res.json({
        settings,
        integrations: {
          razorpayConfigured: isRazorpayConfigured(),
          razorpayMode: getRazorpayMode(),
          razorpayKeyId: getRazorpayPublicKeyId(),
          emailConfigured: isEmailConfigured(),
          databaseMode,
        },
      });
    } catch (err) {
      console.error('Public config error:', err);
      res.status(500).json({ error: 'Failed to load platform configuration.' });
    }
  });

  // 3. Create Razorpay Order
  app.post('/api/donations/create-order', async (req: Request, res: Response) => {
    try {
      const settings = await getPlatformSettings();
      const body = (req.body ?? {}) as Partial<DonationFormInput>;

      const input: DonationFormInput = {
        fullName: String(body.fullName ?? ''),
        mobile: String(body.mobile ?? ''),
        email: String(body.email ?? ''),
        panNumber: body.panNumber ? String(body.panNumber) : '',
        amount: Number(body.amount),
        purpose: String(body.purpose ?? ''),
        address: body.address ? String(body.address) : '',
        consentAccepted: Boolean(body.consentAccepted),
      };

      const errors = validateDonationInput(input, {
        minAmount: settings.min_donation_amount,
        maxAmount: settings.max_donation_amount,
        panMode: settings.pan_field_mode,
        panMandatoryAboveAmount: settings.pan_mandatory_above_amount,
      });

      if (Object.keys(errors).length > 0) {
        res.status(400).json({ error: 'Validation failed.', errors });
        return;
      }

      const credCheck = validateRazorpayCredentialPair();
      if (!credCheck.valid) {
        res.status(422).json({
          error:
            credCheck.error ||
            'Razorpay API credentials are missing or invalid in Settings → Secrets.',
          code: 'RAZORPAY_CREDENTIALS_INVALID',
        });
        return;
      }

      const panThreshold =
        settings.pan_mandatory_above_amount !== null &&
        settings.pan_mandatory_above_amount !== undefined &&
        Number(settings.pan_mandatory_above_amount) > 0
          ? Number(settings.pan_mandatory_above_amount)
          : null;
      const panVisibleForOrder =
        settings.pan_field_mode !== 'hidden' ||
        (panThreshold !== null && input.amount > panThreshold);

      const normalizedMobile = normalizeMobile(input.mobile);
      const normalizedPan =
        panVisibleForOrder && input.panNumber?.trim()
          ? normalizePan(input.panNumber)
          : null;

      const receiptRef = `k40_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
      const order = await createRazorpayOrder({
        amountInRupees: input.amount,
        receiptRef,
        notes: {
          donor_name: input.fullName.trim(),
          donor_email: input.email.trim().toLowerCase(),
          purpose: input.purpose.trim(),
        },
      });

      const donor = await upsertDonor({
        full_name: input.fullName.trim(),
        mobile: normalizedMobile,
        email: input.email.trim().toLowerCase(),
        pan_number: normalizedPan,
        address: input.address?.trim() || null,
      });

      const donation = await createPendingDonation({
        donor_id: donor.id,
        amount: input.amount,
        currency: order.currency,
        purpose: input.purpose.trim(),
        razorpay_order_id: order.id,
      });

      res.status(201).json({
        mode: 'razorpay',
        razorpayMode: credCheck.mode,
        donationId: donation.id,
        orderId: order.id,
        amountPaise: order.amount,
        amountRupees: input.amount,
        currency: order.currency,
        keyId: getRazorpayPublicKeyId(),
        donorName: donor.full_name,
        donorEmail: donor.email,
        donorMobile: donor.mobile,
      });
    } catch (err) {
      console.error('Create order error:', err);
      const message = extractRazorpayErrorMessage(err, 'Unable to initiate payment order.');
      const isAuthErr =
        message.toLowerCase().includes('rejected') ||
        message.toLowerCase().includes('authentication');
      res.status(isAuthErr ? 422 : 500).json({
        error: message,
        code: isAuthErr ? 'RAZORPAY_AUTH_FAILED' : 'RAZORPAY_ORDER_ERROR',
      });
    }
  });

  // 4. Verify Razorpay Checkout Signature + Server-side Capture Check
  app.post('/api/donations/verify-payment', async (req: Request, res: Response) => {
    try {
      const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = (req.body ?? {}) as {
        razorpay_order_id?: string;
        razorpay_payment_id?: string;
        razorpay_signature?: string;
      };

      if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
        res.status(400).json({ error: 'Missing Razorpay verification parameters.' });
        return;
      }

      const existing = await getDonationWithDonorByOrderId(razorpay_order_id);
      if (!existing) {
        res.status(404).json({ error: 'Donation order not found.' });
        return;
      }

      // 1. Cryptographic signature check
      const sigValid = verifyRazorpayCheckoutSignature({
        orderId: razorpay_order_id,
        paymentId: razorpay_payment_id,
        signature: razorpay_signature,
      });

      if (!sigValid) {
        res.status(400).json({ error: 'Payment signature verification failed.' });
        return;
      }

      // 2. Authoritative Razorpay API status & amount check
      const expectedPaise = Math.round(existing.amount * 100);
      const verification = await fetchAndVerifyCapturedPayment({
        paymentId: razorpay_payment_id,
        expectedOrderId: razorpay_order_id,
        expectedAmountPaise: expectedPaise,
      });

      if (!verification.verified) {
        if (verification.status === 'failed') {
          await markDonationFailedIfPending({
            razorpay_order_id,
            razorpay_payment_id,
            failure_reason: verification.reason || 'Payment failed.',
          });
          res.status(400).json({ error: verification.reason || 'Payment failed.' });
          return;
        }
        res.status(202).json({
          status: 'pending',
          orderId: razorpay_order_id,
          message: verification.reason || 'Payment is awaiting confirmation from gateway.',
        });
        return;
      }

      // 3. Idempotent receipt generation & email delivery
      const fulfilled = await fulfillVerifiedDonation({
        razorpay_order_id,
        razorpay_payment_id,
        payment_method: verification.method,
      });

      res.json({
        status: 'paid',
        donationId: fulfilled.id,
        orderId: fulfilled.razorpay_order_id,
        paymentId: fulfilled.razorpay_payment_id,
        amount: fulfilled.amount,
        purpose: fulfilled.purpose,
        donorName: fulfilled.donor.full_name,
        receiptNumber: fulfilled.receipt_number,
        receiptToken: fulfilled.receipt_token,
        emailStatus: fulfilled.email_status,
        emailError: fulfilled.last_email_error,
        paidAt: fulfilled.paid_at,
      });
    } catch (err) {
      console.error('Verify payment error:', err);
      res.status(500).json({ error: 'Payment verification failed. Please check status or contact support.' });
    }
  });

  // 5. Record Gateway Failure (only if still pending)
  app.post('/api/donations/payment-failed', async (req: Request, res: Response) => {
    try {
      const { razorpay_order_id, razorpay_payment_id, reason } = (req.body ?? {}) as {
        razorpay_order_id?: string;
        razorpay_payment_id?: string;
        reason?: string;
      };
      if (!razorpay_order_id) {
        res.status(400).json({ error: 'Missing order ID.' });
        return;
      }
      const updated = await markDonationFailedIfPending({
        razorpay_order_id,
        razorpay_payment_id: razorpay_payment_id ?? null,
        failure_reason: reason?.trim() || 'Payment cancelled or failed at checkout.',
      });
      res.json({ status: updated?.payment_status ?? 'failed' });
    } catch (err) {
      console.error('Payment failed route error:', err);
      res.status(500).json({ error: 'Failed to record payment failure.' });
    }
  });

  // 6. Safe Donation Status Lookup (non-PII summary by orderId)
  app.get('/api/donations/status/:orderId', async (req: Request, res: Response) => {
    try {
      const orderId = String(req.params.orderId);
      const donation = await getDonationWithDonorByOrderId(orderId);
      if (!donation) {
        res.status(404).json({ error: 'Donation order not found.' });
        return;
      }
      res.json({
        donationId: donation.id,
        orderId: donation.razorpay_order_id,
        paymentId: donation.razorpay_payment_id,
        status: donation.payment_status,
        failureReason: donation.failure_reason,
        amount: donation.amount,
        purpose: donation.purpose,
        donorName: donation.donor.full_name,
        receiptNumber: donation.receipt_number,
        receiptToken: donation.receipt_token,
        emailStatus: donation.email_status,
        emailError: donation.last_email_error,
        paidAt: donation.paid_at,
        createdAt: donation.created_at,
      });
    } catch (err) {
      console.error('Status lookup error:', err);
      res.status(500).json({ error: 'Unable to check donation status.' });
    }
  });

  // 7. Scoped Receipt Preview Data
  app.get('/api/receipts/:receiptNumber/preview', async (req: Request, res: Response) => {
    try {
      const receiptNumber = String(req.params.receiptNumber);
      const donation = await getDonationWithDonorByReceiptNumber(receiptNumber);
      if (!donation || donation.payment_status !== 'paid') {
        res.status(404).json({ error: 'Official receipt not found.' });
        return;
      }
      if (!authorizeReceiptAccess(req, donation.receipt_token)) {
        res.status(403).json({ error: 'Valid receipt access token or admin session required.' });
        return;
      }
      const settings = await getPlatformSettings();
      res.json({ donation, settings });
    } catch (err) {
      console.error('Receipt preview error:', err);
      res.status(500).json({ error: 'Unable to load receipt preview.' });
    }
  });

  // 8. Scoped PDF Receipt Download
  app.get('/api/receipts/:receiptNumber/pdf', async (req: Request, res: Response) => {
    try {
      const receiptNumber = String(req.params.receiptNumber);
      const donation = await getDonationWithDonorByReceiptNumber(receiptNumber);
      if (!donation || donation.payment_status !== 'paid' || !donation.receipt_number) {
        res.status(404).json({ error: 'Official receipt not found.' });
        return;
      }
      if (!authorizeReceiptAccess(req, donation.receipt_token)) {
        res.status(403).json({ error: 'Valid receipt access token or admin session required.' });
        return;
      }
      const settings = await getPlatformSettings();
      const pdfBuffer = await generateReceiptPdfBuffer(donation, settings);
      const safeFileName = `KALVI40_Donation_Receipt_${donation.receipt_number.replace(/[^A-Za-z0-9_-]/g, '')}.pdf`;

      res.setHeader('Cache-Control', 'no-store');
      if (req.query.encoding === 'base64') {
        res.status(200).json({
          filename: safeFileName,
          contentBase64: pdfBuffer.toString('base64'),
        });
        return;
      }

      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="${safeFileName}"`);
      res.setHeader('Content-Length', String(pdfBuffer.length));
      res.status(200).end(pdfBuffer);
    } catch (err) {
      console.error('PDF download error:', err);
      res.status(500).json({ error: 'Unable to generate PDF receipt.' });
    }
  });

  // 9. Admin Auth Routes
  app.get('/api/admin/auth/status', async (_req: Request, res: Response) => {
    try {
      const status = await getAdminAuthStatus();
      res.json(status);
    } catch (err) {
      console.error('Admin auth status error:', err);
      res.status(500).json({ error: 'Failed to check admin auth status.' });
    }
  });

  app.post('/api/admin/auth/setup', async (req: Request, res: Response) => {
    try {
      const { email, password } = (req.body ?? {}) as { email?: string; password?: string };
      const session = await claimInitialAdmin(String(email ?? ''), String(password ?? ''));
      res.status(201).json(session);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Admin setup failed.';
      res.status(400).json({ error: message });
    }
  });

  app.post('/api/admin/auth/login', async (req: Request, res: Response) => {
    try {
      const { email, password } = (req.body ?? {}) as { email?: string; password?: string };
      const session = await authenticateAdmin(String(email ?? ''), String(password ?? ''));
      if (!session) {
        res.status(401).json({ error: 'Invalid admin email or password.' });
        return;
      }
      res.json(session);
    } catch (err) {
      console.error('Admin login error:', err);
      res.status(500).json({ error: 'Sign-in failed.' });
    }
  });

  app.get('/api/admin/auth/me', requireAdmin, (req: AuthenticatedAdminRequest, res: Response) => {
    res.json({ admin: req.admin });
  });

  // 10. Protected Admin Routes
  app.get('/api/admin/dashboard', requireAdmin, async (_req: Request, res: Response) => {
    try {
      let capturedPayments: Awaited<ReturnType<typeof syncCapturedRazorpayPayments>>['payments'] = [];
      let capturedPaymentsError: string | null = null;

      if (isRazorpayConfigured()) {
        try {
          const syncRes = await syncCapturedRazorpayPayments({ importMissing: false, count: 50 });
          capturedPayments = syncRes.payments;
        } catch (rzErr) {
          capturedPaymentsError = extractRazorpayErrorMessage(
            rzErr,
            'Unable to load captured payments from Razorpay.'
          );
        }
      }

      const [stats, recentDonations, webhookEvents, databaseMode, razorpayStatus] =
        await Promise.all([
          getDashboardStats(),
          listDonationsForAdmin({}),
          listWebhookEvents(30),
          getDatabaseMode(),
          verifyRazorpayConnection(),
        ]);

      res.json({
        stats,
        recentDonations: recentDonations.slice(0, 12),
        webhookEvents,
        razorpayStatus,
        capturedPayments,
        capturedPaymentsError,
        integrations: {
          razorpayConfigured: isRazorpayConfigured(),
          razorpayMode: getRazorpayMode(),
          emailConfigured: isEmailConfigured(),
          databaseMode,
        },
      });
    } catch (err) {
      console.error('Admin dashboard error:', err);
      res.status(500).json({ error: 'Failed to load dashboard metrics.' });
    }
  });

  app.get('/api/admin/razorpay/captured-payments', requireAdmin, async (_req: Request, res: Response) => {
    try {
      if (!isRazorpayConfigured()) {
        res.json({ payments: [], unlinkedCount: 0, error: 'Razorpay is not configured.' });
        return;
      }
      const syncRes = await syncCapturedRazorpayPayments({ importMissing: false, count: 100 });
      const unlinkedCount = syncRes.payments.filter((p) => !p.linkedDonationId).length;
      res.json({
        payments: syncRes.payments,
        unlinkedCount,
        reconciledPendingCount: syncRes.reconciledPendingCount,
      });
    } catch (err) {
      const msg = extractRazorpayErrorMessage(err, 'Failed to load captured payments from Razorpay.');
      res.status(422).json({ error: msg });
    }
  });

  app.post('/api/admin/razorpay/sync', requireAdmin, async (_req: Request, res: Response) => {
    try {
      if (!isRazorpayConfigured()) {
        res.status(422).json({ error: 'Razorpay credentials are not configured on the server.' });
        return;
      }
      const syncRes = await syncCapturedRazorpayPayments({
        importMissing: true,
        sendEmailForImported: false,
        count: 100,
      });
      res.json({
        reconciledPendingCount: syncRes.reconciledPendingCount,
        importedCount: syncRes.importedCount,
        totalCapturedCount: syncRes.payments.length,
        payments: syncRes.payments,
      });
    } catch (err) {
      const msg = extractRazorpayErrorMessage(err, 'Failed to sync Razorpay captured payments.');
      res.status(422).json({ error: msg });
    }
  });

  app.post('/api/admin/razorpay/verify-connection', requireAdmin, async (_req: Request, res: Response) => {
    try {
      const razorpayStatus = await verifyRazorpayConnection();
      res.json({ razorpayStatus });
    } catch (err) {
      console.error('Razorpay verify-connection error:', err);
      res.status(500).json({ error: 'Failed to test Razorpay connection.' });
    }
  });

  app.get('/api/admin/donations', requireAdmin, async (req: Request, res: Response) => {
    try {
      const [list, allPaid] = await Promise.all([
        listDonationsForAdmin({
          search: typeof req.query.search === 'string' ? req.query.search : undefined,
          status: typeof req.query.status === 'string' ? req.query.status : undefined,
          emailStatus:
            typeof req.query.emailStatus === 'string' ? req.query.emailStatus : undefined,
          fromDate: typeof req.query.fromDate === 'string' ? req.query.fromDate : undefined,
          toDate: typeof req.query.toDate === 'string' ? req.query.toDate : undefined,
        }),
        listDonationsForAdmin({ status: 'paid', emailStatus: 'unsent' }),
      ]);
      res.json({ donations: list, unsentPaidEmailCount: allPaid.length });
    } catch (err) {
      console.error('Admin donations list error:', err);
      res.status(500).json({ error: 'Failed to load donations.' });
    }
  });

  app.patch('/api/admin/donations/:id', requireAdmin, async (req: Request, res: Response) => {
    try {
      const donationId = String(req.params.id);
      const existing = await getDonationWithDonorById(donationId);
      if (!existing) {
        res.status(404).json({ error: 'Donation not found.' });
        return;
      }

      const body = (req.body ?? {}) as {
        full_name?: string;
        mobile?: string;
        email?: string;
        pan_number?: string | null;
        address?: string | null;
        purpose?: string;
      };

      const fullName = String(body.full_name ?? '').trim();
      const mobile = normalizeMobile(String(body.mobile ?? ''));
      const email = String(body.email ?? '').trim().toLowerCase();
      const panRaw = body.pan_number ? normalizePan(String(body.pan_number)) : '';
      const address = body.address ? String(body.address).trim() : '';
      const purpose = String(body.purpose ?? '').trim();

      if (fullName.length < 2 || fullName.length > 120) {
        res.status(400).json({ error: 'Donor full name must be between 2 and 120 characters.' });
        return;
      }
      if (!isValidMobile(mobile)) {
        res.status(400).json({ error: 'Please provide a valid 10-digit Indian mobile number.' });
        return;
      }
      if (!isValidEmail(email)) {
        res.status(400).json({ error: 'Please provide a valid email address.' });
        return;
      }
      if (panRaw && !isValidPan(panRaw)) {
        res.status(400).json({ error: 'Invalid PAN format (expected e.g. ABCDE1234F).' });
        return;
      }
      if (!address || address.length < 5 || address.length > 350) {
        res.status(400).json({ error: 'Donor address must be between 5 and 350 characters.' });
        return;
      }
      if (purpose.length < 2 || purpose.length > 150) {
        res.status(400).json({ error: 'Donation purpose must be between 2 and 150 characters.' });
        return;
      }

      await updateDonorById(existing.donor_id, {
        full_name: fullName,
        mobile,
        email,
        pan_number: panRaw || null,
        address,
      });
      await updateDonationPurposeById(donationId, purpose);

      const refreshed = await getDonationWithDonorById(donationId);
      res.json({ donation: refreshed });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to update donation details.';
      res.status(400).json({ error: msg });
    }
  });

  app.get('/api/admin/donations/export.csv', requireAdmin, async (req: Request, res: Response) => {
    try {
      const list = await listDonationsForAdmin({
        search: typeof req.query.search === 'string' ? req.query.search : undefined,
        status: typeof req.query.status === 'string' ? req.query.status : undefined,
        emailStatus:
          typeof req.query.emailStatus === 'string' ? req.query.emailStatus : undefined,
        fromDate: typeof req.query.fromDate === 'string' ? req.query.fromDate : undefined,
        toDate: typeof req.query.toDate === 'string' ? req.query.toDate : undefined,
      });

      const headers = [
        'Receipt Number',
        'Donor Name',
        'Mobile',
        'Email',
        'PAN',
        'Address',
        'Amount (INR)',
        'Purpose',
        'Payment Method',
        'Razorpay Order ID',
        'Razorpay Payment ID',
        'Payment Status',
        'Receipt Status',
        'Email Status',
        'Donation Date',
      ];

      const rows = list.map((d) =>
        [
          sanitizeCsvCell(d.receipt_number ?? ''),
          sanitizeCsvCell(d.donor.full_name),
          sanitizeCsvCell(d.donor.mobile),
          sanitizeCsvCell(d.donor.email),
          sanitizeCsvCell(d.donor.pan_number ?? ''),
          sanitizeCsvCell(d.donor.address ?? ''),
          sanitizeCsvCell(d.amount),
          sanitizeCsvCell(d.purpose),
          sanitizeCsvCell(d.payment_method ?? ''),
          sanitizeCsvCell(d.razorpay_order_id),
          sanitizeCsvCell(d.razorpay_payment_id ?? ''),
          sanitizeCsvCell(d.payment_status),
          sanitizeCsvCell(d.receipt_status),
          sanitizeCsvCell(d.email_status),
          sanitizeCsvCell(d.paid_at ?? d.created_at),
        ].join(',')
      );

      const csv = [headers.map(sanitizeCsvCell).join(','), ...rows].join('\r\n');
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="KALVI40_Donations_${new Date().toISOString().slice(0, 10)}.csv"`
      );
      res.send('\uFEFF' + csv);
    } catch (err) {
      console.error('CSV export error:', err);
      res.status(500).json({ error: 'Failed to export CSV.' });
    }
  });

  app.post(
    '/api/admin/donations/:id/resend-email',
    requireAdmin,
    async (req: Request, res: Response) => {
      try {
        const donation = await getDonationWithDonorById(String(req.params.id));
        if (!donation) {
          res.status(404).json({ error: 'Donation not found.' });
          return;
        }
        if (donation.payment_status !== 'paid' || !donation.receipt_number) {
          res.status(400).json({
            error: 'Receipt email can only be sent for verified paid donations.',
          });
          return;
        }
        const updated = await resendReceiptEmailOnly(donation);
        res.json({
          donation: updated,
          sent: updated.email_status === 'sent',
          error: updated.last_email_error,
        });
      } catch (err) {
        console.error('Resend email error:', err);
        res.status(500).json({ error: 'Failed to resend receipt email.' });
      }
    }
  );

  app.get('/api/admin/settings', requireAdmin, async (_req: Request, res: Response) => {
    try {
      const [settings, databaseMode, razorpayStatus] = await Promise.all([
        getPlatformSettings(),
        getDatabaseMode(),
        verifyRazorpayConnection(),
      ]);
      res.json({
        settings,
        razorpayStatus,
        integrations: {
          razorpayConfigured: isRazorpayConfigured(),
          razorpayMode: getRazorpayMode(),
          emailConfigured: isEmailConfigured(),
          databaseMode,
        },
      });
    } catch (err) {
      console.error('Get admin settings error:', err);
      res.status(500).json({ error: 'Failed to load settings.' });
    }
  });

  app.put('/api/admin/settings', requireAdmin, async (req: Request, res: Response) => {
    try {
      const body = (req.body ?? {}) as Partial<PlatformSettings>;
      const minAmount = Number(body.min_donation_amount ?? 10);
      const maxAmount = Number(body.max_donation_amount ?? 100000);

      if (!Number.isFinite(minAmount) || minAmount < 1) {
        res.status(400).json({ error: 'Minimum donation amount must be at least ₹1.' });
        return;
      }
      if (!Number.isFinite(maxAmount) || maxAmount < minAmount || maxAmount > 10000000) {
        res.status(400).json({
          error: 'Maximum donation amount must be >= minimum amount and <= ₹1,00,00,000.',
        });
        return;
      }

      const panMode = body.pan_field_mode;
      if (panMode && panMode !== 'optional' && panMode !== 'required' && panMode !== 'hidden') {
        res.status(400).json({ error: 'Invalid PAN field mode.' });
        return;
      }

      const rawPanThreshold = body.pan_mandatory_above_amount;
      let panThreshold: number | null = null;
      if (
        rawPanThreshold !== null &&
        rawPanThreshold !== undefined &&
        String(rawPanThreshold).trim() !== ''
      ) {
        const parsedThreshold = Number(rawPanThreshold);
        if (!Number.isFinite(parsedThreshold) || parsedThreshold < 1 || parsedThreshold > 10000000) {
          res.status(400).json({
            error: 'PAN mandatory threshold amount must be between ₹1 and ₹1,00,00,000 (or left blank).',
          });
          return;
        }
        panThreshold = parsedThreshold;
      }

      const customLogo = String(body.custom_logo_data_url ?? '');
      if (
        customLogo &&
        !/^data:image\/(png|jpeg|jpg|svg\+xml);base64,[A-Za-z0-9+/=]+$/.test(customLogo.trim())
      ) {
        res.status(400).json({
          error: 'Logo must be a valid PNG, JPEG, or SVG image upload.',
        });
        return;
      }
      if (customLogo.length > 1_500_000) {
        res.status(400).json({ error: 'Uploaded logo image must be smaller than 1 MB.' });
        return;
      }

      const updated = await updatePlatformSettings({
        organization_name: String(body.organization_name ?? 'KALVI 40').trim() || 'KALVI 40',
        legal_issuer_name: String(body.legal_issuer_name ?? 'KALVI 40').trim() || 'KALVI 40',
        registration_number: String(body.registration_number ?? '').trim(),
        registered_address: String(body.registered_address ?? '').trim(),
        tax_exemption_verified: Boolean(body.tax_exemption_verified),
        tax_exemption_text: String(body.tax_exemption_text ?? '').trim(),
        authorized_signatory_name: String(body.authorized_signatory_name ?? '').trim(),
        authorized_signatory_title:
          String(body.authorized_signatory_title ?? 'Authorized Signatory').trim() ||
          'Authorized Signatory',
        support_email: String(body.support_email ?? '').trim(),
        support_phone: String(body.support_phone ?? '').trim(),
        custom_logo_data_url: customLogo.trim(),
        pan_field_mode: panMode ?? 'optional',
        pan_mandatory_above_amount: panThreshold,
        min_donation_amount: minAmount,
        max_donation_amount: maxAmount,
        impact_students_supported: String(body.impact_students_supported ?? '').trim(),
        impact_schools_reached: String(body.impact_schools_reached ?? '').trim(),
        impact_volunteers_engaged: String(body.impact_volunteers_engaged ?? '').trim(),
        impact_educational_initiatives: String(body.impact_educational_initiatives ?? '').trim(),
      });

      res.json({ settings: updated });
    } catch (err) {
      console.error('Update settings error:', err);
      res.status(500).json({ error: 'Failed to save settings.' });
    }
  });

  // 11. Admin User Management Routes (Donors & Admin Accounts)
  app.get('/api/admin/users', requireAdmin, async (req: AuthenticatedAdminRequest, res: Response) => {
    try {
      const [donors, admins] = await Promise.all([
        listDonorsWithSummary(),
        listAdminUsers(),
      ]);
      res.json({
        donors,
        admins,
        currentAdminEmail: req.admin?.email ?? '',
        envAdminConfigured: isEnvAdminConfigured(),
        envAdminEmail: process.env.ADMIN_EMAIL?.trim().toLowerCase() || null,
      });
    } catch (err) {
      console.error('Admin users list error:', err);
      res.status(500).json({ error: 'Failed to load user management records.' });
    }
  });

  app.patch('/api/admin/users/donors/:id', requireAdmin, async (req: Request, res: Response) => {
    try {
      const donorId = String(req.params.id);
      const body = (req.body ?? {}) as {
        full_name?: string;
        mobile?: string;
        email?: string;
        pan_number?: string | null;
        address?: string | null;
      };

      const fullName = String(body.full_name ?? '').trim();
      const mobile = normalizeMobile(String(body.mobile ?? ''));
      const email = String(body.email ?? '').trim().toLowerCase();
      const panRaw = body.pan_number ? normalizePan(String(body.pan_number)) : '';
      const address = body.address ? String(body.address).trim() : '';

      if (fullName.length < 2 || fullName.length > 120) {
        res.status(400).json({ error: 'Donor full name must be between 2 and 120 characters.' });
        return;
      }
      if (!isValidMobile(mobile)) {
        res.status(400).json({ error: 'Please provide a valid 10-digit Indian mobile number.' });
        return;
      }
      if (!isValidEmail(email)) {
        res.status(400).json({ error: 'Please provide a valid email address.' });
        return;
      }
      if (panRaw && !isValidPan(panRaw)) {
        res.status(400).json({ error: 'Invalid PAN format (expected e.g. ABCDE1234F).' });
        return;
      }
      if (!address || address.length < 5 || address.length > 350) {
        res.status(400).json({ error: 'Donor address must be between 5 and 350 characters.' });
        return;
      }

      const updated = await updateDonorById(donorId, {
        full_name: fullName,
        mobile,
        email,
        pan_number: panRaw || null,
        address,
      });
      if (!updated) {
        res.status(404).json({ error: 'Donor not found.' });
        return;
      }
      res.json({ donor: updated });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to update donor.';
      res.status(400).json({ error: msg });
    }
  });

  app.post('/api/admin/users/admins', requireAdmin, async (req: Request, res: Response) => {
    try {
      const body = (req.body ?? {}) as {
        email?: string;
        password?: string;
        role?: string;
      };
      const email = String(body.email ?? '').trim().toLowerCase();
      const password = String(body.password ?? '');
      const role = body.role === 'super_admin' ? 'super_admin' : 'admin';

      if (!isValidEmail(email)) {
        res.status(400).json({ error: 'Please provide a valid admin email address.' });
        return;
      }
      if (password.length < 8) {
        res.status(400).json({ error: 'Admin password must be at least 8 characters long.' });
        return;
      }

      const password_hash = hashPassword(password);
      const admin = await createAdminUser({ email, role, password_hash });
      res.status(201).json({ admin });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to create admin user.';
      res.status(400).json({ error: msg });
    }
  });

  app.delete(
    '/api/admin/users/admins/:id',
    requireAdmin,
    async (req: AuthenticatedAdminRequest, res: Response) => {
      try {
        const adminId = String(req.params.id);
        const admins = await listAdminUsers();
        const target = admins.find((a) => a.id === adminId);
        if (!target) {
          res.status(404).json({ error: 'Admin user not found.' });
          return;
        }
        if (target.email.toLowerCase() === req.admin?.email?.toLowerCase()) {
          res.status(400).json({ error: 'You cannot delete your own active admin account.' });
          return;
        }
        if (!isEnvAdminConfigured() && admins.length <= 1) {
          res.status(400).json({ error: 'Cannot delete the last remaining admin account.' });
          return;
        }

        await deleteAdminUserById(adminId);
        res.json({ deleted: true });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to delete admin user.';
        res.status(400).json({ error: msg });
      }
    }
  );

  return app;
}

async function startServer() {
  const app = createApiApp();
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  const port = Number(process.env.PORT || 3000);
  app.listen(port, '0.0.0.0', () => {
    console.log(`KALVI 40 donation platform running on http://0.0.0.0:${port}`);
  });
}

const isMainModule =
  typeof process.argv[1] === 'string' &&
  path.resolve(process.argv[1]) === path.resolve(__filename);

if (isMainModule) {
  startServer().catch((err) => {
    console.error('Server startup failed:', err);
    process.exit(1);
  });
}
