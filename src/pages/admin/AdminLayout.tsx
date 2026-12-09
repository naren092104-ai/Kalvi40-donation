import React, { useState } from 'react';
import {
  ExternalLink,
  FileText,
  LayoutDashboard,
  ListChecks,
  LogOut,
  Menu,
  Settings,
  Users,
  X,
} from 'lucide-react';
import { KalviLogo } from '../../components/KalviLogo.tsx';
import { useRouter } from '../../lib/router.tsx';
import type { PlatformSettings } from '../../types.ts';
import type { AdminSession } from './AdminLoginPage.tsx';

export function AdminLayout({
  settings,
  session,
  onLogout,
  breadcrumb,
  children,
}: {
  settings: PlatformSettings;
  session: AdminSession;
  onLogout: () => void;
  breadcrumb: string;
  children: React.ReactNode;
}) {
  const { pathname, navigate } = useRouter();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const navItems = [
    { path: '/admin', label: 'Dashboard', icon: LayoutDashboard },
    { path: '/admin/donations', label: 'Donations Management', icon: ListChecks },
    { path: '/admin/receipts', label: 'Receipt Management', icon: FileText },
    { path: '/admin/users', label: 'User Management', icon: Users },
    { path: '/admin/settings', label: 'Settings', icon: Settings },
  ];

  const handleGo = (path: string) => {
    setSidebarOpen(false);
    navigate(path);
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex">
      {/* Mobile Sidebar Overlay */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-900/40 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 w-64 bg-[#0F2D5C] text-white flex flex-col transition-transform duration-200 lg:static lg:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="h-16 px-5 border-b border-blue-900/70 flex items-center justify-between">
          <button
            type="button"
            onClick={() => handleGo('/admin')}
            className="flex items-center gap-2.5 text-left"
          >
            <KalviLogo customLogoUrl={settings.custom_logo_data_url} size={30} inverted />
            <span className="font-display font-bold text-base tracking-tight">
              {settings.organization_name || 'KALVI 40'}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            aria-label="Close sidebar"
            className="lg:hidden p-1.5 text-blue-200 hover:text-white"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 px-3 py-5 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.path;
            return (
              <button
                key={item.path}
                type="button"
                onClick={() => handleGo(item.path)}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#1D4ED8] text-white'
                    : 'text-blue-100/85 hover:bg-blue-900/60 hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-blue-900/70 space-y-2">
          <div className="px-2 py-1">
            <p className="text-xs text-blue-200/80 truncate">{session.email}</p>
          </div>
          <button
            type="button"
            onClick={() => handleGo('/')}
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium text-blue-100 hover:bg-blue-900/60 transition-colors"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>View Donor Website</span>
          </button>
          <button
            type="button"
            onClick={onLogout}
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium text-red-200 hover:bg-red-950/50 transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-16 bg-white border-b border-slate-200 px-4 sm:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open admin menu"
              className="lg:hidden p-2 rounded-lg border border-slate-200 text-slate-700"
            >
              <Menu className="w-5 h-5" />
            </button>
            <p className="text-sm font-medium text-slate-600 truncate">
              Admin <span aria-hidden="true">/</span>{' '}
              <span className="text-[#0F2D5C] font-semibold">{breadcrumb}</span>
            </p>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-8 max-w-7xl w-full mx-auto">{children}</main>
      </div>
    </div>
  );
}
