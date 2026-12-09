import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type {
  AdminUser,
  AdminUserPublic,
  DashboardStats,
  Donation,
  DonationWithDonor,
  Donor,
  DonorSummary,
  EmailStatus,
  PaymentWebhookEvent,
  PlatformSettings,
} from '../types.ts';

interface LocalDatabaseState {
  donors: Donor[];
  donations: Donation[];
  admin_users: AdminUser[];
  payment_webhook_events: PaymentWebhookEvent[];
  platform_settings: PlatformSettings;
  receipt_counter: number;
}

const DEFAULT_SETTINGS: PlatformSettings = {
  id: 'default',
  organization_name: 'KALVI 40',
  legal_issuer_name: 'BumbleB TRUST',
  registration_number: 'A Public Charitable Trust / Regn. No. 125 / 2019 BKIV',
  registered_address: 'No. 63, 2nd Main Road, Sankarapuram, Sithalapakkam, Chennai - 600126.',
  tax_exemption_verified: false,
  tax_exemption_text: '',
  authorized_signatory_name: '',
  authorized_signatory_title: 'Managing Trustee',
  support_email: '',
  support_phone: '',
  custom_logo_data_url: '',
  pan_field_mode: 'optional',
  pan_mandatory_above_amount: null,
  min_donation_amount: 10,
  max_donation_amount: 100000,
  impact_students_supported: '',
  impact_schools_reached: '',
  impact_volunteers_engaged: '',
  impact_educational_initiatives: '',
  updated_at: new Date().toISOString(),
};

const DATA_DIR = path.resolve(process.cwd(), '.data');
const DATA_FILE = path.join(DATA_DIR, 'kalvi40-db.json');
const SETTINGS_EXTRAS_FILE = path.join(DATA_DIR, 'kalvi40-settings-extras.json');

function readSettingsExtras(): { pan_mandatory_above_amount?: number | null } {
  try {
    if (!fs.existsSync(SETTINGS_EXTRAS_FILE)) return {};
    return JSON.parse(fs.readFileSync(SETTINGS_EXTRAS_FILE, 'utf8')) as {
      pan_mandatory_above_amount?: number | null;
    };
  } catch {
    return {};
  }
}

function writeSettingsExtras(extras: { pan_mandatory_above_amount?: number | null }): void {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(SETTINGS_EXTRAS_FILE, JSON.stringify(extras, null, 2), 'utf8');
  } catch {
    // Ignore disk write issues cleanly
  }
}

let supabaseClient: SupabaseClient | null | undefined;
let supabaseSchemaReady: boolean | null = null;
let supabaseSchemaCheckedAt = 0;

function getSupabaseConfig(): { url: string; key: string } | null {
  const url = (process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim();
  const key = (
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_SECRET_KEY ||
    ''
  ).trim();
  if (!url || !key) return null;
  return { url, key };
}

export function isSupabaseConfigured(): boolean {
  return Boolean(getSupabaseConfig());
}

function createSupabaseClientIfConfigured(): SupabaseClient | null {
  const cfg = getSupabaseConfig();
  if (!cfg) {
    supabaseClient = null;
    return null;
  }
  if (supabaseClient) return supabaseClient;
  supabaseClient = createClient(cfg.url, cfg.key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return supabaseClient;
}

async function getSupabase(): Promise<SupabaseClient | null> {
  const client = createSupabaseClientIfConfigured();
  if (!client) return null;
  if (supabaseSchemaReady === true) return client;

  const now = Date.now();
  if (supabaseSchemaReady === false && now - supabaseSchemaCheckedAt < 15_000) {
    return null;
  }

  supabaseSchemaCheckedAt = now;
  const { error } = await client.from('platform_settings').select('id').limit(1);
  if (error) {
    if (error.code === 'PGRST205' || error.code === '42P01') {
      console.warn(
        'Supabase connected, but schema tables are not created yet. Run supabase/schema.sql in Supabase SQL Editor. Using local preview store meanwhile.'
      );
      supabaseSchemaReady = false;
      return null;
    }
    console.warn('Supabase readiness check warning:', error.message);
    supabaseSchemaReady = false;
    return null;
  }

  supabaseSchemaReady = true;
  return client;
}

export async function getDatabaseMode(): Promise<'supabase' | 'local'> {
  const client = await getSupabase();
  return client ? 'supabase' : 'local';
}

function readLocalState(): LocalDatabaseState {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(DATA_FILE)) {
    const initial: LocalDatabaseState = {
      donors: [],
      donations: [],
      admin_users: [],
      payment_webhook_events: [],
      platform_settings: { ...DEFAULT_SETTINGS },
      receipt_counter: 0,
    };
    fs.writeFileSync(DATA_FILE, JSON.stringify(initial, null, 2), 'utf8');
    return initial;
  }
  const raw = fs.readFileSync(DATA_FILE, 'utf8');
  const parsed = JSON.parse(raw) as Partial<LocalDatabaseState>;
  const existingSettings = parsed.platform_settings;
  const mergedSettings: PlatformSettings = { ...DEFAULT_SETTINGS, ...(existingSettings ?? {}) };
  if (
    existingSettings &&
    existingSettings.legal_issuer_name === 'KALVI 40' &&
    !existingSettings.registration_number &&
    !existingSettings.registered_address
  ) {
    mergedSettings.legal_issuer_name = DEFAULT_SETTINGS.legal_issuer_name;
    mergedSettings.registration_number = DEFAULT_SETTINGS.registration_number;
    mergedSettings.registered_address = DEFAULT_SETTINGS.registered_address;
    mergedSettings.authorized_signatory_title = DEFAULT_SETTINGS.authorized_signatory_title;
  }
  return {
    donors: parsed.donors ?? [],
    donations: parsed.donations ?? [],
    admin_users: parsed.admin_users ?? [],
    payment_webhook_events: parsed.payment_webhook_events ?? [],
    platform_settings: mergedSettings,
    receipt_counter: parsed.receipt_counter ?? 0,
  };
}

function writeLocalState(state: LocalDatabaseState): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const tmpFile = `${DATA_FILE}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(state, null, 2), 'utf8');
  fs.renameSync(tmpFile, DATA_FILE);
}

function formatReceiptNumber(seq: number, date = new Date()): string {
  const year = date.getFullYear();
  return `KALVI40-${year}-${String(seq).padStart(5, '0')}`;
}

async function generateNextReceiptNumberSupabase(sb: SupabaseClient): Promise<string> {
  const year = new Date().getFullYear();
  const { data, error } = await sb
    .from('donations')
    .select('receipt_number')
    .or(`receipt_number.like.KALVI40-${year}-%,receipt_number.like.K40-${year}-%`);

  if (error) {
    throw new Error('Failed to generate receipt sequence', { cause: error });
  }
  let maxSeq = 0;
  const seqRegex = new RegExp(`^(?:KALVI40|K40)-${year}-(\\d+)$`);
  for (const row of data ?? []) {
    const numStr = row?.receipt_number ? String(row.receipt_number) : '';
    const match = seqRegex.exec(numStr);
    if (match) {
      const parsed = Number(match[1]);
      if (Number.isFinite(parsed) && parsed > maxSeq) {
        maxSeq = parsed;
      }
    }
  }
  return formatReceiptNumber(maxSeq + 1);
}

export async function getPlatformSettings(): Promise<PlatformSettings> {
  const sb = await getSupabase();
  if (!sb) {
    return readLocalState().platform_settings;
  }
  const { data, error } = await sb
    .from('platform_settings')
    .select('*')
    .eq('id', 'default')
    .maybeSingle();

  if (error) {
    console.error('Supabase getPlatformSettings error:', error);
    return { ...DEFAULT_SETTINGS };
  }
  const extras = readSettingsExtras();
  const resolvePanThreshold = (row: Record<string, unknown> | null | undefined): number | null => {
    if (row && 'pan_mandatory_above_amount' in row) {
      const val = row.pan_mandatory_above_amount;
      return val !== null && val !== undefined && Number(val) > 0 ? Number(val) : null;
    }
    const extraVal = extras.pan_mandatory_above_amount;
    return extraVal !== null && extraVal !== undefined && Number(extraVal) > 0
      ? Number(extraVal)
      : null;
  };

  if (!data) {
    const { pan_mandatory_above_amount: _omit, ...baseDefaults } = DEFAULT_SETTINGS;
    const { data: inserted, error: insErr } = await sb
      .from('platform_settings')
      .upsert(baseDefaults, { onConflict: 'id' })
      .select('*')
      .single();
    if (insErr || !inserted) return { ...DEFAULT_SETTINGS };
    return {
      ...DEFAULT_SETTINGS,
      ...inserted,
      pan_mandatory_above_amount: resolvePanThreshold(inserted as Record<string, unknown>),
      min_donation_amount: Number(inserted.min_donation_amount),
      max_donation_amount: Number(inserted.max_donation_amount),
    };
  }
  return {
    ...DEFAULT_SETTINGS,
    ...data,
    pan_mandatory_above_amount: resolvePanThreshold(data as Record<string, unknown>),
    min_donation_amount: Number(data.min_donation_amount),
    max_donation_amount: Number(data.max_donation_amount),
  };
}

export async function updatePlatformSettings(
  updates: Partial<Omit<PlatformSettings, 'id' | 'updated_at'>>
): Promise<PlatformSettings> {
  const updatedAt = new Date().toISOString();
  const sb = await getSupabase();
  if (!sb) {
    const state = readLocalState();
    state.platform_settings = {
      ...state.platform_settings,
      ...updates,
      id: 'default',
      updated_at: updatedAt,
    };
    writeLocalState(state);
    return state.platform_settings;
  }

  const current = await getPlatformSettings();
  const next: PlatformSettings = {
    ...current,
    ...updates,
    id: 'default',
    updated_at: updatedAt,
  };

  writeSettingsExtras({ pan_mandatory_above_amount: next.pan_mandatory_above_amount ?? null });

  const { data, error } = await sb
    .from('platform_settings')
    .upsert(next, { onConflict: 'id' })
    .select('*')
    .single();

  if (error) {
    // Graceful fallback if remote Supabase table has not added pan_mandatory_above_amount column yet
    const msg = `${error.code ?? ''} ${error.message ?? ''}`;
    if (
      error.code === 'PGRST204' ||
      error.code === '42703' ||
      msg.includes('pan_mandatory_above_amount')
    ) {
      const { pan_mandatory_above_amount: _omit, ...withoutThreshold } = next;
      const retry = await sb
        .from('platform_settings')
        .upsert(withoutThreshold, { onConflict: 'id' })
        .select('*')
        .single();
      if (retry.error || !retry.data) {
        throw new Error('Failed to save platform settings', { cause: retry.error });
      }
      return {
        ...next,
        ...retry.data,
        pan_mandatory_above_amount: next.pan_mandatory_above_amount ?? null,
        min_donation_amount: Number(retry.data.min_donation_amount),
        max_donation_amount: Number(retry.data.max_donation_amount),
      };
    }
    throw new Error('Failed to save platform settings', { cause: error });
  }
  if (!data) {
    throw new Error('Failed to save platform settings');
  }
  return {
    ...next,
    ...data,
    pan_mandatory_above_amount:
      'pan_mandatory_above_amount' in data
        ? data.pan_mandatory_above_amount !== null && data.pan_mandatory_above_amount !== undefined
          ? Number(data.pan_mandatory_above_amount)
          : null
        : next.pan_mandatory_above_amount ?? null,
    min_donation_amount: Number(data.min_donation_amount),
    max_donation_amount: Number(data.max_donation_amount),
  };
}

export async function upsertDonor(input: {
  full_name: string;
  mobile: string;
  email: string;
  pan_number: string | null;
  address: string | null;
}): Promise<Donor> {
  const email = input.email.trim().toLowerCase();
  const sb = await getSupabase();
  if (!sb) {
    const state = readLocalState();
    const existing = state.donors.find((d) => d.email.toLowerCase() === email);
    if (existing) {
      existing.full_name = input.full_name.trim();
      existing.mobile = input.mobile;
      existing.pan_number = input.pan_number ?? existing.pan_number;
      existing.address = input.address ?? existing.address;
      writeLocalState(state);
      return existing;
    }
    const created: Donor = {
      id: crypto.randomUUID(),
      full_name: input.full_name.trim(),
      mobile: input.mobile,
      email,
      pan_number: input.pan_number,
      address: input.address,
      created_at: new Date().toISOString(),
    };
    state.donors.push(created);
    writeLocalState(state);
    return created;
  }

  const { data, error } = await sb
    .from('donors')
    .upsert(
      {
        full_name: input.full_name.trim(),
        mobile: input.mobile,
        email,
        pan_number: input.pan_number,
        address: input.address,
      },
      { onConflict: 'email' }
    )
    .select('*')
    .single();
  if (error || !data) {
    throw new Error('Failed to save donor record', { cause: error });
  }
  return data as Donor;
}

export async function createPendingDonation(input: {
  donor_id: string;
  amount: number;
  currency: string;
  purpose: string;
  razorpay_order_id: string;
}): Promise<Donation> {
  const sb = await getSupabase();
  if (!sb) {
    const state = readLocalState();
    const donation: Donation = {
      id: crypto.randomUUID(),
      donor_id: input.donor_id,
      amount: input.amount,
      currency: input.currency,
      purpose: input.purpose,
      razorpay_order_id: input.razorpay_order_id,
      razorpay_payment_id: null,
      payment_method: null,
      payment_status: 'pending',
      failure_reason: null,
      receipt_number: null,
      receipt_status: 'pending',
      receipt_url: null,
      receipt_token: null,
      email_status: 'pending',
      email_attempts: 0,
      last_email_error: null,
      email_sent_at: null,
      paid_at: null,
      created_at: new Date().toISOString(),
    };
    state.donations.push(donation);
    writeLocalState(state);
    return donation;
  }

  const { data, error } = await sb
    .from('donations')
    .insert({
      donor_id: input.donor_id,
      amount: input.amount,
      currency: input.currency,
      purpose: input.purpose,
      razorpay_order_id: input.razorpay_order_id,
      payment_status: 'pending',
      receipt_status: 'pending',
      email_status: 'pending',
    })
    .select('*')
    .single();
  if (error || !data) {
    throw new Error('Failed to create donation record', { cause: error });
  }
  return { ...data, amount: Number(data.amount) } as Donation;
}

export async function getDonationWithDonorByOrderId(
  orderId: string
): Promise<DonationWithDonor | null> {
  const sb = await getSupabase();
  if (!sb) {
    const state = readLocalState();
    const donation = state.donations.find((d) => d.razorpay_order_id === orderId);
    if (!donation) return null;
    const donor = state.donors.find((u) => u.id === donation.donor_id);
    if (!donor) return null;
    return { ...donation, donor };
  }

  const { data, error } = await sb
    .from('donations')
    .select('*, donor:donors(*)')
    .eq('razorpay_order_id', orderId)
    .maybeSingle();
  if (error || !data) return null;
  return {
    ...(data as unknown as DonationWithDonor),
    amount: Number(data.amount),
  };
}

export async function getDonationWithDonorById(id: string): Promise<DonationWithDonor | null> {
  const sb = await getSupabase();
  if (!sb) {
    const state = readLocalState();
    const donation = state.donations.find((d) => d.id === id);
    if (!donation) return null;
    const donor = state.donors.find((u) => u.id === donation.donor_id);
    if (!donor) return null;
    return { ...donation, donor };
  }

  const { data, error } = await sb
    .from('donations')
    .select('*, donor:donors(*)')
    .eq('id', id)
    .maybeSingle();
  if (error || !data) return null;
  return {
    ...(data as unknown as DonationWithDonor),
    amount: Number(data.amount),
  };
}

export async function getDonationWithDonorByReceiptNumber(
  receiptNumber: string
): Promise<DonationWithDonor | null> {
  const sb = await getSupabase();
  if (!sb) {
    const state = readLocalState();
    const donation = state.donations.find((d) => d.receipt_number === receiptNumber);
    if (!donation) return null;
    const donor = state.donors.find((u) => u.id === donation.donor_id);
    if (!donor) return null;
    return { ...donation, donor };
  }

  const { data, error } = await sb
    .from('donations')
    .select('*, donor:donors(*)')
    .eq('receipt_number', receiptNumber)
    .maybeSingle();
  if (error || !data) return null;
  return {
    ...(data as unknown as DonationWithDonor),
    amount: Number(data.amount),
  };
}

export async function markDonationPaidIdempotent(params: {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  payment_method: string | null;
  paid_at?: string;
}): Promise<{ record: DonationWithDonor; newlyPaid: boolean }> {
  const existing = await getDonationWithDonorByOrderId(params.razorpay_order_id);
  if (!existing) {
    throw new Error('Donation order not found');
  }

  if (existing.payment_status === 'paid' && existing.receipt_number) {
    return { record: existing, newlyPaid: false };
  }

  const paidAt = existing.paid_at ?? params.paid_at ?? new Date().toISOString();
  const receiptToken = existing.receipt_token ?? crypto.randomBytes(24).toString('hex');

  const sb = await getSupabase();
  if (!sb) {
    const state = readLocalState();
    const idx = state.donations.findIndex((d) => d.id === existing.id);
    if (idx === -1) throw new Error('Donation not found');
    const current = state.donations[idx];
    if (current.payment_status === 'paid' && current.receipt_number) {
      const donor = state.donors.find((u) => u.id === current.donor_id)!;
      return { record: { ...current, donor }, newlyPaid: false };
    }
    state.receipt_counter += 1;
    const receiptNumber = current.receipt_number ?? formatReceiptNumber(state.receipt_counter);
    const updated: Donation = {
      ...current,
      razorpay_payment_id: params.razorpay_payment_id,
      payment_method: params.payment_method ?? current.payment_method,
      payment_status: 'paid',
      failure_reason: null,
      receipt_number: receiptNumber,
      receipt_status: 'generated',
      receipt_url: `/api/receipts/${encodeURIComponent(receiptNumber)}/pdf`,
      receipt_token: receiptToken,
      paid_at: paidAt,
    };
    state.donations[idx] = updated;
    writeLocalState(state);
    const donor = state.donors.find((u) => u.id === updated.donor_id)!;
    return { record: { ...updated, donor }, newlyPaid: true };
  }

  const receiptNumber = existing.receipt_number ?? (await generateNextReceiptNumberSupabase(sb));
  const receiptUrl = `/api/receipts/${encodeURIComponent(receiptNumber)}/pdf`;

  const { data, error } = await sb
    .from('donations')
    .update({
      razorpay_payment_id: params.razorpay_payment_id,
      payment_method: params.payment_method ?? existing.payment_method,
      payment_status: 'paid',
      failure_reason: null,
      receipt_number: receiptNumber,
      receipt_status: 'generated',
      receipt_url: receiptUrl,
      receipt_token: receiptToken,
      paid_at: paidAt,
    })
    .eq('id', existing.id)
    .neq('payment_status', 'paid')
    .select('*, donor:donors(*)')
    .maybeSingle();

  if (error) {
    throw new Error('Failed to mark donation paid', { cause: error });
  }
  if (!data) {
    const refreshed = await getDonationWithDonorByOrderId(params.razorpay_order_id);
    if (!refreshed) throw new Error('Donation record disappeared');
    return { record: refreshed, newlyPaid: false };
  }
  return {
    record: {
      ...(data as unknown as DonationWithDonor),
      amount: Number(data.amount),
    },
    newlyPaid: true,
  };
}

export async function markDonationFailedIfPending(params: {
  razorpay_order_id: string;
  razorpay_payment_id?: string | null;
  failure_reason: string;
}): Promise<DonationWithDonor | null> {
  const existing = await getDonationWithDonorByOrderId(params.razorpay_order_id);
  if (!existing || existing.payment_status === 'paid') {
    return existing;
  }

  const sb = await getSupabase();
  if (!sb) {
    const state = readLocalState();
    const idx = state.donations.findIndex((d) => d.id === existing.id);
    if (idx === -1) return existing;
    if (state.donations[idx].payment_status === 'paid') {
      return { ...state.donations[idx], donor: existing.donor };
    }
    state.donations[idx] = {
      ...state.donations[idx],
      razorpay_payment_id: params.razorpay_payment_id ?? state.donations[idx].razorpay_payment_id,
      payment_status: 'failed',
      failure_reason: params.failure_reason.slice(0, 300),
    };
    writeLocalState(state);
    return { ...state.donations[idx], donor: existing.donor };
  }

  const { data, error } = await sb
    .from('donations')
    .update({
      razorpay_payment_id: params.razorpay_payment_id ?? existing.razorpay_payment_id,
      payment_status: 'failed',
      failure_reason: params.failure_reason.slice(0, 300),
    })
    .eq('id', existing.id)
    .eq('payment_status', 'pending')
    .select('*, donor:donors(*)')
    .maybeSingle();

  if (error || !data) return existing;
  return {
    ...(data as unknown as DonationWithDonor),
    amount: Number(data.amount),
  };
}

export async function updateDonationEmailStatus(params: {
  donation_id: string;
  email_status: EmailStatus;
  last_email_error: string | null;
  email_sent_at?: string | null;
}): Promise<DonationWithDonor | null> {
  const existing = await getDonationWithDonorById(params.donation_id);
  if (!existing) return null;
  const attempts = existing.email_attempts + 1;

  const sb = await getSupabase();
  if (!sb) {
    const state = readLocalState();
    const idx = state.donations.findIndex((d) => d.id === params.donation_id);
    if (idx === -1) return null;
    state.donations[idx] = {
      ...state.donations[idx],
      email_status: params.email_status,
      email_attempts: attempts,
      last_email_error: params.last_email_error,
      email_sent_at: params.email_sent_at ?? state.donations[idx].email_sent_at,
    };
    writeLocalState(state);
    return { ...state.donations[idx], donor: existing.donor };
  }

  const { data, error } = await sb
    .from('donations')
    .update({
      email_status: params.email_status,
      email_attempts: attempts,
      last_email_error: params.last_email_error,
      email_sent_at: params.email_sent_at ?? existing.email_sent_at,
    })
    .eq('id', params.donation_id)
    .select('*, donor:donors(*)')
    .single();
  if (error || !data) return existing;
  return {
    ...(data as unknown as DonationWithDonor),
    amount: Number(data.amount),
  };
}

export async function claimWebhookEventIdempotent(params: {
  event_id: string;
  event_type: string;
  razorpay_order_id: string | null;
  razorpay_payment_id: string | null;
}): Promise<{ alreadyProcessed: boolean }> {
  const sb = await getSupabase();
  if (!sb) {
    const state = readLocalState();
    const existing = state.payment_webhook_events.find((e) => e.event_id === params.event_id);
    if (existing) {
      return { alreadyProcessed: true };
    }
    state.payment_webhook_events.push({
      id: crypto.randomUUID(),
      event_id: params.event_id,
      event_type: params.event_type,
      razorpay_order_id: params.razorpay_order_id,
      razorpay_payment_id: params.razorpay_payment_id,
      processed_at: new Date().toISOString(),
      processing_status: 'processed',
    });
    writeLocalState(state);
    return { alreadyProcessed: false };
  }

  const { error } = await sb.from('payment_webhook_events').insert({
    event_id: params.event_id,
    event_type: params.event_type,
    razorpay_order_id: params.razorpay_order_id,
    razorpay_payment_id: params.razorpay_payment_id,
    processing_status: 'processed',
  });

  if (error) {
    if (error.code === '23505') {
      return { alreadyProcessed: true };
    }
    throw new Error('Failed to record webhook event', { cause: error });
  }
  return { alreadyProcessed: false };
}

export async function updateWebhookEventStatus(
  eventId: string,
  status: PaymentWebhookEvent['processing_status']
): Promise<void> {
  const sb = await getSupabase();
  if (!sb) {
    const state = readLocalState();
    const row = state.payment_webhook_events.find((e) => e.event_id === eventId);
    if (row) {
      row.processing_status = status;
      writeLocalState(state);
    }
    return;
  }
  await sb
    .from('payment_webhook_events')
    .update({ processing_status: status })
    .eq('event_id', eventId);
}

export async function listDonationsForAdmin(filters: {
  search?: string;
  status?: string;
  emailStatus?: string;
  fromDate?: string;
  toDate?: string;
}): Promise<DonationWithDonor[]> {
  let list: DonationWithDonor[];
  const sb = await getSupabase();
  if (!sb) {
    const state = readLocalState();
    const donorMap = new Map(state.donors.map((d) => [d.id, d]));
    list = state.donations
      .map((donation) => ({
        ...donation,
        donor: donorMap.get(donation.donor_id)!,
      }))
      .filter((item) => Boolean(item.donor))
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  } else {
    const { data, error } = await sb
      .from('donations')
      .select('*, donor:donors(*)')
      .order('created_at', { ascending: false })
      .limit(1000);
    if (error) {
      throw new Error('Failed to load donations', { cause: error });
    }
    list = (data ?? []).map((row) => ({
      ...(row as unknown as DonationWithDonor),
      amount: Number(row.amount),
    }));
  }

  const q = (filters.search ?? '').trim().toLowerCase();
  const status = filters.status && filters.status !== 'all' ? filters.status : null;
  const emailStatus =
    filters.emailStatus && filters.emailStatus !== 'all' ? filters.emailStatus : null;
  const fromMs = filters.fromDate ? new Date(`${filters.fromDate}T00:00:00.000Z`).getTime() : null;
  const toMs = filters.toDate ? new Date(`${filters.toDate}T23:59:59.999Z`).getTime() : null;

  return list.filter((item) => {
    if (status && item.payment_status !== status) return false;
    if (emailStatus === 'unsent') {
      if (item.payment_status !== 'paid' || item.email_status === 'sent') return false;
    } else if (emailStatus === 'failed') {
      if (item.payment_status !== 'paid' || item.email_status !== 'failed') return false;
    } else if (emailStatus === 'sent') {
      if (item.email_status !== 'sent') return false;
    }
    const createdMs = new Date(item.created_at).getTime();
    if (fromMs !== null && Number.isFinite(fromMs) && createdMs < fromMs) return false;
    if (toMs !== null && Number.isFinite(toMs) && createdMs > toMs) return false;
    if (q) {
      const hay = [
        item.receipt_number ?? '',
        item.razorpay_order_id,
        item.razorpay_payment_id ?? '',
        item.purpose,
        item.donor.full_name,
        item.donor.email,
        item.donor.mobile,
        item.donor.pan_number ?? '',
        item.donor.address ?? '',
      ]
        .join(' ')
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

export async function getDashboardStats(): Promise<DashboardStats> {
  const all = await listDonationsForAdmin({});
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();

  let totalDonationsAmount = 0;
  let totalSuccessfulTransactions = 0;
  let todaysDonationsAmount = 0;
  let todaysDonationsCount = 0;
  let pendingPaymentsCount = 0;
  let failedPaymentsCount = 0;
  let unsentEmailsCount = 0;
  const paidDonorIds = new Set<string>();

  for (const d of all) {
    if (d.payment_status === 'paid') {
      totalDonationsAmount += d.amount;
      totalSuccessfulTransactions += 1;
      paidDonorIds.add(d.donor_id);
      if (d.email_status !== 'sent') {
        unsentEmailsCount += 1;
      }
      const paidTs = new Date(d.paid_at ?? d.created_at).getTime();
      if (paidTs >= startOfToday) {
        todaysDonationsAmount += d.amount;
        todaysDonationsCount += 1;
      }
    } else if (d.payment_status === 'pending') {
      pendingPaymentsCount += 1;
    } else if (d.payment_status === 'failed') {
      failedPaymentsCount += 1;
    }
  }

  return {
    totalDonationsAmount,
    totalSuccessfulTransactions,
    totalDonors: paidDonorIds.size,
    todaysDonationsAmount,
    todaysDonationsCount,
    pendingPaymentsCount,
    failedPaymentsCount,
    unsentEmailsCount,
  };
}

export async function getAdminUserByEmail(email: string): Promise<AdminUser | null> {
  const normalized = email.trim().toLowerCase();
  const sb = await getSupabase();
  if (!sb) {
    return readLocalState().admin_users.find((u) => u.email.toLowerCase() === normalized) ?? null;
  }
  const { data, error } = await sb
    .from('admin_users')
    .select('*')
    .eq('email', normalized)
    .maybeSingle();
  if (error || !data) return null;
  return data as AdminUser;
}

export async function hasAnyAdminUser(): Promise<boolean> {
  const sb = await getSupabase();
  if (!sb) {
    return readLocalState().admin_users.length > 0;
  }
  const { count, error } = await sb
    .from('admin_users')
    .select('id', { count: 'exact', head: true });
  if (error) return false;
  return (count ?? 0) > 0;
}

export async function createFirstAdminUser(params: {
  email: string;
  password_hash: string;
}): Promise<AdminUser> {
  const normalized = params.email.trim().toLowerCase();
  const sb = await getSupabase();
  if (!sb) {
    const state = readLocalState();
    if (state.admin_users.length > 0) {
      throw new Error('Admin account has already been claimed.');
    }
    const admin: AdminUser = {
      id: crypto.randomUUID(),
      email: normalized,
      role: 'super_admin',
      password_hash: params.password_hash,
      created_at: new Date().toISOString(),
    };
    state.admin_users.push(admin);
    writeLocalState(state);
    return admin;
  }

  const alreadyExists = await hasAnyAdminUser();
  if (alreadyExists) {
    throw new Error('Admin account has already been claimed.');
  }

  const { data, error } = await sb
    .from('admin_users')
    .insert({
      email: normalized,
      role: 'super_admin',
      password_hash: params.password_hash,
    })
    .select('*')
    .single();
  if (error || !data) {
    throw new Error('Failed to create admin user', { cause: error });
  }
  return data as AdminUser;
}

export async function listWebhookEvents(limit = 50): Promise<PaymentWebhookEvent[]> {
  const sb = await getSupabase();
  if (!sb) {
    return readLocalState().payment_webhook_events.slice(-limit).reverse();
  }
  const { data, error } = await sb
    .from('payment_webhook_events')
    .select('*')
    .order('processed_at', { ascending: false })
    .limit(limit);
  if (error || !data) return [];
  return data as PaymentWebhookEvent[];
}

export async function listDonorsWithSummary(): Promise<DonorSummary[]> {
  const sb = await getSupabase();
  let donors: Donor[] = [];
  let donations: Donation[] = [];

  if (!sb) {
    const state = readLocalState();
    donors = [...state.donors].sort(
      (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    );
    donations = state.donations;
  } else {
    const [donorRes, donRes] = await Promise.all([
      sb.from('donors').select('*').order('created_at', { ascending: false }).limit(1000),
      sb
        .from('donations')
        .select('id, donor_id, amount, payment_status, paid_at, created_at')
        .limit(2000),
    ]);
    if (donorRes.error) {
      throw new Error('Failed to load donors', { cause: donorRes.error });
    }
    donors = (donorRes.data ?? []) as Donor[];
    donations = (donRes.data ?? []) as Donation[];
  }

  const statsMap = new Map<
    string,
    {
      total_donated_amount: number;
      paid_donations_count: number;
      total_attempts_count: number;
      last_donation_at: string | null;
    }
  >();

  for (const d of donations) {
    const cur = statsMap.get(d.donor_id) ?? {
      total_donated_amount: 0,
      paid_donations_count: 0,
      total_attempts_count: 0,
      last_donation_at: null,
    };
    cur.total_attempts_count += 1;
    if (d.payment_status === 'paid') {
      cur.total_donated_amount += Number(d.amount);
      cur.paid_donations_count += 1;
    }
    const ts = d.paid_at ?? d.created_at;
    if (!cur.last_donation_at || new Date(ts).getTime() > new Date(cur.last_donation_at).getTime()) {
      cur.last_donation_at = ts;
    }
    statsMap.set(d.donor_id, cur);
  }

  return donors.map((donor) => {
    const s = statsMap.get(donor.id);
    return {
      ...donor,
      total_donated_amount: s?.total_donated_amount ?? 0,
      paid_donations_count: s?.paid_donations_count ?? 0,
      total_attempts_count: s?.total_attempts_count ?? 0,
      last_donation_at: s?.last_donation_at ?? null,
    };
  });
}

export async function updateDonorById(
  donorId: string,
  updates: {
    full_name: string;
    mobile: string;
    email: string;
    pan_number: string | null;
    address: string | null;
  }
): Promise<Donor | null> {
  const email = updates.email.trim().toLowerCase();
  const sb = await getSupabase();
  if (!sb) {
    const state = readLocalState();
    const idx = state.donors.findIndex((d) => d.id === donorId);
    if (idx === -1) return null;
    const conflict = state.donors.find((d) => d.email.toLowerCase() === email && d.id !== donorId);
    if (conflict) {
      throw new Error('Another donor already uses this email address.');
    }
    state.donors[idx] = {
      ...state.donors[idx],
      full_name: updates.full_name.trim(),
      mobile: updates.mobile,
      email,
      pan_number: updates.pan_number,
      address: updates.address,
    };
    writeLocalState(state);
    return state.donors[idx];
  }

  const { data, error } = await sb
    .from('donors')
    .update({
      full_name: updates.full_name.trim(),
      mobile: updates.mobile,
      email,
      pan_number: updates.pan_number,
      address: updates.address,
    })
    .eq('id', donorId)
    .select('*')
    .maybeSingle();

  if (error) {
    if (error.code === '23505') {
      throw new Error('Another donor already uses this email address.');
    }
    throw new Error('Failed to update donor details', { cause: error });
  }
  return (data as Donor | null) ?? null;
}

export async function updateDonationPurposeById(
  donationId: string,
  purpose: string
): Promise<boolean> {
  const cleanPurpose = purpose.trim();
  const sb = await getSupabase();
  if (!sb) {
    const state = readLocalState();
    const idx = state.donations.findIndex((d) => d.id === donationId);
    if (idx === -1) return false;
    state.donations[idx] = {
      ...state.donations[idx],
      purpose: cleanPurpose,
    };
    writeLocalState(state);
    return true;
  }

  const { error } = await sb
    .from('donations')
    .update({ purpose: cleanPurpose })
    .eq('id', donationId);
  if (error) {
    throw new Error('Failed to update donation purpose', { cause: error });
  }
  return true;
}

export async function listAdminUsers(): Promise<AdminUserPublic[]> {
  const sb = await getSupabase();
  if (!sb) {
    return readLocalState().admin_users.map(({ password_hash: _p, ...rest }) => rest);
  }
  const { data, error } = await sb
    .from('admin_users')
    .select('id, email, role, created_at')
    .order('created_at', { ascending: false });
  if (error || !data) return [];
  return data as AdminUserPublic[];
}

export async function createAdminUser(params: {
  email: string;
  role: 'super_admin' | 'admin';
  password_hash: string;
}): Promise<AdminUserPublic> {
  const normalized = params.email.trim().toLowerCase();
  const sb = await getSupabase();
  if (!sb) {
    const state = readLocalState();
    if (state.admin_users.some((u) => u.email.toLowerCase() === normalized)) {
      throw new Error('An admin user with this email already exists.');
    }
    const admin: AdminUser = {
      id: crypto.randomUUID(),
      email: normalized,
      role: params.role,
      password_hash: params.password_hash,
      created_at: new Date().toISOString(),
    };
    state.admin_users.push(admin);
    writeLocalState(state);
    const { password_hash: _p, ...pub } = admin;
    return pub;
  }

  const { data, error } = await sb
    .from('admin_users')
    .insert({
      email: normalized,
      role: params.role,
      password_hash: params.password_hash,
    })
    .select('id, email, role, created_at')
    .single();
  if (error || !data) {
    if (error?.code === '23505') {
      throw new Error('An admin user with this email already exists.');
    }
    throw new Error('Failed to create admin user', { cause: error });
  }
  return data as AdminUserPublic;
}

export async function deleteAdminUserById(adminId: string): Promise<boolean> {
  const sb = await getSupabase();
  if (!sb) {
    const state = readLocalState();
    const idx = state.admin_users.findIndex((u) => u.id === adminId);
    if (idx === -1) return false;
    state.admin_users.splice(idx, 1);
    writeLocalState(state);
    return true;
  }
  const { error } = await sb.from('admin_users').delete().eq('id', adminId);
  if (error) {
    throw new Error('Failed to remove admin user', { cause: error });
  }
  return true;
}
