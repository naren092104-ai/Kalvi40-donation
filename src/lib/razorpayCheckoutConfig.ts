export type RazorpayCheckoutMode = 'test' | 'live';

export function resolveRazorpayCheckoutMode(
  modeHint?: string | null,
  keyId?: string | null
): RazorpayCheckoutMode {
  if (keyId && keyId.startsWith('rzp_live_')) return 'live';
  if (keyId && keyId.startsWith('rzp_test_')) return 'test';
  return modeHint === 'live' ? 'live' : 'test';
}

export function buildRazorpayCheckoutDisplayConfig(mode: RazorpayCheckoutMode) {
  if (mode === 'test') {
    // In Razorpay Test Mode, real QR scanning returns "QR Not Valid" in UPI apps.
    // Restrict UPI to Collect (VPA) so users can test success@razorpay and failure@razorpay.
    return {
      display: {
        blocks: {
          upi: {
            name: 'UPI ID / Collect (Test Mode)',
            instruments: [
              {
                method: 'upi',
                flows: ['collect'],
              },
            ],
          },
          cards_netbanking: {
            name: 'Debit/Credit Cards & Net Banking',
            instruments: [
              { method: 'card' },
              { method: 'netbanking' },
              { method: 'wallet' },
            ],
          },
        },
        hide: [
          {
            method: 'upi',
            flows: ['qr', 'intent'],
          },
        ],
        sequence: ['block.upi', 'block.cards_netbanking'],
        preferences: {
          show_default_blocks: true,
        },
      },
    };
  }

  // In Live Mode, enable full real UPI Intent apps (GPay, PhonePe, Paytm, BHIM), QR, and Collect.
  return {
    display: {
      blocks: {
        upi: {
          name: 'UPI (Google Pay, PhonePe, Paytm, BHIM & QR)',
          instruments: [
            {
              method: 'upi',
              flows: ['intent', 'qr', 'collect'],
            },
          ],
        },
        cards_netbanking: {
          name: 'Debit/Credit Cards & Net Banking',
          instruments: [
            { method: 'card' },
            { method: 'netbanking' },
            { method: 'wallet' },
          ],
        },
      },
      sequence: ['block.upi', 'block.cards_netbanking'],
      preferences: {
        show_default_blocks: true,
      },
    },
  };
}
