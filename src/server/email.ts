import fs from 'node:fs';
import path from 'node:path';
import nodemailer, { type Transporter } from 'nodemailer';
import type { DonationWithDonor, PlatformSettings } from '../types.ts';
import { formatINR } from './validation.ts';

const CERTIFICATE_80G_FILENAME = 'BumbleB_Trust_80G_Certificate.pdf';
const CERTIFICATE_80G_CANDIDATE_PATHS = [
  path.resolve(process.cwd(), 'public/assets/aistudio/BUMBLE_B_TRUST-_80G_till_AY2031__1__d084df77.pdf'),
  path.resolve(process.cwd(), 'dist/assets/aistudio/BUMBLE_B_TRUST-_80G_till_AY2031__1__d084df77.pdf'),
];

let cached80gPdfBuffer: Buffer | null = null;

export function get80gCertificatePdfBuffer(): Buffer {
  if (cached80gPdfBuffer) {
    return cached80gPdfBuffer;
  }
  for (const candidatePath of CERTIFICATE_80G_CANDIDATE_PATHS) {
    if (fs.existsSync(candidatePath)) {
      const buf = fs.readFileSync(candidatePath);
      if (buf.subarray(0, 5).toString('utf8') === '%PDF-') {
        cached80gPdfBuffer = buf;
        return buf;
      }
    }
  }
  throw new Error('Required 80G certificate PDF file is missing on server.');
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatEmailDate(iso: string | null | undefined): string {
  const date = iso ? new Date(iso) : new Date();
  return new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
    timeZone: 'Asia/Kolkata',
  }).format(date);
}

function resolveSmtpConfig() {
  const user = process.env.SMTP_USER?.trim() || '';
  const rawHost = process.env.SMTP_HOST?.trim() || '';
  const isGmailUser = user.toLowerCase().endsWith('@gmail.com');
  const host = rawHost || (isGmailUser ? 'smtp.gmail.com' : '');
  const isGmailHost = host.toLowerCase().includes('gmail.com');
  const rawPass = process.env.SMTP_PASS?.trim() || '';
  const pass = isGmailHost ? rawPass.replace(/\s+/g, '') : rawPass;
  const port = Number(process.env.SMTP_PORT || (isGmailHost ? '465' : '587'));
  const secure =
    process.env.SMTP_SECURE !== undefined
      ? String(process.env.SMTP_SECURE).toLowerCase() === 'true'
      : port === 465;
  return { host, port, secure, user, pass };
}

export function isEmailConfigured(): boolean {
  const cfg = resolveSmtpConfig();
  return Boolean(cfg.host && cfg.user && cfg.pass);
}

function createSmtpTransporter(): Transporter {
  const { host, port, secure, user, pass } = resolveSmtpConfig();

  if (!host || !user || !pass) {
    throw new Error('SMTP credentials (SMTP_HOST, SMTP_USER, SMTP_PASS) are not configured.');
  }

  return nodemailer.createTransport({
    host,
    port,
    secure,
    auth: { user, pass },
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 15000,
  });
}

export async function sendDonationReceiptEmail(params: {
  donation: DonationWithDonor;
  settings: PlatformSettings;
  pdfBuffer: Buffer;
  transporterOverride?: Transporter;
}): Promise<{ sent: true; messageId: string } | { sent: false; error: string }> {
  const { donation, settings, pdfBuffer, transporterOverride } = params;

  if (!transporterOverride && !isEmailConfigured()) {
    return {
      sent: false,
      error: 'SMTP email provider is not configured on the server.',
    };
  }

  const receiptNumber = donation.receipt_number;
  if (!receiptNumber) {
    return { sent: false, error: 'Receipt number has not been generated yet.' };
  }

  const donorName = donation.donor.full_name;
  const amountText = formatINR(donation.amount);
  const paymentId = donation.razorpay_payment_id ?? 'N/A';
  const dateStr = formatEmailDate(donation.paid_at ?? donation.created_at);
  const orgName = settings.organization_name || 'KALVI 40';

  const fromEmail = process.env.SMTP_FROM_EMAIL?.trim() || process.env.SMTP_USER?.trim() || 'no-reply@kalvi40.org';
  const fromName = process.env.SMTP_FROM_NAME?.trim() || orgName;

  const subject = 'Thank You for Supporting KALVI 40 – Your Donation Receipt';

  const textBody = [
    `Dear ${donorName},`,
    '',
    `Thank you for your generous contribution to ${orgName}.`,
    `Your donation of ₹${amountText} has been successfully received.`,
    '',
    'Your official donation receipt and BumbleB TRUST Section 80G approval certificate are attached to this email.',
    '',
    `Receipt Number: ${receiptNumber}`,
    `Payment ID: ${paymentId}`,
    `Donation Date: ${dateStr}`,
    '',
    'Together, we can create better educational opportunities for children.',
    '',
    'With gratitude,',
    'KALVI 40 Team',
  ].join('\n');

  const htmlBody = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(subject)}</title>
</head>
<body style="margin:0;padding:0;background-color:#F1F5F9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0F172A;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:24px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;background-color:#FFFFFF;border:1px solid #E2E8F0;border-radius:10px;overflow:hidden;">
          <tr>
            <td style="background-color:#0F2D5C;padding:24px 28px;border-bottom:4px solid #EA580C;">
              <h1 style="margin:0;color:#FFFFFF;font-size:20px;font-weight:700;letter-spacing:-0.01em;">${escapeHtml(orgName)}</h1>
              <p style="margin:4px 0 0 0;color:#DBEAFE;font-size:13px;">Official Donation Receipt &amp; Confirmation</p>
            </td>
          </tr>
          <tr>
            <td style="padding:28px;">
              <p style="margin:0 0 14px 0;font-size:15px;line-height:1.6;">Dear <strong>${escapeHtml(donorName)}</strong>,</p>
              <p style="margin:0 0 14px 0;font-size:15px;line-height:1.6;">
                Thank you for your generous contribution to <strong>${escapeHtml(orgName)}</strong>.<br />
                Your donation of <strong style="color:#0F2D5C;">₹${escapeHtml(amountText)}</strong> has been successfully received.
              </p>
              <p style="margin:0 0 20px 0;font-size:15px;line-height:1.6;">
                Your official donation receipt and <strong>BumbleB TRUST Section 80G approval certificate</strong> are attached to this email.
              </p>

              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#F8FAFC;border:1px solid #E2E8F0;border-radius:8px;margin-bottom:22px;">
                <tr>
                  <td style="padding:14px 18px;border-bottom:1px solid #E2E8F0;">
                    <span style="font-size:12px;color:#64748B;display:block;">Receipt Number</span>
                    <strong style="font-size:14px;color:#0F172A;font-family:monospace;">${escapeHtml(receiptNumber)}</strong>
                  </td>
                  <td style="padding:14px 18px;border-bottom:1px solid #E2E8F0;">
                    <span style="font-size:12px;color:#64748B;display:block;">Donation Amount</span>
                    <strong style="font-size:14px;color:#0F2D5C;">₹${escapeHtml(amountText)}</strong>
                  </td>
                </tr>
                <tr>
                  <td style="padding:14px 18px;">
                    <span style="font-size:12px;color:#64748B;display:block;">Payment ID</span>
                    <strong style="font-size:13px;color:#0F172A;font-family:monospace;">${escapeHtml(paymentId)}</strong>
                  </td>
                  <td style="padding:14px 18px;">
                    <span style="font-size:12px;color:#64748B;display:block;">Donation Date</span>
                    <strong style="font-size:13px;color:#0F172A;">${escapeHtml(dateStr)}</strong>
                  </td>
                </tr>
              </table>

              <p style="margin:0 0 18px 0;font-size:15px;line-height:1.6;color:#334155;">
                Together, we can create better educational opportunities for children.
              </p>
              <p style="margin:0;font-size:15px;line-height:1.6;">
                With gratitude,<br />
                <strong>KALVI 40 Team</strong>
              </p>
            </td>
          </tr>
          <tr>
            <td style="background-color:#F8FAFC;padding:16px 28px;border-top:1px solid #E2E8F0;font-size:12px;color:#64748B;">
              ${settings.legal_issuer_name ? escapeHtml(settings.legal_issuer_name) : escapeHtml(orgName)}
              ${settings.registration_number ? ` · Reg. No: ${escapeHtml(settings.registration_number)}` : ''}
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  try {
    const certificate80gBuffer = get80gCertificatePdfBuffer();
    const transporter = transporterOverride ?? createSmtpTransporter();
    const info = await transporter.sendMail({
      from: `"${fromName.replace(/"/g, '')}" <${fromEmail}>`,
      to: donation.donor.email,
      subject,
      text: textBody,
      html: htmlBody,
      attachments: [
        {
          filename: `KALVI40_Donation_Receipt_${receiptNumber}.pdf`,
          content: pdfBuffer,
          contentType: 'application/pdf',
        },
        {
          filename: CERTIFICATE_80G_FILENAME,
          content: certificate80gBuffer,
          contentType: 'application/pdf',
        },
      ],
    });

    if (Array.isArray(info.accepted) && info.accepted.length > 0) {
      return { sent: true, messageId: info.messageId || 'accepted' };
    }
    if (info.messageId) {
      return { sent: true, messageId: info.messageId };
    }
    return { sent: false, error: 'Email provider did not confirm recipient acceptance.' };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'SMTP delivery failed';
    return { sent: false, error: msg.slice(0, 300) };
  }
}
