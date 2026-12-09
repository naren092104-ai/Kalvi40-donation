import type { Transporter } from 'nodemailer';
import type { DonationWithDonor, RazorpayCapturedPayment } from '../types.ts';
import {
  createPendingDonation,
  getPlatformSettings,
  listDonationsForAdmin,
  markDonationPaidIdempotent,
  updateDonationEmailStatus,
  upsertDonor,
} from './db.ts';
import { sendDonationReceiptEmail } from './email.ts';
import { generateReceiptPdfBuffer } from './pdf.ts';
import { fetchRazorpayCapturedPayments } from './razorpay.ts';
import { normalizeMobile } from './validation.ts';

export async function fulfillVerifiedDonation(params: {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  payment_method: string | null;
  transporterOverride?: Transporter;
}): Promise<DonationWithDonor> {
  const { record } = await markDonationPaidIdempotent({
    razorpay_order_id: params.razorpay_order_id,
    razorpay_payment_id: params.razorpay_payment_id,
    payment_method: params.payment_method,
  });

  if (record.email_status === 'sent') {
    return record;
  }

  const settings = await getPlatformSettings();
  const pdfBuffer = await generateReceiptPdfBuffer(record, settings);
  const emailResult = await sendDonationReceiptEmail({
    donation: record,
    settings,
    pdfBuffer,
    transporterOverride: params.transporterOverride,
  });

  if (emailResult.sent) {
    const updated = await updateDonationEmailStatus({
      donation_id: record.id,
      email_status: 'sent',
      last_email_error: null,
      email_sent_at: new Date().toISOString(),
    });
    return updated ?? record;
  }

  const updated = await updateDonationEmailStatus({
    donation_id: record.id,
    email_status: 'failed',
    last_email_error: emailResult.error,
  });
  return updated ?? record;
}

export async function resendReceiptEmailOnly(
  donation: DonationWithDonor,
  transporterOverride?: Transporter
): Promise<DonationWithDonor> {
  if (donation.payment_status !== 'paid' || !donation.receipt_number) {
    throw new Error('Official receipt can only be emailed for verified paid donations.');
  }

  const settings = await getPlatformSettings();
  const pdfBuffer = await generateReceiptPdfBuffer(donation, settings);
  const emailResult = await sendDonationReceiptEmail({
    donation,
    settings,
    pdfBuffer,
    transporterOverride,
  });

  if (emailResult.sent) {
    const updated = await updateDonationEmailStatus({
      donation_id: donation.id,
      email_status: 'sent',
      last_email_error: null,
      email_sent_at: new Date().toISOString(),
    });
    return updated ?? donation;
  }

  const updated = await updateDonationEmailStatus({
    donation_id: donation.id,
    email_status: 'failed',
    last_email_error: emailResult.error,
  });
  return updated ?? donation;
}

export function enrichCapturedPaymentsWithDonations(
  capturedPayments: RazorpayCapturedPayment[],
  donations: DonationWithDonor[]
): RazorpayCapturedPayment[] {
  const byPaymentId = new Map<string, DonationWithDonor>();
  const byOrderId = new Map<string, DonationWithDonor>();

  for (const d of donations) {
    if (d.razorpay_payment_id) {
      byPaymentId.set(d.razorpay_payment_id, d);
    }
    if (d.razorpay_order_id) {
      byOrderId.set(d.razorpay_order_id, d);
    }
  }

  return capturedPayments.map((p) => {
    const match =
      byPaymentId.get(p.paymentId) ?? (p.orderId ? byOrderId.get(p.orderId) : undefined);

    if (!match) return p;

    return {
      ...p,
      donorName: match.donor.full_name || p.donorName,
      email: match.donor.email || p.email,
      contact: match.donor.mobile || p.contact,
      purpose: match.purpose || p.purpose,
      linkedDonationId: match.id,
      linkedReceiptNumber: match.receipt_number,
      linkedPaymentStatus: match.payment_status,
    };
  });
}

export async function syncCapturedRazorpayPayments(options?: {
  importMissing?: boolean;
  sendEmailForImported?: boolean;
  count?: number;
  capturedOverride?: RazorpayCapturedPayment[];
}): Promise<{
  payments: RazorpayCapturedPayment[];
  reconciledPendingCount: number;
  importedCount: number;
}> {
  const importMissing = options?.importMissing ?? false;
  const sendEmailForImported = options?.sendEmailForImported ?? false;
  const captured =
    options?.capturedOverride ?? (await fetchRazorpayCapturedPayments(options?.count ?? 50));

  let existingDonations = await listDonationsForAdmin({});
  let reconciledPendingCount = 0;
  let importedCount = 0;

  for (const p of captured) {
    if (!p.paymentId) continue;

    const match = existingDonations.find(
      (d) =>
        d.razorpay_payment_id === p.paymentId ||
        (p.orderId && d.razorpay_order_id === p.orderId)
    );

    if (match) {
      if (match.payment_status !== 'paid') {
        await fulfillVerifiedDonation({
          razorpay_order_id: match.razorpay_order_id,
          razorpay_payment_id: p.paymentId,
          payment_method: p.method,
        });
        reconciledPendingCount += 1;
      }
      continue;
    }

    if (!importMissing) continue;

    const cleanMobile = normalizeMobile(p.contact || '') || '0000000000';
    const cleanEmail = (p.email || '').trim() || `donor.${p.paymentId}@razorpay.local`;
    const isSyntheticEmail = cleanEmail.endsWith('@razorpay.local');
    const orderId = p.orderId || `rzp_${p.paymentId}`;

    const existingMatchDonor = existingDonations.find(
      (d) => d.donor.email.toLowerCase() === cleanEmail.toLowerCase()
    )?.donor;

    const donor = await upsertDonor({
      full_name: existingMatchDonor?.full_name || p.donorName || 'Razorpay Donor',
      mobile:
        existingMatchDonor?.mobile && existingMatchDonor.mobile !== '0000000000'
          ? existingMatchDonor.mobile
          : cleanMobile,
      email: cleanEmail,
      pan_number: existingMatchDonor?.pan_number ?? null,
      address: existingMatchDonor?.address ?? null,
    });

    await createPendingDonation({
      donor_id: donor.id,
      amount: p.amount,
      currency: p.currency || 'INR',
      purpose: p.purpose || 'General Education Fund',
      razorpay_order_id: orderId,
    });

    const { record } = await markDonationPaidIdempotent({
      razorpay_order_id: orderId,
      razorpay_payment_id: p.paymentId,
      payment_method: p.method,
      paid_at: p.createdAt,
    });

    if (sendEmailForImported && !isSyntheticEmail && record.email_status !== 'sent') {
      const settings = await getPlatformSettings();
      const pdfBuffer = await generateReceiptPdfBuffer(record, settings);
      const emailResult = await sendDonationReceiptEmail({
        donation: record,
        settings,
        pdfBuffer,
      });
      await updateDonationEmailStatus({
        donation_id: record.id,
        email_status: emailResult.sent ? 'sent' : 'failed',
        last_email_error: emailResult.sent ? null : emailResult.error,
        email_sent_at: emailResult.sent ? new Date().toISOString() : null,
      });
    }

    importedCount += 1;
  }

  if (reconciledPendingCount > 0 || importedCount > 0) {
    existingDonations = await listDonationsForAdmin({});
  }

  return {
    payments: enrichCapturedPaymentsWithDonations(captured, existingDonations),
    reconciledPendingCount,
    importedCount,
  };
}
