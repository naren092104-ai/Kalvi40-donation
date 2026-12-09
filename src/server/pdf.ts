import fs from 'node:fs';
import path from 'node:path';
import PDFDocument from 'pdfkit';
import type { DonationWithDonor, PlatformSettings } from '../types.ts';
import { formatINR, numberToIndianWords } from './validation.ts';

const DEFAULT_LOGO_PATH = path.resolve(
  process.cwd(),
  'public/assets/aistudio/IMG-20261207-WA0052_adaf7ec4.jpg'
);

function formatReceiptDateUpper(iso: string | null | undefined): string {
  const date = iso ? new Date(iso) : new Date();
  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'Asia/Kolkata',
  })
    .format(date)
    .toUpperCase();
}

function formatNumericDate(iso: string | null | undefined): string {
  const date = iso ? new Date(iso) : new Date();
  const parts = new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone: 'Asia/Kolkata',
  }).formatToParts(date);
  const d = parts.find((p) => p.type === 'day')?.value ?? '01';
  const m = parts.find((p) => p.type === 'month')?.value ?? '01';
  const y = parts.find((p) => p.type === 'year')?.value ?? '2026';
  return `${d}-${m}-${y}`;
}

function normalizeBrandDisplayName(orgName: string | null | undefined): string {
  const raw = (orgName || 'KALVI40').trim();
  if (/^kalvi\s*40$/i.test(raw)) {
    return 'KALVI40';
  }
  return raw;
}

function parseCustomLogoBuffer(dataUrl: string): { buffer: Buffer; isDefault: boolean } | null {
  if (dataUrl) {
    const match = /^data:image\/(png|jpeg|jpg);base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl.trim());
    if (match) {
      try {
        const buf = Buffer.from(match[2], 'base64');
        if (buf.length > 0 && buf.length <= 2 * 1024 * 1024) {
          return { buffer: buf, isDefault: false };
        }
      } catch {
        // Fall through to default logo
      }
    }
  }
  try {
    if (fs.existsSync(DEFAULT_LOGO_PATH)) {
      return { buffer: fs.readFileSync(DEFAULT_LOGO_PATH), isDefault: true };
    }
  } catch {
    return null;
  }
  return null;
}

function drawDottedLine(
  doc: PDFKit.PDFDocument,
  x1: number,
  x2: number,
  y: number,
  color = '#475569'
) {
  doc
    .save()
    .moveTo(x1, y)
    .lineTo(x2, y)
    .lineWidth(0.75)
    .dash(1.2, { space: 2 })
    .strokeColor(color)
    .stroke()
    .restore();
}

export async function generateReceiptPdfBuffer(
  donation: DonationWithDonor,
  settings: PlatformSettings
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    // Horizontal receipt slip proportions matching physical receipt (210mm x 129mm)
    const pageWidth = 595;
    const pageHeight = 366;

    const brandTitle = normalizeBrandDisplayName(settings.organization_name);
    const legalIssuer = (settings.legal_issuer_name || '').trim();

    const doc = new PDFDocument({
      size: [pageWidth, pageHeight],
      margin: 0,
      info: {
        Title: `${brandTitle} Donation Receipt - ${donation.receipt_number ?? donation.razorpay_order_id}`,
        Author: legalIssuer || brandTitle,
        Subject: 'Official Donation Receipt',
      },
    });

    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const navy = '#1E293B';
    const deepBlue = '#0F2D5C';
    const inkBlue = '#1E3A8A';
    const slate700 = '#334155';
    const slate500 = '#64748B';
    const marginX = 28;
    const innerWidth = pageWidth - marginX * 2;

    // Subtle crisp paper background & thin outer frame
    doc.rect(0, 0, pageWidth, pageHeight).fill('#FFFFFF');
    doc
      .rect(14, 14, pageWidth - 28, pageHeight - 28)
      .lineWidth(0.8)
      .strokeColor('#CBD5E1')
      .stroke();

    // Circular KALVI40 Logo on top-left of header
    const logoAsset = parseCustomLogoBuffer(settings.custom_logo_data_url);
    if (logoAsset) {
      try {
        const cx = marginX + 26;
        const cy = 48;
        const radius = 24;
        if (logoAsset.isDefault) {
          doc.save();
          doc.circle(cx, cy, radius).clip();
          doc.image(logoAsset.buffer, cx - radius - 1.5, cy - radius - 1.5, {
            width: (radius + 1.5) * 2,
            height: (radius + 1.5) * 2,
          });
          doc.restore();
        } else {
          doc.image(logoAsset.buffer, marginX + 2, 24, {
            fit: [48, 48],
            align: 'center',
            valign: 'center',
          });
        }
      } catch {
        // Ignore broken image gracefully
      }
    }

    // Top Centered Header with KALVI40 branding + Legal Trust details
    doc
      .fillColor(deepBlue)
      .font('Helvetica-Bold')
      .fontSize(17)
      .text(brandTitle, marginX + 56, 18, {
        width: innerWidth - 112,
        align: 'center',
      });

    let headerY = 38;

    if (legalIssuer && legalIssuer.toLowerCase() !== brandTitle.toLowerCase()) {
      doc
        .fillColor(navy)
        .font('Helvetica-Bold')
        .fontSize(9.5)
        .text(legalIssuer, marginX + 56, headerY, {
          width: innerWidth - 112,
          align: 'center',
        });
      headerY += 12;
    }

    if (settings.registration_number?.trim()) {
      const regText = settings.registration_number.trim();
      const formattedReg = regText.startsWith('(') ? regText : `(${regText})`;
      doc
        .fillColor(slate700)
        .font('Helvetica-Bold')
        .fontSize(7.8)
        .text(formattedReg, marginX + 52, headerY, {
          width: innerWidth - 104,
          align: 'center',
        });
      headerY += 10.5;
    }

    if (settings.registered_address?.trim()) {
      doc
        .fillColor(slate700)
        .font('Helvetica-Bold')
        .fontSize(7.6)
        .text(settings.registered_address.trim(), marginX + 46, headerY, {
          width: innerWidth - 92,
          align: 'center',
        });
    }

    // Row 2: R. No. (left) | [ RECEIPT ] dark box (center) | Date (right)
    const row2Y = 86;
    const receiptNum = donation.receipt_number ?? 'PENDING';
    const receiptDateUpper = formatReceiptDateUpper(donation.paid_at ?? donation.created_at);

    // Left: R. No.
    doc.fillColor(navy).font('Helvetica-Bold').fontSize(9.5).text('R. No. :', marginX, row2Y + 3);
    doc
      .fillColor(inkBlue)
      .font('Courier-Bold')
      .fontSize(10.5)
      .text(receiptNum, marginX + 42, row2Y + 1);
    drawDottedLine(doc, marginX + 38, marginX + 166, row2Y + 14);

    // Center: Dark RECEIPT block
    const badgeW = 76;
    const badgeH = 17;
    const badgeX = (pageWidth - badgeW) / 2;
    doc.rect(badgeX, row2Y, badgeW, badgeH).fill(deepBlue);
    doc
      .fillColor('#FFFFFF')
      .font('Helvetica-Bold')
      .fontSize(10)
      .text('RECEIPT', badgeX, row2Y + 3.5, {
        width: badgeW,
        align: 'center',
        characterSpacing: 0.8,
      });

    // Right: Date
    const dateLabelX = pageWidth - marginX - 122;
    doc.fillColor(navy).font('Helvetica-Bold').fontSize(9.5).text('Date :', dateLabelX, row2Y + 3);
    doc
      .fillColor(inkBlue)
      .font('Courier-Bold')
      .fontSize(10.5)
      .text(receiptDateUpper, dateLabelX + 36, row2Y + 1);
    drawDottedLine(doc, dateLabelX + 32, pageWidth - marginX, row2Y + 14);

    // Body Lines matching classic physical receipt wording & dotted underlines
    const lineStartX = marginX;
    const lineEndX = pageWidth - marginX;
    const donorAddress = donation.donor.address?.trim() || '';
    const hasAddress = donorAddress.length > 0;

    let bodyY = hasAddress ? 116 : 122;
    const rowStep = hasAddress ? 26 : 31;

    // Line 1: Received with thanks from Mr./Mrs. [Donor Name] the sum of
    const donorDisplay = donation.donor.pan_number
      ? `${donation.donor.full_name}  (PAN: ${donation.donor.pan_number})`
      : donation.donor.full_name;

    doc
      .fillColor(navy)
      .font('Helvetica-Oblique')
      .fontSize(10.5)
      .text('Received with thanks from Mr./Mrs.', lineStartX, bodyY);

    const nameFieldStart = lineStartX + 180;
    const suffix1Width = 62;
    const nameFieldEnd = lineEndX - suffix1Width;
    doc
      .fillColor(inkBlue)
      .font('Helvetica-Bold')
      .fontSize(11)
      .text(donorDisplay, nameFieldStart + 6, bodyY - 1, {
        width: nameFieldEnd - nameFieldStart - 10,
        ellipsis: true,
      });
    drawDottedLine(doc, nameFieldStart, nameFieldEnd, bodyY + 12);

    doc
      .fillColor(navy)
      .font('Helvetica-Oblique')
      .fontSize(10.5)
      .text('the sum of', nameFieldEnd + 6, bodyY);

    // Line 2 (Optional): Address : [Donor Address] — ONLY shown when donor filled in address
    if (hasAddress) {
      bodyY += rowStep;
      doc
        .fillColor(navy)
        .font('Helvetica-Oblique')
        .fontSize(10)
        .text('Address :', lineStartX, bodyY);
      const addrStart = lineStartX + 50;
      drawDottedLine(doc, addrStart, lineEndX, bodyY + 12);
      doc
        .fillColor(inkBlue)
        .font('Helvetica-Bold')
        .fontSize(9.8)
        .text(donorAddress, addrStart + 6, bodyY - 0.5, {
          width: lineEndX - addrStart - 10,
          ellipsis: true,
        });
    }

    // Line 3: Rs. [Amount/-] (Rupees [Amount in Words] only)
    bodyY += rowStep;
    const amountStr = `${formatINR(donation.amount)}/-`;
    const wordsClean = numberToIndianWords(donation.amount)
      .replace(/^Rupees\s+/i, '')
      .replace(/\s+Only$/i, '');

    doc.fillColor(navy).font('Helvetica-BoldOblique').fontSize(10.5).text('Rs.', lineStartX, bodyY);
    const amtStart = lineStartX + 24;
    const amtEnd = lineStartX + 122;
    doc
      .fillColor(inkBlue)
      .font('Helvetica-Bold')
      .fontSize(11)
      .text(amountStr, amtStart + 6, bodyY - 1, { width: amtEnd - amtStart - 10 });
    drawDottedLine(doc, amtStart, amtEnd, bodyY + 12);

    doc
      .fillColor(navy)
      .font('Helvetica-Oblique')
      .fontSize(10.5)
      .text('(Rupees', amtEnd + 4, bodyY);

    const wordsStart = amtEnd + 48;
    const wordsEnd = lineEndX - 32;
    doc
      .fillColor(inkBlue)
      .font('Helvetica-Bold')
      .fontSize(10)
      .text(wordsClean, wordsStart + 6, bodyY - 0.5, {
        width: wordsEnd - wordsStart - 10,
        ellipsis: true,
      });
    drawDottedLine(doc, wordsStart, wordsEnd, bodyY + 12);

    doc
      .fillColor(navy)
      .font('Helvetica-Oblique')
      .fontSize(10.5)
      .text('only)', wordsEnd + 4, bodyY);

    // Line 4: towards Donation - KALVI40 (Purpose)
    bodyY += rowStep;
    const purposeText = `Donation - ${brandTitle} (${donation.purpose})`;
    doc
      .fillColor(navy)
      .font('Helvetica-Oblique')
      .fontSize(10.5)
      .text('towards', lineStartX, bodyY);
    const towardsStart = lineStartX + 46;
    drawDottedLine(doc, towardsStart, lineEndX, bodyY + 12);
    doc
      .fillColor(inkBlue)
      .font('Helvetica-Bold')
      .fontSize(10.5)
      .text(purposeText, towardsStart + 8, bodyY - 1, {
        width: lineEndX - towardsStart - 12,
        ellipsis: true,
      });

    // Line 5: by Online / UPI / Card : ... Dt. [DD-MM-YYYY]
    bodyY += rowStep;
    const methodLabel = donation.payment_method
      ? donation.payment_method.toUpperCase()
      : 'ONLINE';
    const paymentRef = `Online (${methodLabel}) · ${donation.razorpay_payment_id ?? donation.razorpay_order_id}`;
    const txNumericDate = formatNumericDate(donation.paid_at ?? donation.created_at);

    doc
      .fillColor(navy)
      .font('Helvetica-Oblique')
      .fontSize(10.5)
      .text('by Online / UPI / Card :', lineStartX, bodyY);

    const payStart = lineStartX + 126;
    const dtLabelX = lineEndX - 96;
    drawDottedLine(doc, payStart, dtLabelX - 6, bodyY + 12);
    doc
      .fillColor(inkBlue)
      .font('Helvetica-Bold')
      .fontSize(9.5)
      .text(paymentRef, payStart + 6, bodyY - 0.5, {
        width: dtLabelX - payStart - 14,
        ellipsis: true,
      });

    doc.fillColor(navy).font('Helvetica-BoldOblique').fontSize(10.5).text('Dt.', dtLabelX, bodyY);
    drawDottedLine(doc, dtLabelX + 20, lineEndX, bodyY + 12);
    doc
      .fillColor(inkBlue)
      .font('Courier-Bold')
      .fontSize(10)
      .text(txNumericDate, dtLabelX + 25, bodyY);

    // Bottom Section (3 columns matching physical receipt)
    const footerY = 264;

    // Bottom Left: Bold Rs. [Amount/-] underlined + donor email/mobile micro-reference
    doc
      .fillColor(navy)
      .font('Helvetica-BoldOblique')
      .fontSize(14)
      .text('Rs.', lineStartX, footerY + 24);

    doc
      .moveTo(lineStartX + 26, footerY + 40)
      .lineTo(lineStartX + 150, footerY + 40)
      .lineWidth(1)
      .strokeColor(navy)
      .stroke();

    doc
      .fillColor(inkBlue)
      .font('Helvetica-Bold')
      .fontSize(14)
      .text(amountStr, lineStartX + 32, footerY + 22);

    doc
      .fillColor(slate500)
      .font('Helvetica')
      .fontSize(7.2)
      .text(
        `Donor: ${donation.donor.mobile} · ${donation.donor.email}`,
        lineStartX,
        footerY + 50,
        { width: 175, ellipsis: true }
      );

    // Bottom Center: Rectangular Stamp Box
    const stampX = 212;
    const stampY = footerY + 8;
    const stampW = 178;
    const stampH = 54;

    doc
      .rect(stampX, stampY, stampW, stampH)
      .lineWidth(0.75)
      .strokeColor('#94A3B8')
      .stroke();

    if (settings.tax_exemption_verified && settings.tax_exemption_text?.trim()) {
      doc
        .fillColor(slate700)
        .font('Helvetica-Bold')
        .fontSize(7.2)
        .text(settings.tax_exemption_text.trim(), stampX + 7, stampY + 7, {
          width: stampW - 14,
          height: stampH - 12,
          lineGap: 1.5,
        });
    } else {
      doc
        .fillColor(deepBlue)
        .font('Helvetica-Bold')
        .fontSize(7.5)
        .text('VERIFIED DIGITAL RECEIPT', stampX + 8, stampY + 10, {
          width: stampW - 16,
          align: 'center',
        });
      doc
        .fillColor(slate500)
        .font('Courier')
        .fontSize(7)
        .text(`Order: ${donation.razorpay_order_id}`, stampX + 8, stampY + 24, {
          width: stampW - 16,
          align: 'center',
          ellipsis: true,
        });
      doc
        .fillColor('#15803D')
        .font('Helvetica-Bold')
        .fontSize(7.2)
        .text('STATUS: VERIFIED PAID', stampX + 8, stampY + 37, {
          width: stampW - 16,
          align: 'center',
        });
    }

    // Bottom Right: For <Legal Issuer Name> + Signature + Managing Trustee
    const sigX = pageWidth - marginX - 155;
    const signatoryOrg = legalIssuer || brandTitle;
    doc
      .fillColor(navy)
      .font('Helvetica-Bold')
      .fontSize(9.5)
      .text(`For ${signatoryOrg}`, sigX, footerY + 4, {
        width: 155,
        align: 'center',
      });

    if (settings.authorized_signatory_name?.trim()) {
      doc
        .fillColor(inkBlue)
        .font('Helvetica-Oblique')
        .fontSize(10.5)
        .text(settings.authorized_signatory_name.trim(), sigX, footerY + 26, {
          width: 155,
          align: 'center',
        });
    }

    doc
      .moveTo(sigX + 12, footerY + 45)
      .lineTo(sigX + 143, footerY + 45)
      .lineWidth(0.75)
      .strokeColor(slate500)
      .stroke();

    doc
      .fillColor(navy)
      .font('Helvetica-Bold')
      .fontSize(8.5)
      .text(
        settings.authorized_signatory_title?.trim() || 'Managing Trustee',
        sigX,
        footerY + 49,
        {
          width: 155,
          align: 'center',
        }
      );

    doc.end();
  });
}
