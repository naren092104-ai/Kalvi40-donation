import React from 'react';
import { ArrowLeft } from 'lucide-react';
import { useRouter } from '../lib/router.tsx';
import type { PlatformSettings } from '../types.ts';

export function PrivacyPolicyPage({ settings }: { settings: PlatformSettings }) {
  const { navigate } = useRouter();
  const orgName = settings.legal_issuer_name || settings.organization_name || 'KALVI 40';

  return (
    <div className="bg-[#F8FAFC] min-h-[calc(100vh-4rem)] py-12 px-4 sm:px-6">
      <div className="max-w-3xl mx-auto bg-white rounded-xl border border-slate-200 p-6 sm:p-10">
        <button
          type="button"
          onClick={() => navigate('/')}
          className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-[#0F2D5C] mb-6"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Home</span>
        </button>

        <h1 className="font-display font-bold text-3xl text-[#0F2D5C]">Privacy Policy</h1>
        <p className="mt-2 text-sm text-slate-500">
          {orgName} · Effective {new Date().getFullYear()}
        </p>

        <div className="mt-8 space-y-6 text-sm sm:text-base text-slate-700 leading-relaxed">
          <section>
            <h2 className="font-display font-semibold text-lg text-[#0F2D5C] mb-2">
              1. Information We Collect
            </h2>
            <p>
              When you make a voluntary contribution to {orgName}, we collect your full name, mobile number, email address, optional PAN number, optional mailing address, and transaction metadata solely for payment verification, issuing official donation receipts, and statutory compliance.
            </p>
          </section>

          <section>
            <h2 className="font-display font-semibold text-lg text-[#0F2D5C] mb-2">
              2. Payment Security
            </h2>
            <p>
              All online payments are processed securely through Razorpay. {orgName} does not store your card numbers, CVV, UPI PINs, or net-banking credentials on its servers. Payment completion is verified server-side using cryptographic signatures and Razorpay webhooks.
            </p>
          </section>

          <section>
            <h2 className="font-display font-semibold text-lg text-[#0F2D5C] mb-2">
              3. Use &amp; Protection of Donor Data
            </h2>
            <p>
              Donor personal information is strictly protected in access-controlled databases and is never sold, rented, or traded with third-party marketers. Authorized administrators access donor records solely to manage donation receipts, email delivery, and accounting reconciliation.
            </p>
          </section>

          <section>
            <h2 className="font-display font-semibold text-lg text-[#0F2D5C] mb-2">
              4. Contact for Privacy Requests
            </h2>
            <p>
              To request corrections to your receipt or donor contact details, please reach out to{' '}
              {settings.support_email || 'our support desk'}
              {settings.support_phone ? ` or call ${settings.support_phone}` : ''}.
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}

export function TermsPage({ settings }: { settings: PlatformSettings }) {
  const { navigate } = useRouter();
  const orgName = settings.legal_issuer_name || settings.organization_name || 'KALVI 40';

  return (
    <div className="bg-[#F8FAFC] min-h-[calc(100vh-4rem)] py-12 px-4 sm:px-6">
      <div className="max-w-3xl mx-auto bg-white rounded-xl border border-slate-200 p-6 sm:p-10">
        <button
          type="button"
          onClick={() => navigate('/')}
          className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-[#0F2D5C] mb-6"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Home</span>
        </button>

        <h1 className="font-display font-bold text-3xl text-[#0F2D5C]">
          Terms and Conditions
        </h1>
        <p className="mt-2 text-sm text-slate-500">
          {orgName} · Effective {new Date().getFullYear()}
        </p>

        <div className="mt-8 space-y-6 text-sm sm:text-base text-slate-700 leading-relaxed">
          <section>
            <h2 className="font-display font-semibold text-lg text-[#0F2D5C] mb-2">
              1. Voluntary Contributions
            </h2>
            <p>
              Contributions made through this platform are voluntary donations supporting {orgName}&apos;s educational initiatives. Donations are utilized toward student learning materials, school support programs, and educational activities.
            </p>
          </section>

          <section>
            <h2 className="font-display font-semibold text-lg text-[#0F2D5C] mb-2">
              2. Official Receipts
            </h2>
            <p>
              Official digital receipts are generated exclusively after server-side confirmation of payment capture from Razorpay. Failed, cancelled, or unverified payment attempts do not qualify for an official receipt.
            </p>
          </section>

          <section>
            <h2 className="font-display font-semibold text-lg text-[#0F2D5C] mb-2">
              3. Cancellation &amp; Refund Policy
            </h2>
            <p>
              Donations once successfully captured are normally non-refundable. In the event of an erroneous duplicate charge or technical payment error, donors may write to{' '}
              {settings.support_email || 'our support team'} within 7 days of the transaction with the Razorpay Payment ID for review.
            </p>
          </section>

          <section>
            <h2 className="font-display font-semibold text-lg text-[#0F2D5C] mb-2">
              4. Accuracy of Donor Information
            </h2>
            <p>
              Donors are responsible for providing accurate name, mobile number, email address, and PAN details (where applicable) so official receipts are generated and delivered correctly.
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}
