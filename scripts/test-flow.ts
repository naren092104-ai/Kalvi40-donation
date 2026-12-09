import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import nodemailer from 'nodemailer';
import { createApiApp } from '../server.ts';
import {
  createPendingDonation,
  getDonationWithDonorByOrderId,
  getPlatformSettings,
  markDonationFailedIfPending,
  upsertDonor,
} from '../src/server/db.ts';
import { sendDonationReceiptEmail } from '../src/server/email.ts';
import {
  fulfillVerifiedDonation,
  resendReceiptEmailOnly,
  syncCapturedRazorpayPayments,
} from '../src/server/fulfillment.ts';
import { generateReceiptPdfBuffer } from '../src/server/pdf.ts';
import {
  buildRazorpayCheckoutDisplayConfig,
  resolveRazorpayCheckoutMode,
} from '../src/lib/razorpayCheckoutConfig.ts';
import {
  validateRazorpayCredentialPair,
  verifyRazorpayCheckoutSignature,
  verifyRazorpayConnection,
  verifyRazorpayWebhookSignature,
} from '../src/server/razorpay.ts';

async function runTests() {
  // Ensure automated integration tests never write to a live Supabase project
  delete process.env.SUPABASE_URL;
  delete process.env.NEXT_PUBLIC_SUPABASE_URL;
  delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  delete process.env.SUPABASE_SECRET_KEY;

  const dataFile = path.resolve(process.cwd(), '.data', 'kalvi40-db.json');
  const backupExists = fs.existsSync(dataFile);
  const backupContent = backupExists ? fs.readFileSync(dataFile, 'utf8') : null;

  if (backupExists) {
    fs.rmSync(dataFile);
  }

  const prevKeyId = process.env.RAZORPAY_KEY_ID;
  const prevKeySecret = process.env.RAZORPAY_KEY_SECRET;
  const prevWebhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET;

  // Configure deterministic test secrets in process.env for test run only
  const testSecret = 'kalvi40_test_secret_value_123456';
  const testWebhookSecret = 'kalvi40_webhook_secret_value_123';
  process.env.RAZORPAY_KEY_ID = 'rzp_test_Kalvi40TestKey1';
  process.env.RAZORPAY_KEY_SECRET = testSecret;
  process.env.RAZORPAY_WEBHOOK_SECRET = testWebhookSecret;

  try {
    // 0. Test Razorpay Credential Pair Format & Mode Validation (no dummy credentials)
    process.env.RAZORPAY_KEY_ID = '';
    process.env.RAZORPAY_KEY_SECRET = '';
    const missingPair = validateRazorpayCredentialPair();
    assert.equal(missingPair.valid, false);
    assert.equal(missingPair.mode, 'unconfigured');

    process.env.RAZORPAY_KEY_ID = 'invalid_prefix_12345';
    process.env.RAZORPAY_KEY_SECRET = 'valid_secret_length_123';
    const badPrefix = validateRazorpayCredentialPair();
    assert.equal(badPrefix.valid, false);

    process.env.RAZORPAY_KEY_ID = 'rzp_test_Kalvi40TestKey1';
    process.env.RAZORPAY_KEY_SECRET = 'rzp_live_SwappedKeyIdInSecret';
    const swappedSecret = validateRazorpayCredentialPair();
    assert.equal(swappedSecret.valid, false);
    assert.ok(swappedSecret.error?.includes('starts with rzp_'));

    process.env.RAZORPAY_KEY_ID = 'rzp_live_Kalvi40LiveKey1';
    process.env.RAZORPAY_KEY_SECRET = 'live_secret_value_123456';
    const livePair = validateRazorpayCredentialPair();
    assert.equal(livePair.valid, true);
    assert.equal(livePair.mode, 'live');

    process.env.RAZORPAY_KEY_ID = '  "rzp_test_Kalvi40TestKey1"  ';
    process.env.RAZORPAY_KEY_SECRET = testSecret;
    const testPair = validateRazorpayCredentialPair();
    assert.equal(testPair.valid, true);
    assert.equal(testPair.mode, 'test');
    assert.equal(testPair.keyId, 'rzp_test_Kalvi40TestKey1');

    // Verify connection diagnostic reports unconfigured cleanly without leaking secrets
    process.env.RAZORPAY_KEY_ID = '';
    process.env.RAZORPAY_KEY_SECRET = '';
    const unconfiguredSummary = await verifyRazorpayConnection();
    assert.equal(unconfiguredSummary.gatewayStatus, 'not_configured');
    assert.equal(unconfiguredSummary.secretMask, 'Not Set');

    // Restore valid-format test credentials for signature/server tests
    process.env.RAZORPAY_KEY_ID = 'rzp_test_Kalvi40TestKey1';
    process.env.RAZORPAY_KEY_SECRET = testSecret;

    // 1. Test Razorpay Checkout Signature Verification (Valid & Invalid)
    const orderId = 'order_TestOrder12345';
    const paymentId = 'pay_TestPayment67890';
    const validSig = crypto
      .createHmac('sha256', testSecret)
      .update(`${orderId}|${paymentId}`)
      .digest('hex');

    assert.equal(
      verifyRazorpayCheckoutSignature({ orderId, paymentId, signature: validSig }),
      true,
      'Valid Razorpay checkout signature must pass'
    );
    assert.equal(
      verifyRazorpayCheckoutSignature({ orderId, paymentId, signature: 'tampered_signature' }),
      false,
      'Tampered Razorpay checkout signature must fail'
    );

    // 2. Test Donor Upsert + Pending Order + Idempotent Payment Fulfillment + PDF + Email
    const donor = await upsertDonor({
      full_name: 'Karthik Rajan',
      mobile: '9876543210',
      email: 'karthik.test@example.com',
      pan_number: 'ABCDE1234F',
      address: 'Chennai, Tamil Nadu',
    });

    await createPendingDonation({
      donor_id: donor.id,
      amount: 2500,
      currency: 'INR',
      purpose: 'Student Learning Kits & Books',
      razorpay_order_id: orderId,
    });

    // Use Nodemailer stream transport to test full MIME email & PDF attachment without external SMTP
    const streamTransport = nodemailer.createTransport({
      streamTransport: true,
      newline: 'unix',
      buffer: true,
    });

    const fulfilled = await fulfillVerifiedDonation({
      razorpay_order_id: orderId,
      razorpay_payment_id: paymentId,
      payment_method: 'upi',
      transporterOverride: streamTransport,
    });

    assert.equal(fulfilled.payment_status, 'paid');
    assert.ok(
      fulfilled.receipt_number?.startsWith('KALVI40-'),
      `Receipt number must start with KALVI40-, got: ${fulfilled.receipt_number}`
    );
    assert.equal(fulfilled.email_status, 'sent', 'Email status must be marked sent');

    // Verify PDF generation directly (with and without donor address)
    const settings = await getPlatformSettings();
    const pdfBuf = await generateReceiptPdfBuffer(fulfilled, settings);
    assert.ok(pdfBuf.subarray(0, 5).toString('utf8') === '%PDF-', 'PDF buffer must start with %PDF-');
    assert.ok(pdfBuf.length > 1000, 'PDF buffer must be non-trivial');

    const pdfNoAddrBuf = await generateReceiptPdfBuffer(
      { ...fulfilled, donor: { ...fulfilled.donor, address: null } },
      settings
    );
    assert.ok(
      pdfNoAddrBuf.subarray(0, 5).toString('utf8') === '%PDF-',
      'PDF buffer without address must start with %PDF-'
    );

    // Verify email body + both PDF attachments (Receipt PDF + 80G Certificate PDF) directly
    let lastRawMime = '';
    const captureTransport = nodemailer.createTransport({
      streamTransport: true,
      newline: 'unix',
      buffer: true,
    });
    const originalSendMail = captureTransport.sendMail.bind(captureTransport);
    captureTransport.sendMail = async (mailOptions) => {
      const info = await originalSendMail(mailOptions);
      lastRawMime = Buffer.isBuffer(info.message) ? info.message.toString('utf8') : '';
      return info;
    };

    const emailCheck = await sendDonationReceiptEmail({
      donation: fulfilled,
      settings,
      pdfBuffer: pdfBuf,
      transporterOverride: captureTransport,
    });
    assert.equal(emailCheck.sent, true);
    assert.ok(
      lastRawMime.includes(`KALVI40_Donation_Receipt_${fulfilled.receipt_number}.pdf`),
      'MIME email must include the generated donation receipt PDF'
    );
    assert.ok(
      lastRawMime.includes('BumbleB_Trust_80G_Certificate.pdf'),
      'MIME email must include BumbleB_Trust_80G_Certificate.pdf'
    );

    // Verify retry email keeps same receipt number and includes 80G certificate attachment
    lastRawMime = '';
    const retried = await resendReceiptEmailOnly(fulfilled, captureTransport);
    assert.equal(retried.receipt_number, fulfilled.receipt_number, 'Receipt number must not duplicate on email retry');
    assert.ok(
      lastRawMime.includes('BumbleB_Trust_80G_Certificate.pdf'),
      'Resent email must also include BumbleB_Trust_80G_Certificate.pdf'
    );

    // 3. Test Failed Payment
    const failOrderId = 'order_TestFailed999';
    await createPendingDonation({
      donor_id: donor.id,
      amount: 500,
      currency: 'INR',
      purpose: 'General Education Fund',
      razorpay_order_id: failOrderId,
    });
    const failedRec = await markDonationFailedIfPending({
      razorpay_order_id: failOrderId,
      failure_reason: 'Insufficient balance',
    });
    assert.equal(failedRec?.payment_status, 'failed');
    assert.equal(failedRec?.receipt_number, null, 'Failed payment must never get a receipt number');

    // 4. Test Webhook Endpoint (Invalid Sig, Valid Capture, Duplicate Webhook Idempotency)
    const app = createApiApp();
    const server = app.listen(0);
    const addr = server.address();
    const port = typeof addr === 'object' && addr ? addr.port : 0;
    const baseUrl = `http://127.0.0.1:${port}`;

    try {
      // Missing address must reject with 400 validation error
      const missingAddrOrderRes = await fetch(`${baseUrl}/api/donations/create-order`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: 'Karthik Rajan',
          mobile: '9876543210',
          email: 'karthik.test@example.com',
          amount: 500,
          purpose: 'General Education Fund',
          consentAccepted: true,
        }),
      });
      assert.equal(missingAddrOrderRes.status, 400);
      const missingAddrJson = await missingAddrOrderRes.json();
      assert.ok(missingAddrJson.errors?.address, 'Missing address must trigger validation error');

      // Missing credentials must fail cleanly with 422 (never fall back to dummy/sandbox orders)
      process.env.RAZORPAY_KEY_ID = '';
      process.env.RAZORPAY_KEY_SECRET = '';
      const unconfiguredOrderRes = await fetch(`${baseUrl}/api/donations/create-order`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: 'Karthik Rajan',
          mobile: '9876543210',
          email: 'karthik.test@example.com',
          address: 'Chennai, Tamil Nadu',
          amount: 500,
          purpose: 'General Education Fund',
          consentAccepted: true,
        }),
      });
      assert.equal(unconfiguredOrderRes.status, 422);
      const unconfiguredOrderJson = await unconfiguredOrderRes.json();
      assert.equal(unconfiguredOrderJson.code, 'RAZORPAY_CREDENTIALS_INVALID');

      // Restore test keys for webhook & admin endpoints
      process.env.RAZORPAY_KEY_ID = 'rzp_test_Kalvi40TestKey1';
      process.env.RAZORPAY_KEY_SECRET = testSecret;

      // Test mode vs Live mode UPI checkout config assertions
      assert.equal(resolveRazorpayCheckoutMode('live', 'rzp_test_U9Pmy0Ql0UlGJb'), 'test');
      assert.equal(resolveRazorpayCheckoutMode('test', 'rzp_live_TNNyZVMKoHsPey'), 'live');

      const testCheckoutCfg = buildRazorpayCheckoutDisplayConfig('test');
      assert.deepEqual(testCheckoutCfg.display.blocks.upi.instruments[0].flows, ['collect']);
      assert.deepEqual(testCheckoutCfg.display.hide, [{ method: 'upi', flows: ['qr', 'intent'] }]);

      const liveCheckoutCfg = buildRazorpayCheckoutDisplayConfig('live');
      assert.deepEqual(liveCheckoutCfg.display.blocks.upi.instruments[0].flows, [
        'intent',
        'qr',
        'collect',
      ]);
      assert.equal('hide' in liveCheckoutCfg.display, false);

      // Tampered checkout signature on verify-payment must reject with 400 and never confirm payment
      const badVerifyRes = await fetch(`${baseUrl}/api/donations/verify-payment`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          razorpay_order_id: failOrderId,
          razorpay_payment_id: 'pay_Fake123',
          razorpay_signature: 'invalid_hmac_signature',
        }),
      });
      assert.equal(badVerifyRes.status, 400);

      // Simulate Razorpay failure@razorpay gateway callback via /api/donations/payment-failed
      const simFailOrderId = 'order_SimFailUpi001';
      await createPendingDonation({
        donor_id: donor.id,
        amount: 250,
        currency: 'INR',
        purpose: 'General Education Fund',
        razorpay_order_id: simFailOrderId,
      });
      const simFailHttpRes = await fetch(`${baseUrl}/api/donations/payment-failed`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          razorpay_order_id: simFailOrderId,
          razorpay_payment_id: 'pay_SimFailUpi001',
          reason: 'Payment failed for VPA failure@razorpay',
        }),
      });
      assert.equal(simFailHttpRes.status, 200);
      const simFailRecord = await getDonationWithDonorByOrderId(simFailOrderId);
      assert.equal(simFailRecord?.payment_status, 'failed');
      assert.equal(simFailRecord?.receipt_number, null);

      const webhookOrderId = 'order_WebhookTest001';
      await createPendingDonation({
        donor_id: donor.id,
        amount: 1000,
        currency: 'INR',
        purpose: 'Digital Literacy Labs',
        razorpay_order_id: webhookOrderId,
      });

      const webhookBody = JSON.stringify({
        event: 'payment.captured',
        payload: {
          payment: {
            entity: {
              id: 'pay_WebhookTest001',
              order_id: webhookOrderId,
              amount: 100000,
              method: 'card',
            },
          },
        },
      });
      const webhookSig = crypto
        .createHmac('sha256', testWebhookSecret)
        .update(webhookBody)
        .digest('hex');

      assert.equal(
        verifyRazorpayWebhookSignature({
          rawBody: Buffer.from(webhookBody),
          signatureHeader: webhookSig,
        }),
        true
      );

      // Invalid webhook signature -> 401
      const badWebhookRes = await fetch(`${baseUrl}/api/webhooks/razorpay`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-razorpay-signature': 'bad_sig',
          'x-razorpay-event-id': 'evt_001',
        },
        body: webhookBody,
      });
      assert.equal(badWebhookRes.status, 401, 'Invalid webhook signature must return 401');

      // First valid webhook -> 200 processed
      const okWebhookRes = await fetch(`${baseUrl}/api/webhooks/razorpay`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-razorpay-signature': webhookSig,
          'x-razorpay-event-id': 'evt_001',
        },
        body: webhookBody,
      });
      assert.equal(okWebhookRes.status, 200);
      const okWebhookJson = await okWebhookRes.json();
      assert.equal(okWebhookJson.status, 'processed');

      const afterWebhook = await getDonationWithDonorByOrderId(webhookOrderId);
      assert.equal(afterWebhook?.payment_status, 'paid');
      assert.ok(afterWebhook?.receipt_number);

      // Duplicate webhook -> 200 duplicate_ignored
      const dupWebhookRes = await fetch(`${baseUrl}/api/webhooks/razorpay`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-razorpay-signature': webhookSig,
          'x-razorpay-event-id': 'evt_001',
        },
        body: webhookBody,
      });
      assert.equal(dupWebhookRes.status, 200);
      const dupWebhookJson = await dupWebhookRes.json();
      assert.equal(dupWebhookJson.status, 'duplicate_ignored');

      // 5. Test Admin Auth Setup, Login, Protected Routes, Gateway Status Sanitization, and Scoped PDF Download
      const statusRes = await fetch(`${baseUrl}/api/admin/auth/status`);
      const statusJson = await statusRes.json();
      assert.equal(statusJson.needsInitialSetup, true);

      const unauthAdminRes = await fetch(`${baseUrl}/api/admin/dashboard`);
      assert.equal(unauthAdminRes.status, 401, 'Admin dashboard must reject unauthenticated requests');

      const setupRes = await fetch(`${baseUrl}/api/admin/auth/setup`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'admin@kalvi40.org', password: 'StrongPassword123!' }),
      });
      assert.equal(setupRes.status, 201);
      const setupJson = await setupRes.json();
      assert.ok(setupJson.token);

      const dashRes = await fetch(`${baseUrl}/api/admin/dashboard`, {
        headers: { Authorization: `Bearer ${setupJson.token}` },
      });
      assert.equal(dashRes.status, 200);
      const dashJson = await dashRes.json();
      assert.equal(dashJson.stats.totalSuccessfulTransactions, 2);
      assert.equal(dashJson.stats.failedPaymentsCount, 2);
      assert.ok(dashJson.razorpayStatus, 'Dashboard response must include razorpayStatus');
      assert.equal(dashJson.razorpayStatus.secretMask, 'Configured (Hidden)');
      assert.equal(
        JSON.stringify(dashJson).includes(testSecret),
        false,
        'RAZORPAY_KEY_SECRET must NEVER appear in admin API responses'
      );

      // Verify connection endpoint never leaks secret
      const verifyConnRes = await fetch(`${baseUrl}/api/admin/razorpay/verify-connection`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${setupJson.token}` },
      });
      assert.equal(verifyConnRes.status, 200);
      const verifyConnJson = await verifyConnRes.json();
      assert.equal(verifyConnJson.razorpayStatus.mode, 'test');
      assert.equal(verifyConnJson.razorpayStatus.secretMask, 'Configured (Hidden)');
      assert.equal(JSON.stringify(verifyConnJson).includes(testSecret), false);

      // Scoped PDF download with token (binary + base64 fallback)
      const pdfHttpRes = await fetch(
        `${baseUrl}/api/receipts/${encodeURIComponent(fulfilled.receipt_number!)}/pdf?token=${encodeURIComponent(fulfilled.receipt_token!)}`
      );
      assert.equal(pdfHttpRes.status, 200);
      assert.equal(pdfHttpRes.headers.get('content-type'), 'application/pdf');
      assert.ok(
        pdfHttpRes.headers
          .get('content-disposition')
          ?.includes(`KALVI40_Donation_Receipt_${fulfilled.receipt_number}.pdf`)
      );
      const pdfHttpBuf = Buffer.from(await pdfHttpRes.arrayBuffer());
      assert.equal(pdfHttpBuf.subarray(0, 5).toString('utf8'), '%PDF-');

      const pdfB64Res = await fetch(
        `${baseUrl}/api/receipts/${encodeURIComponent(fulfilled.receipt_number!)}/pdf?token=${encodeURIComponent(fulfilled.receipt_token!)}&encoding=base64`
      );
      assert.equal(pdfB64Res.status, 200);
      const pdfB64Json = await pdfB64Res.json();
      assert.equal(
        pdfB64Json.filename,
        `KALVI40_Donation_Receipt_${fulfilled.receipt_number}.pdf`
      );
      const decodedB64 = Buffer.from(pdfB64Json.contentBase64, 'base64');
      assert.equal(decodedB64.subarray(0, 5).toString('utf8'), '%PDF-');

      // Unscoped PDF download without token -> 403
      const blockedPdfRes = await fetch(
        `${baseUrl}/api/receipts/${encodeURIComponent(fulfilled.receipt_number!)}/pdf`
      );
      assert.equal(blockedPdfRes.status, 403);

      // Sync captured Razorpay payments (import missing & idempotent re-sync)
      const mockCaptured = [
        {
          paymentId: 'pay_RzpDirectCapture001',
          orderId: 'order_RzpDirectCapture001',
          amount: 1500,
          currency: 'INR',
          status: 'captured',
          captured: true,
          method: 'upi',
          methodDetails: 'donor@okicici',
          donorName: 'Priya Sundar',
          email: 'priya.test@example.com',
          contact: '+919876501234',
          purpose: 'Student Learning Kits & Books',
          createdAt: new Date().toISOString(),
          linkedDonationId: null,
          linkedReceiptNumber: null,
          linkedPaymentStatus: null,
        },
      ];
      const firstSync = await syncCapturedRazorpayPayments({
        importMissing: true,
        sendEmailForImported: false,
        capturedOverride: mockCaptured,
      });
      assert.equal(firstSync.importedCount, 1);
      assert.ok(firstSync.payments[0]?.linkedReceiptNumber?.startsWith('KALVI40-'));
      assert.equal(firstSync.payments[0]?.donorName, 'Priya Sundar');

      const secondSync = await syncCapturedRazorpayPayments({
        importMissing: true,
        sendEmailForImported: false,
        capturedOverride: mockCaptured,
      });
      assert.equal(secondSync.importedCount, 0, 'Repeated Razorpay sync must be idempotent');
      assert.equal(
        secondSync.payments[0]?.linkedReceiptNumber,
        firstSync.payments[0]?.linkedReceiptNumber
      );

      // 6. Test Configurable PAN Threshold & Mandatory PAN Enforcement Above Amount
      const saveThresholdRes = await fetch(`${baseUrl}/api/admin/settings`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${setupJson.token}`,
        },
        body: JSON.stringify({
          ...settings,
          pan_field_mode: 'optional',
          pan_mandatory_above_amount: 2000,
        }),
      });
      assert.equal(saveThresholdRes.status, 200);
      const saveThresholdJson = await saveThresholdRes.json();
      assert.equal(saveThresholdJson.settings.pan_mandatory_above_amount, 2000);

      // Above ₹2000 without PAN -> must reject with 400 errors.panNumber
      const aboveThresholdNoPan = await fetch(`${baseUrl}/api/donations/create-order`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: 'Karthik Rajan',
          mobile: '9876543210',
          email: 'karthik.test@example.com',
          address: 'Chennai, Tamil Nadu',
          amount: 2500,
          purpose: 'General Education Fund',
          consentAccepted: true,
        }),
      });
      assert.equal(aboveThresholdNoPan.status, 400);
      const aboveThresholdJson = await aboveThresholdNoPan.json();
      assert.ok(
        aboveThresholdJson.errors?.panNumber,
        'PAN must be mandatory when donation exceeds pan_mandatory_above_amount'
      );

      // At/below ₹2000 without PAN -> passes input validation (reaches Razorpay order step; unconfigure keys to verify 422 instead of 400)
      process.env.RAZORPAY_KEY_ID = '';
      process.env.RAZORPAY_KEY_SECRET = '';
      const belowThresholdNoPan = await fetch(`${baseUrl}/api/donations/create-order`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: 'Karthik Rajan',
          mobile: '9876543210',
          email: 'karthik.test@example.com',
          address: 'Chennai, Tamil Nadu',
          amount: 1500,
          purpose: 'General Education Fund',
          consentAccepted: true,
        }),
      });
      assert.equal(belowThresholdNoPan.status, 422);

      // Even if pan_field_mode was saved as 'required' alongside pan_mandatory_above_amount: 2000, threshold governs
      await fetch(`${baseUrl}/api/admin/settings`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${setupJson.token}`,
        },
        body: JSON.stringify({
          ...settings,
          pan_field_mode: 'required',
          pan_mandatory_above_amount: 2000,
        }),
      });
      const belowWithReqAndThreshold = await fetch(`${baseUrl}/api/donations/create-order`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: 'Karthik Rajan',
          mobile: '9876543210',
          email: 'karthik.test@example.com',
          address: 'Chennai, Tamil Nadu',
          amount: 1000,
          purpose: 'General Education Fund',
          consentAccepted: true,
        }),
      });
      assert.equal(belowWithReqAndThreshold.status, 422, 'PAN must remain optional at/below configured threshold');

      // 7. Test Admin User Management (Donors Directory + Edit Donor + Create/Login/Delete Admin)
      const usersRes = await fetch(`${baseUrl}/api/admin/users`, {
        headers: { Authorization: `Bearer ${setupJson.token}` },
      });
      assert.equal(usersRes.status, 200);
      const usersJson = await usersRes.json();
      assert.ok(Array.isArray(usersJson.donors) && usersJson.donors.length >= 1);
      assert.ok(Array.isArray(usersJson.admins) && usersJson.admins.length === 1);
      assert.equal(
        JSON.stringify(usersJson).includes('password_hash'),
        false,
        'Admin user responses must never leak password_hash'
      );

      const updateDonorRes = await fetch(
        `${baseUrl}/api/admin/users/donors/${encodeURIComponent(donor.id)}`,
        {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${setupJson.token}`,
          },
          body: JSON.stringify({
            full_name: 'Karthik Rajan Updated',
            mobile: '9876543210',
            email: 'karthik.test@example.com',
            pan_number: 'ABCDE1234F',
            address: '42 Anna Salai, Chennai - 600002',
          }),
        }
      );
      assert.equal(updateDonorRes.status, 200);
      const updateDonorJson = await updateDonorRes.json();
      assert.equal(updateDonorJson.donor.address, '42 Anna Salai, Chennai - 600002');

      const createAdminRes = await fetch(`${baseUrl}/api/admin/users/admins`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${setupJson.token}`,
        },
        body: JSON.stringify({
          email: 'coordinator@kalvi40.org',
          password: 'CoordinatorPass123!',
          role: 'admin',
        }),
      });
      assert.equal(createAdminRes.status, 201);
      const createAdminJson = await createAdminRes.json();
      assert.equal(createAdminJson.admin.email, 'coordinator@kalvi40.org');

      // New admin can sign in immediately
      const newAdminLoginRes = await fetch(`${baseUrl}/api/admin/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: 'coordinator@kalvi40.org',
          password: 'CoordinatorPass123!',
        }),
      });
      assert.equal(newAdminLoginRes.status, 200);
      const newAdminLoginJson = await newAdminLoginRes.json();
      assert.ok(newAdminLoginJson.token);

      // Cannot delete own active admin account
      const selfDeleteRes = await fetch(
        `${baseUrl}/api/admin/users/admins/${encodeURIComponent(createAdminJson.admin.id)}`,
        {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${newAdminLoginJson.token}` },
        }
      );
      assert.equal(selfDeleteRes.status, 400);

      // Primary admin can delete secondary admin account
      const deleteAdminRes = await fetch(
        `${baseUrl}/api/admin/users/admins/${encodeURIComponent(createAdminJson.admin.id)}`,
        {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${setupJson.token}` },
        }
      );
      assert.equal(deleteAdminRes.status, 200);

      // 8. Test Donation Edit (PATCH /api/admin/donations/:id) & Unsent Email Filtering
      const editDonationRes = await fetch(
        `${baseUrl}/api/admin/donations/${encodeURIComponent(fulfilled.id)}`,
        {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${setupJson.token}`,
          },
          body: JSON.stringify({
            full_name: 'Karthik Rajan Edited',
            mobile: '9876543210',
            email: 'karthik.test@example.com',
            pan_number: 'ABCDE1234F',
            address: '108 OMR Road, Sholinganallur, Chennai - 600119',
            purpose: 'School Infrastructure Support',
          }),
        }
      );
      assert.equal(editDonationRes.status, 200);
      const editDonationJson = await editDonationRes.json();
      assert.equal(editDonationJson.donation.purpose, 'School Infrastructure Support');
      assert.equal(
        editDonationJson.donation.donor.address,
        '108 OMR Road, Sholinganallur, Chennai - 600119'
      );

      // Imported Razorpay payment (email_status: 'pending') must appear in unsent filter and count
      const unsentFilterRes = await fetch(
        `${baseUrl}/api/admin/donations?status=paid&emailStatus=unsent`,
        {
          headers: { Authorization: `Bearer ${setupJson.token}` },
        }
      );
      assert.equal(unsentFilterRes.status, 200);
      const unsentFilterJson = await unsentFilterRes.json();
      assert.ok(unsentFilterJson.unsentPaidEmailCount >= 1);
      assert.ok(
        unsentFilterJson.donations.some(
          (d: { payment_status: string; email_status: string }) =>
            d.payment_status === 'paid' && d.email_status !== 'sent'
        )
      );
    } finally {
      server.close();
    }

    console.log('ALL KALVI 40 INTEGRATION TESTS PASSED');
  } finally {
    if (prevKeyId === undefined) delete process.env.RAZORPAY_KEY_ID;
    else process.env.RAZORPAY_KEY_ID = prevKeyId;
    if (prevKeySecret === undefined) delete process.env.RAZORPAY_KEY_SECRET;
    else process.env.RAZORPAY_KEY_SECRET = prevKeySecret;
    if (prevWebhookSecret === undefined) delete process.env.RAZORPAY_WEBHOOK_SECRET;
    else process.env.RAZORPAY_WEBHOOK_SECRET = prevWebhookSecret;

    if (fs.existsSync(dataFile)) {
      fs.rmSync(dataFile);
    }
    if (backupExists && backupContent !== null) {
      fs.writeFileSync(dataFile, backupContent, 'utf8');
    }
  }
}

runTests().catch((err) => {
  console.error('Integration test failed:', err);
  process.exit(1);
});
