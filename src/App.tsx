import React, { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { SiteFooter } from './components/SiteFooter.tsx';
import { SiteHeader } from './components/SiteHeader.tsx';
import { ToastProvider } from './components/ToastProvider.tsx';
import { RouterProvider, useRouter } from './lib/router.tsx';
import { DonatePage } from './pages/DonatePage.tsx';
import { HomePage } from './pages/HomePage.tsx';
import { PrivacyPolicyPage, TermsPage } from './pages/LegalPages.tsx';
import {
  PaymentFailurePage,
  PaymentProcessingPage,
  PaymentSuccessPage,
} from './pages/PaymentFlowPages.tsx';
import { ReceiptPreviewPage } from './pages/ReceiptPreviewPage.tsx';
import { AdminDashboardPage } from './pages/admin/AdminDashboardPage.tsx';
import { AdminDonationsPage } from './pages/admin/AdminDonationsPage.tsx';
import { AdminLayout } from './pages/admin/AdminLayout.tsx';
import { AdminLoginPage, type AdminSession } from './pages/admin/AdminLoginPage.tsx';
import { AdminReceiptsPage } from './pages/admin/AdminReceiptsPage.tsx';
import { AdminSettingsPage } from './pages/admin/AdminSettingsPage.tsx';
import { AdminUsersPage } from './pages/admin/AdminUsersPage.tsx';
import type { PlatformSettings, PublicPlatformConfig } from './types.ts';

const FALLBACK_CONFIG: PublicPlatformConfig = {
  settings: {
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
    updated_at: '',
  },
  integrations: {
    razorpayConfigured: false,
    razorpayMode: 'sandbox',
    razorpayKeyId: null,
    emailConfigured: false,
    databaseMode: 'local',
  },
};

function AppRoutes() {
  const { pathname, navigate } = useRouter();
  const [config, setConfig] = useState<PublicPlatformConfig>(FALLBACK_CONFIG);
  const [loadingConfig, setLoadingConfig] = useState(true);
  const [adminSession, setAdminSession] = useState<AdminSession | null>(null);

  useEffect(() => {
    fetch('/api/public/config')
      .then((res) => res.json())
      .then((data) => {
        if (data?.settings) {
          setConfig(data);
        }
      })
      .catch(() => {})
      .finally(() => setLoadingConfig(false));
  }, []);

  const handleSettingsUpdated = (settings: PlatformSettings) => {
    setConfig((prev) => ({ ...prev, settings }));
  };

  const handleLogout = () => {
    setAdminSession(null);
    navigate('/admin/login');
  };

  if (loadingConfig) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-white">
        <Loader2 className="w-7 h-7 text-[#0F2D5C] animate-spin" />
      </div>
    );
  }

  // Admin routes
  if (pathname === '/admin/login') {
    return <AdminLoginPage settings={config.settings} onLogin={setAdminSession} />;
  }

  if (pathname.startsWith('/admin')) {
    if (!adminSession) {
      return <AdminLoginPage settings={config.settings} onLogin={setAdminSession} />;
    }

    let breadcrumb = 'Dashboard';
    let content: React.ReactNode = <AdminDashboardPage token={adminSession.token} />;

    if (pathname === '/admin/donations') {
      breadcrumb = 'Donations Management';
      content = <AdminDonationsPage token={adminSession.token} />;
    } else if (pathname === '/admin/receipts') {
      breadcrumb = 'Receipt Management';
      content = <AdminReceiptsPage token={adminSession.token} />;
    } else if (pathname === '/admin/users') {
      breadcrumb = 'User Management';
      content = <AdminUsersPage token={adminSession.token} />;
    } else if (pathname === '/admin/settings') {
      breadcrumb = 'Settings';
      content = (
        <AdminSettingsPage
          token={adminSession.token}
          onSettingsUpdated={handleSettingsUpdated}
        />
      );
    }

    return (
      <AdminLayout
        settings={config.settings}
        session={adminSession}
        onLogout={handleLogout}
        breadcrumb={breadcrumb}
      >
        {content}
      </AdminLayout>
    );
  }

  // Donor-facing routes
  let pageContent: React.ReactNode;

  if (pathname === '/' || pathname === '') {
    pageContent = <HomePage config={config} />;
  } else if (pathname === '/donate') {
    pageContent = <DonatePage config={config} />;
  } else if (pathname === '/payment/processing') {
    pageContent = <PaymentProcessingPage />;
  } else if (pathname.startsWith('/payment/success/')) {
    const orderId = decodeURIComponent(pathname.replace('/payment/success/', ''));
    pageContent = <PaymentSuccessPage orderId={orderId} />;
  } else if (pathname === '/payment/failure') {
    pageContent = <PaymentFailurePage config={config} />;
  } else if (pathname.startsWith('/receipt/')) {
    const receiptNumber = decodeURIComponent(pathname.replace('/receipt/', ''));
    pageContent = (
      <ReceiptPreviewPage
        receiptNumber={receiptNumber}
        adminToken={adminSession?.token ?? null}
      />
    );
  } else if (pathname === '/privacy') {
    pageContent = <PrivacyPolicyPage settings={config.settings} />;
  } else if (pathname === '/terms') {
    pageContent = <TermsPage settings={config.settings} />;
  } else {
    pageContent = (
      <div className="min-h-[60vh] flex flex-col items-center justify-center px-4 text-center">
        <h1 className="font-display font-bold text-3xl text-[#0F2D5C]">Page Not Found</h1>
        <p className="mt-2 text-sm text-slate-600">
          The page you requested does not exist.
        </p>
        <button
          type="button"
          onClick={() => navigate('/')}
          className="mt-6 px-5 py-2.5 rounded-lg bg-[#0F2D5C] text-white text-sm font-semibold"
        >
          Go to KALVI 40 Home
        </button>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-white">
      <SiteHeader settings={config.settings} />
      <main className="flex-1">{pageContent}</main>
      <SiteFooter settings={config.settings} />
    </div>
  );
}

export default function App() {
  return (
    <RouterProvider>
      <ToastProvider>
        <AppRoutes />
      </ToastProvider>
    </RouterProvider>
  );
}
