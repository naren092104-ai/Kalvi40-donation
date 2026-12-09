import type { DonationFormInput, PanFieldMode } from '../types.ts';

export const DONATION_PURPOSES = [
  'General Education Fund',
  'Student Learning Kits & Books',
  'School Infrastructure Support',
  'Volunteer & Mentorship Programs',
  'Digital Literacy Labs',
] as const;

export const SUGGESTED_AMOUNTS = [100, 500, 1000, 2500, 5000] as const;

export function normalizeMobile(input: string): string {
  const digits = input.replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) {
    return digits.slice(2);
  }
  if (digits.length === 11 && digits.startsWith('0')) {
    return digits.slice(1);
  }
  return digits;
}

export function isValidMobile(input: string): boolean {
  const normalized = normalizeMobile(input);
  return /^[6-9]\d{9}$/.test(normalized);
}

export function isValidEmail(input: string): boolean {
  const trimmed = input.trim();
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(trimmed) && trimmed.length <= 254;
}

export function normalizePan(input: string): string {
  return input.trim().toUpperCase();
}

export function isValidPan(input: string): boolean {
  return /^[A-Z]{5}[0-9]{4}[A-Z]{1}$/.test(normalizePan(input));
}

export function validateDonationInput(
  input: DonationFormInput,
  options: {
    minAmount: number;
    maxAmount: number;
    panMode: PanFieldMode;
    panMandatoryAboveAmount?: number | null;
  }
): Record<string, string> {
  const errors: Record<string, string> = {};

  const name = (input.fullName || '').trim();
  if (name.length < 2 || name.length > 120) {
    errors.fullName = 'Please enter the donor full name (2–120 characters).';
  }

  if (!isValidMobile(input.mobile || '')) {
    errors.mobile = 'Please enter a valid 10-digit Indian mobile number.';
  }

  if (!isValidEmail(input.email || '')) {
    errors.email = 'Please enter a valid email address for receipt delivery.';
  }

  const amount = Number(input.amount);
  if (!Number.isFinite(amount) || amount < options.minAmount || amount > options.maxAmount) {
    errors.amount = `Donation amount must be between ₹${formatINR(options.minAmount)} and ₹${formatINR(options.maxAmount)}.`;
  }

  const panThreshold =
    options.panMandatoryAboveAmount !== null &&
    options.panMandatoryAboveAmount !== undefined &&
    Number(options.panMandatoryAboveAmount) > 0
      ? Number(options.panMandatoryAboveAmount)
      : null;
  const isPanRequiredByAmount =
    panThreshold !== null && Number.isFinite(amount) && amount > panThreshold;
  const effectivePanRequired =
    panThreshold !== null ? isPanRequiredByAmount : options.panMode === 'required';
  const showPanField = options.panMode !== 'hidden' || isPanRequiredByAmount;

  const pan = normalizePan(input.panNumber || '');
  if (effectivePanRequired && !pan) {
    errors.panNumber = isPanRequiredByAmount
      ? `PAN number is mandatory for donations above ₹${formatINR(panThreshold!)}.`
      : 'PAN number is required.';
  } else if (pan && showPanField && !isValidPan(pan)) {
    errors.panNumber = 'Invalid PAN format (expected e.g. ABCDE1234F).';
  }

  if (!input.purpose || !input.purpose.trim()) {
    errors.purpose = 'Please select a donation purpose.';
  }

  const addr = (input.address || '').trim();
  if (!addr) {
    errors.address = 'Please enter your complete address for the official receipt.';
  } else if (addr.length < 5) {
    errors.address = 'Please enter a valid complete address (at least 5 characters).';
  } else if (addr.length > 350) {
    errors.address = 'Address cannot exceed 350 characters.';
  }

  if (!input.consentAccepted) {
    errors.consentAccepted = 'Please agree to the Terms & Conditions and Privacy Policy.';
  }

  return errors;
}

export function formatINR(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    maximumFractionDigits: 2,
  }).format(amount);
}

export function formatINRCurrency(amount: number): string {
  return `₹${new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: amount % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(amount)}`;
}

const ONES = [
  '',
  'One',
  'Two',
  'Three',
  'Four',
  'Five',
  'Six',
  'Seven',
  'Eight',
  'Nine',
  'Ten',
  'Eleven',
  'Twelve',
  'Thirteen',
  'Fourteen',
  'Fifteen',
  'Sixteen',
  'Seventeen',
  'Eighteen',
  'Nineteen',
];

const TENS = [
  '',
  '',
  'Twenty',
  'Thirty',
  'Forty',
  'Fifty',
  'Sixty',
  'Seventy',
  'Eighty',
  'Ninety',
];

function twoDigitsToWords(n: number): string {
  if (n < 20) return ONES[n];
  const ten = Math.floor(n / 10);
  const one = n % 10;
  return `${TENS[ten]}${one ? ' ' + ONES[one] : ''}`.trim();
}

function threeDigitsToWords(n: number): string {
  const hundred = Math.floor(n / 100);
  const rem = n % 100;
  const parts: string[] = [];
  if (hundred > 0) parts.push(`${ONES[hundred]} Hundred`);
  if (rem > 0) parts.push(twoDigitsToWords(rem));
  return parts.join(' ');
}

export function numberToIndianWords(amount: number): string {
  if (!Number.isFinite(amount) || amount <= 0) return 'Rupees Zero Only';

  const whole = Math.floor(amount);
  const paise = Math.round((amount - whole) * 100);

  let n = whole;
  const crore = Math.floor(n / 10000000);
  n %= 10000000;
  const lakh = Math.floor(n / 100000);
  n %= 100000;
  const thousand = Math.floor(n / 1000);
  n %= 1000;
  const rest = n;

  const chunks: string[] = [];
  if (crore > 0) chunks.push(`${threeDigitsToWords(crore)} Crore`);
  if (lakh > 0) chunks.push(`${twoDigitsToWords(lakh)} Lakh`);
  if (thousand > 0) chunks.push(`${twoDigitsToWords(thousand)} Thousand`);
  if (rest > 0) chunks.push(threeDigitsToWords(rest));

  let result = `Rupees ${chunks.join(' ') || 'Zero'}`;
  if (paise > 0) {
    result += ` and Paise ${twoDigitsToWords(paise)}`;
  }
  return `${result} Only`;
}

export function sanitizeCsvCell(value: string | number | null | undefined): string {
  const raw = value === null || value === undefined ? '' : String(value);
  const neutralized = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${neutralized.replace(/"/g, '""')}"`;
}
