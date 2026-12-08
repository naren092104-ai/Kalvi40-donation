import type { Transporter } from 'nodemailer';
import type { DonationWithDonor } from '../types.ts';
import {
  getPlatformSettings,
  markDonationPaidIdempotent,
  updateDonationEmailStatus,
} from './db.ts';
import { sendDonationReceiptEmail } from './email.ts';
import { generateReceiptPdfBuffer } from './pdf.ts';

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
