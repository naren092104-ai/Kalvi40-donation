-- KALVI 40 Online Donation Platform — Supabase PostgreSQL Schema
-- Run this script in your Supabase Project SQL Editor.

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. Donors Table
CREATE TABLE IF NOT EXISTS public.donors (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name TEXT NOT NULL,
  mobile TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  pan_number TEXT,
  address TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_donors_email ON public.donors (email);
CREATE INDEX IF NOT EXISTS idx_donors_mobile ON public.donors (mobile);
CREATE INDEX IF NOT EXISTS idx_donors_created_at ON public.donors (created_at DESC);

-- 2. Donations Table
CREATE TABLE IF NOT EXISTS public.donations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  donor_id UUID NOT NULL REFERENCES public.donors(id) ON DELETE RESTRICT,
  amount NUMERIC(12, 2) NOT NULL CHECK (amount >= 1),
  currency TEXT NOT NULL DEFAULT 'INR',
  purpose TEXT NOT NULL,
  razorpay_order_id TEXT NOT NULL UNIQUE,
  razorpay_payment_id TEXT UNIQUE,
  payment_method TEXT,
  payment_status TEXT NOT NULL DEFAULT 'pending' CHECK (payment_status IN ('pending', 'paid', 'failed')),
  failure_reason TEXT,
  receipt_number TEXT UNIQUE,
  receipt_status TEXT NOT NULL DEFAULT 'pending' CHECK (receipt_status IN ('pending', 'generated', 'failed')),
  receipt_url TEXT,
  receipt_token TEXT,
  email_status TEXT NOT NULL DEFAULT 'pending' CHECK (email_status IN ('pending', 'sent', 'failed')),
  email_attempts INTEGER NOT NULL DEFAULT 0,
  last_email_error TEXT,
  email_sent_at TIMESTAMPTZ,
  paid_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_donations_donor_id ON public.donations (donor_id);
CREATE INDEX IF NOT EXISTS idx_donations_payment_status ON public.donations (payment_status);
CREATE INDEX IF NOT EXISTS idx_donations_created_at ON public.donations (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_donations_receipt_number ON public.donations (receipt_number);
CREATE INDEX IF NOT EXISTS idx_donations_razorpay_order_id ON public.donations (razorpay_order_id);

-- 3. Admin Users Table
CREATE TABLE IF NOT EXISTS public.admin_users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT NOT NULL UNIQUE,
  role TEXT NOT NULL DEFAULT 'admin' CHECK (role IN ('super_admin', 'admin')),
  password_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. Payment Webhook Events Table (Idempotency & Audit)
CREATE TABLE IF NOT EXISTS public.payment_webhook_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id TEXT NOT NULL UNIQUE,
  event_type TEXT NOT NULL,
  razorpay_order_id TEXT,
  razorpay_payment_id TEXT,
  processed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  processing_status TEXT NOT NULL CHECK (processing_status IN ('processed', 'duplicate_ignored', 'ignored', 'failed'))
);

CREATE INDEX IF NOT EXISTS idx_webhook_events_event_id ON public.payment_webhook_events (event_id);

-- 5. Platform Settings Table (Singleton configuration managed by Admin)
CREATE TABLE IF NOT EXISTS public.platform_settings (
  id TEXT PRIMARY KEY DEFAULT 'default',
  organization_name TEXT NOT NULL DEFAULT 'KALVI 40',
  legal_issuer_name TEXT NOT NULL DEFAULT 'BumbleB TRUST',
  registration_number TEXT NOT NULL DEFAULT 'A Public Charitable Trust / Regn. No. 125 / 2019 BKIV',
  registered_address TEXT NOT NULL DEFAULT 'No. 63, 2nd Main Road, Sankarapuram, Sithalapakkam, Chennai - 600126.',
  tax_exemption_verified BOOLEAN NOT NULL DEFAULT FALSE,
  tax_exemption_text TEXT NOT NULL DEFAULT '',
  authorized_signatory_name TEXT NOT NULL DEFAULT '',
  authorized_signatory_title TEXT NOT NULL DEFAULT 'Managing Trustee',
  support_email TEXT NOT NULL DEFAULT '',
  support_phone TEXT NOT NULL DEFAULT '',
  custom_logo_data_url TEXT NOT NULL DEFAULT '',
  pan_field_mode TEXT NOT NULL DEFAULT 'optional' CHECK (pan_field_mode IN ('optional', 'required', 'hidden')),
  pan_mandatory_above_amount NUMERIC(12, 2),
  min_donation_amount NUMERIC(12, 2) NOT NULL DEFAULT 10,
  max_donation_amount NUMERIC(12, 2) NOT NULL DEFAULT 100000,
  impact_students_supported TEXT NOT NULL DEFAULT '',
  impact_schools_reached TEXT NOT NULL DEFAULT '',
  impact_volunteers_engaged TEXT NOT NULL DEFAULT '',
  impact_educational_initiatives TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO public.platform_settings (id) VALUES ('default') ON CONFLICT (id) DO NOTHING;

-- Row Level Security (RLS)
-- Protect all donor PII, financial records, webhook logs, and admin credentials.
-- The Express backend uses SUPABASE_SERVICE_ROLE_KEY (which bypasses RLS safely on the server).
-- Direct anon / client-side access is strictly blocked.
ALTER TABLE public.donors ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.donations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_webhook_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.platform_settings ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.donors FROM anon, authenticated;
REVOKE ALL ON public.donations FROM anon, authenticated;
REVOKE ALL ON public.admin_users FROM anon, authenticated;
REVOKE ALL ON public.payment_webhook_events FROM anon, authenticated;
REVOKE ALL ON public.platform_settings FROM anon, authenticated;
