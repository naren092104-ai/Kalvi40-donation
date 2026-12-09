export type PanFieldMode = 'optional' | 'required' | 'hidden';
export type PaymentStatus = 'pending' | 'paid' | 'failed';
export type ReceiptStatus = 'pending' | 'generated' | 'failed';
export type EmailStatus = 'pending' | 'sent' | 'failed';

export interface Donor {
  id: string;
  full_name: string;
  mobile: string;
  email: string;
  pan_number: string | null;
  address: string | null;
  created_at: string;
}

export interface DonorSummary extends Donor {
  total_donated_amount: number;
  paid_donations_count: number;
  total_attempts_count: number;
  last_donation_at: string | null;
}

export interface AdminUserPublic {
  id: string;
  email: string;
  role: 'super_admin' | 'admin';
  created_at: string;
}

export interface Donation {
  id: string;
  donor_id: string;
  amount: number;
  currency: string;
  purpose: string;
  razorpay_order_id: string;
  razorpay_payment_id: string | null;
  payment_method: string | null;
  payment_status: PaymentStatus;
  failure_reason: string | null;
  receipt_number: string | null;
  receipt_status: ReceiptStatus;
  receipt_url: string | null;
  receipt_token: string | null;
  email_status: EmailStatus;
  email_attempts: number;
  last_email_error: string | null;
  email_sent_at: string | null;
  paid_at: string | null;
  created_at: string;
}

export interface DonationWithDonor extends Donation {
  donor: Donor;
}

export interface AdminUser {
  id: string;
  email: string;
  role: 'super_admin' | 'admin';
  password_hash: string;
  created_at: string;
}

export interface PaymentWebhookEvent {
  id: string;
  event_id: string;
  event_type: string;
  razorpay_order_id: string | null;
  razorpay_payment_id: string | null;
  processed_at: string;
  processing_status: 'processed' | 'duplicate_ignored' | 'ignored' | 'failed';
}

export interface PlatformSettings {
  id: string;
  organization_name: string;
  legal_issuer_name: string;
  registration_number: string;
  registered_address: string;
  tax_exemption_verified: boolean;
  tax_exemption_text: string;
  authorized_signatory_name: string;
  authorized_signatory_title: string;
  support_email: string;
  support_phone: string;
  custom_logo_data_url: string;
  pan_field_mode: PanFieldMode;
  pan_mandatory_above_amount: number | null;
  min_donation_amount: number;
  max_donation_amount: number;
  impact_students_supported: string;
  impact_schools_reached: string;
  impact_volunteers_engaged: string;
  impact_educational_initiatives: string;
  updated_at: string;
}

export interface PublicPlatformConfig {
  settings: PlatformSettings;
  integrations: {
    razorpayConfigured: boolean;
    razorpayMode: 'test' | 'live' | 'sandbox';
    razorpayKeyId: string | null;
    emailConfigured: boolean;
    databaseMode: 'supabase' | 'local';
  };
}

export interface DashboardStats {
  totalDonationsAmount: number;
  totalSuccessfulTransactions: number;
  totalDonors: number;
  todaysDonationsAmount: number;
  todaysDonationsCount: number;
  pendingPaymentsCount: number;
  failedPaymentsCount: number;
  unsentEmailsCount: number;
}

export interface RazorpayStatusSummary {
  gatewayStatus: 'ready' | 'auth_failed' | 'not_configured' | 'error';
  mode: 'test' | 'live' | 'unconfigured';
  keyIdConfigured: boolean;
  keySecretConfigured: boolean;
  webhookSecretConfigured: boolean;
  keyIdMasked: string | null;
  secretMask: 'Configured (Hidden)' | 'Not Set';
  connectionStatus: 'connected' | 'auth_failed' | 'not_configured' | 'error';
  statusMessage: string;
  checkedAt: string;
}

export interface RazorpayCapturedPayment {
  paymentId: string;
  orderId: string | null;
  amount: number;
  currency: string;
  status: string;
  captured: boolean;
  method: string | null;
  methodDetails: string | null;
  donorName: string;
  email: string;
  contact: string;
  purpose: string;
  createdAt: string;
  linkedDonationId: string | null;
  linkedReceiptNumber: string | null;
  linkedPaymentStatus: PaymentStatus | null;
}

export interface DonationFormInput {
  fullName: string;
  mobile: string;
  email: string;
  panNumber?: string;
  amount: number;
  purpose: string;
  address?: string;
  consentAccepted: boolean;
}
