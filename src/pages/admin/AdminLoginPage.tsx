import React, { useEffect, useState } from 'react';
import { ArrowLeft, Loader2, Lock, Shield } from 'lucide-react';
import { KalviLogo } from '../../components/KalviLogo.tsx';
import { useToast } from '../../components/ToastProvider.tsx';
import { useRouter } from '../../lib/router.tsx';
import type { PlatformSettings } from '../../types.ts';

export interface AdminSession {
  token: string;
  email: string;
  role: 'super_admin' | 'admin';
}

export function AdminLoginPage({
  settings,
  onLogin,
}: {
  settings: PlatformSettings;
  onLogin: (session: AdminSession) => void;
}) {
  const { navigate } = useRouter();
  const { showToast } = useToast();

  const [checking, setChecking] = useState(true);
  const [needsSetup, setNeedsSetup] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    fetch('/api/admin/auth/status')
      .then((res) => res.json())
      .then((data) => {
        if (active) {
          setNeedsSetup(Boolean(data.needsInitialSetup));
        }
      })
      .catch(() => {})
      .finally(() => {
        if (active) setChecking(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (needsSetup && password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setSubmitting(true);
    try {
      const endpoint = needsSetup ? '/api/admin/auth/setup' : '/api/admin/auth/login';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Authentication failed.');
        setSubmitting(false);
        return;
      }
      onLogin({ token: data.token, email: data.email, role: data.role });
      showToast('success', needsSetup ? 'Admin account created and signed in.' : 'Signed in to Admin Portal.');
      navigate('/admin');
    } catch {
      setError('Unable to reach server. Please try again.');
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex flex-col justify-center px-4 py-12">
      <div className="max-w-md w-full mx-auto">
        <button
          type="button"
          onClick={() => navigate('/')}
          className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-[#0F2D5C] mb-6"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Return to KALVI 40 Donor Site</span>
        </button>

        <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-8">
          <div className="flex items-center gap-3 mb-6">
            <KalviLogo customLogoUrl={settings.custom_logo_data_url} size={40} />
            <div>
              <h1 className="font-display font-bold text-xl text-[#0F2D5C]">
                {needsSetup ? 'Initialize Admin Account' : 'KALVI 40 Admin Login'}
              </h1>
              <p className="text-xs text-slate-500">
                {needsSetup
                  ? 'Set the primary administrator credentials for this portal'
                  : 'Authorized personnel access only'}
              </p>
            </div>
          </div>

          {checking ? (
            <div className="py-10 flex items-center justify-center">
              <Loader2 className="w-6 h-6 text-[#0F2D5C] animate-spin" />
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              {needsSetup && (
                <div className="rounded-lg border border-blue-200 bg-blue-50 px-3.5 py-2.5 text-xs text-blue-900 flex items-start gap-2">
                  <Shield className="w-4 h-4 shrink-0 mt-0.5 text-[#1D4ED8]" />
                  <span>
                    No admin password is configured in environment variables yet. Claim the initial super-admin account below (minimum 8 characters).
                  </span>
                </div>
              )}

              {error && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800">
                  {error}
                </div>
              )}

              <div>
                <label htmlFor="admin-email" className="block text-sm font-medium text-slate-800 mb-1.5">
                  Admin Email
                </label>
                <input
                  id="admin-email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="admin@kalvi40.org"
                  className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
                />
              </div>

              <div>
                <label htmlFor="admin-password" className="block text-sm font-medium text-slate-800 mb-1.5">
                  Password
                </label>
                <input
                  id="admin-password"
                  type="password"
                  required
                  minLength={needsSetup ? 8 : 1}
                  autoComplete={needsSetup ? 'new-password' : 'current-password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
                />
              </div>

              {needsSetup && (
                <div>
                  <label htmlFor="admin-password-confirm" className="block text-sm font-medium text-slate-800 mb-1.5">
                    Confirm Password
                  </label>
                  <input
                    id="admin-password-confirm"
                    type="password"
                    required
                    minLength={8}
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
                  />
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-3 px-4 rounded-lg bg-[#0F2D5C] hover:bg-[#1E3A8A] disabled:opacity-60 text-white font-semibold text-sm flex items-center justify-center gap-2 transition-colors"
              >
                <Lock className="w-4 h-4" />
                <span>
                  {submitting
                    ? 'Signing In...'
                    : needsSetup
                      ? 'Create Admin & Sign In'
                      : 'Sign In'}
                </span>
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
