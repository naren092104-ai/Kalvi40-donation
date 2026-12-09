import React, { useEffect, useMemo, useState } from 'react';
import {
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Shield,
  Trash2,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { useToast } from '../../components/ToastProvider.tsx';
import { formatINR } from '../../server/validation.ts';
import type { AdminUserPublic, DonorSummary } from '../../types.ts';

interface UsersPayload {
  donors: DonorSummary[];
  admins: AdminUserPublic[];
  currentAdminEmail: string;
  envAdminConfigured: boolean;
  envAdminEmail: string | null;
}

export function AdminUsersPage({ token }: { token: string }) {
  const { showToast } = useToast();

  const [tab, setTab] = useState<'donors' | 'admins'>('donors');
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');

  const [donors, setDonors] = useState<DonorSummary[]>([]);
  const [admins, setAdmins] = useState<AdminUserPublic[]>([]);
  const [currentAdminEmail, setCurrentAdminEmail] = useState('');
  const [envAdminConfigured, setEnvAdminConfigured] = useState(false);
  const [envAdminEmail, setEnvAdminEmail] = useState<string | null>(null);

  // Edit donor state
  const [editingDonor, setEditingDonor] = useState<DonorSummary | null>(null);
  const [donorForm, setDonorForm] = useState({
    full_name: '',
    mobile: '',
    email: '',
    pan_number: '',
    address: '',
  });
  const [savingDonor, setSavingDonor] = useState(false);

  // Add admin state
  const [showAddAdmin, setShowAddAdmin] = useState(false);
  const [newAdminEmail, setNewAdminEmail] = useState('');
  const [newAdminPassword, setNewAdminPassword] = useState('');
  const [newAdminRole, setNewAdminRole] = useState<'admin' | 'super_admin'>('admin');
  const [creatingAdmin, setCreatingAdmin] = useState(false);

  // Delete confirmation (inline, avoids window.confirm)
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingAdminId, setDeletingAdminId] = useState<string | null>(null);

  const loadUsers = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/admin/users', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = (await res.json()) as UsersPayload & { error?: string };
      if (!res.ok) throw new Error(data.error || 'Failed to load users.');
      setDonors(data.donors ?? []);
      setAdmins(data.admins ?? []);
      setCurrentAdminEmail(data.currentAdminEmail ?? '');
      setEnvAdminConfigured(Boolean(data.envAdminConfigured));
      setEnvAdminEmail(data.envAdminEmail ?? null);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Failed to load user management.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadUsers();
  }, [token]);

  const filteredDonors = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return donors;
    return donors.filter(
      (d) =>
        d.full_name.toLowerCase().includes(q) ||
        d.email.toLowerCase().includes(q) ||
        d.mobile.toLowerCase().includes(q) ||
        (d.pan_number ?? '').toLowerCase().includes(q) ||
        (d.address ?? '').toLowerCase().includes(q)
    );
  }, [donors, search]);

  const totalDonatedAcrossDonors = useMemo(
    () => donors.reduce((sum, d) => sum + Number(d.total_donated_amount || 0), 0),
    [donors]
  );

  const contributingDonorsCount = useMemo(
    () => donors.filter((d) => d.paid_donations_count > 0).length,
    [donors]
  );

  const totalAdminAccounts = admins.length + (envAdminConfigured ? 1 : 0);

  const openEditDonor = (donor: DonorSummary) => {
    setEditingDonor(donor);
    setDonorForm({
      full_name: donor.full_name,
      mobile: donor.mobile,
      email: donor.email,
      pan_number: donor.pan_number ?? '',
      address: donor.address ?? '',
    });
  };

  const handleSaveDonor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingDonor) return;
    setSavingDonor(true);
    try {
      const res = await fetch(`/api/admin/users/donors/${encodeURIComponent(editingDonor.id)}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(donorForm),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast('error', data.error || 'Failed to update donor details.');
        return;
      }
      showToast('success', 'Donor details updated successfully.');
      setEditingDonor(null);
      await loadUsers();
    } catch {
      showToast('error', 'Failed to update donor details.');
    } finally {
      setSavingDonor(false);
    }
  };

  const handleCreateAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreatingAdmin(true);
    try {
      const res = await fetch('/api/admin/users/admins', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          email: newAdminEmail,
          password: newAdminPassword,
          role: newAdminRole,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast('error', data.error || 'Failed to create admin user.');
        return;
      }
      showToast('success', `Admin user ${data.admin?.email} added.`);
      setNewAdminEmail('');
      setNewAdminPassword('');
      setNewAdminRole('admin');
      setShowAddAdmin(false);
      await loadUsers();
    } catch {
      showToast('error', 'Failed to create admin user.');
    } finally {
      setCreatingAdmin(false);
    }
  };

  const handleDeleteAdmin = async (adminId: string) => {
    setDeletingAdminId(adminId);
    try {
      const res = await fetch(`/api/admin/users/admins/${encodeURIComponent(adminId)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok) {
        showToast('error', data.error || 'Could not remove admin account.');
        return;
      }
      showToast('success', 'Admin account removed.');
      setConfirmDeleteId(null);
      await loadUsers();
    } catch {
      showToast('error', 'Failed to remove admin account.');
    } finally {
      setDeletingAdminId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display font-bold text-2xl text-[#0F2D5C]">
            User Management
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Manage registered donors, verify donor addresses and PAN records, and control admin access.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={loadUsers}
            disabled={loading}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>

          {tab === 'admins' && (
            <button
              type="button"
              onClick={() => setShowAddAdmin(true)}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#EA580C] hover:bg-[#C2410C] text-white text-xs font-semibold whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>Add Admin User</span>
            </button>
          )}
        </div>
      </div>

      {/* Summary Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Total Donors</span>
            <Users className="w-4 h-4 text-[#1D4ED8]" />
          </div>
          <p className="mt-2 font-display font-bold text-2xl text-[#0F2D5C] tabular-nums">
            {donors.length}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Verified Contributors</span>
            <UserCheck className="w-4 h-4 text-emerald-700" />
          </div>
          <p className="mt-2 font-display font-bold text-2xl text-[#0F2D5C] tabular-nums">
            {contributingDonorsCount}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Total Contributed</span>
            <span className="text-[11px] font-mono text-slate-400">INR</span>
          </div>
          <p className="mt-2 font-display font-bold text-2xl text-[#0F2D5C] tabular-nums">
            ₹{formatINR(totalDonatedAcrossDonors)}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Admin Accounts</span>
            <Shield className="w-4 h-4 text-[#EA580C]" />
          </div>
          <p className="mt-2 font-display font-bold text-2xl text-[#0F2D5C] tabular-nums">
            {totalAdminAccounts}
          </p>
        </div>
      </div>

      {/* Segmented Tabs + Search */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
          <button
            type="button"
            onClick={() => setTab('donors')}
            className={`px-4 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
              tab === 'donors'
                ? 'bg-white text-[#0F2D5C] shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Donors Directory ({donors.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('admins')}
            className={`px-4 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
              tab === 'admins'
                ? 'bg-white text-[#0F2D5C] shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Admin Accounts ({totalAdminAccounts})
          </button>
        </div>

        {tab === 'donors' && (
          <div className="relative w-full sm:w-80">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, mobile, email, PAN, address..."
              className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-300 bg-white text-xs focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
            />
          </div>
        )}
      </div>

      {/* Main Table View */}
      {loading ? (
        <div className="rounded-xl border border-slate-200 bg-white p-14 flex items-center justify-center">
          <Loader2 className="w-6 h-6 text-[#0F2D5C] animate-spin" />
        </div>
      ) : tab === 'donors' ? (
        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          {filteredDonors.length === 0 ? (
            <div className="p-12 text-center text-sm text-slate-500">
              {donors.length === 0
                ? 'No donors recorded yet. Donors appear automatically once they initiate a donation.'
                : 'No donors match your search query.'}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 font-semibold text-slate-600">
                  <tr>
                    <th className="px-4 py-3 whitespace-nowrap">Donor Name</th>
                    <th className="px-4 py-3 whitespace-nowrap">Mobile</th>
                    <th className="px-4 py-3 whitespace-nowrap">Email</th>
                    <th className="px-4 py-3 whitespace-nowrap">PAN</th>
                    <th className="px-4 py-3 whitespace-nowrap">Address</th>
                    <th className="px-4 py-3 text-right whitespace-nowrap">Paid Count</th>
                    <th className="px-4 py-3 text-right whitespace-nowrap">Total Donated</th>
                    <th className="px-4 py-3 whitespace-nowrap">Joined</th>
                    <th className="px-4 py-3 text-right whitespace-nowrap">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredDonors.map((d) => (
                    <tr key={d.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 font-medium text-slate-900 whitespace-nowrap">
                        {d.full_name}
                      </td>
                      <td className="px-4 py-3 font-mono text-slate-700 tabular-nums whitespace-nowrap">
                        {d.mobile}
                      </td>
                      <td className="px-4 py-3 text-slate-700 whitespace-nowrap">{d.email}</td>
                      <td className="px-4 py-3 font-mono text-slate-600 whitespace-nowrap">
                        {d.pan_number || '—'}
                      </td>
                      <td
                        className="px-4 py-3 text-slate-600 max-w-[220px] truncate"
                        title={d.address || ''}
                      >
                        {d.address || '—'}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                        {d.paid_donations_count}
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums text-[#0F2D5C] whitespace-nowrap">
                        ₹{formatINR(d.total_donated_amount)}
                      </td>
                      <td className="px-4 py-3 text-slate-600 tabular-nums whitespace-nowrap">
                        {new Date(d.created_at).toLocaleDateString('en-IN')}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => openEditDonor(d)}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded border border-slate-200 text-slate-700 hover:text-[#0F2D5C] hover:bg-slate-50 font-medium"
                        >
                          <Pencil className="w-3 h-3" />
                          <span>Edit</span>
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 font-semibold text-slate-600">
                <tr>
                  <th className="px-4 py-3 whitespace-nowrap">Admin Email</th>
                  <th className="px-4 py-3 whitespace-nowrap">Role</th>
                  <th className="px-4 py-3 whitespace-nowrap">Source</th>
                  <th className="px-4 py-3 whitespace-nowrap">Created</th>
                  <th className="px-4 py-3 text-right whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {envAdminConfigured && envAdminEmail && (
                  <tr className="bg-slate-50/40">
                    <td className="px-4 py-3 font-medium text-slate-900 whitespace-nowrap">
                      {envAdminEmail}
                      {currentAdminEmail.toLowerCase() === envAdminEmail.toLowerCase() && (
                        <span className="ml-2 text-[11px] font-normal text-slate-500">
                          (Current Session)
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 font-semibold text-[#0F2D5C] whitespace-nowrap">
                      Super Admin
                    </td>
                    <td className="px-4 py-3 text-slate-600 whitespace-nowrap">
                      Server Environment
                    </td>
                    <td className="px-4 py-3 text-slate-500 whitespace-nowrap">Configured</td>
                    <td className="px-4 py-3 text-right text-slate-400 whitespace-nowrap">
                      Protected
                    </td>
                  </tr>
                )}
                {admins.map((a) => {
                  const isSelf = a.email.toLowerCase() === currentAdminEmail.toLowerCase();
                  const isLast = !envAdminConfigured && admins.length <= 1;
                  const disabledReason = isSelf
                    ? 'Active Session'
                    : isLast
                      ? 'Last Admin'
                      : null;

                  return (
                    <tr key={a.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 font-medium text-slate-900 whitespace-nowrap">
                        {a.email}
                        {isSelf && (
                          <span className="ml-2 text-[11px] font-normal text-slate-500">
                            (Current Session)
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 font-medium text-slate-700 whitespace-nowrap">
                        {a.role === 'super_admin' ? 'Super Admin' : 'Admin'}
                      </td>
                      <td className="px-4 py-3 text-slate-600 whitespace-nowrap">Database</td>
                      <td className="px-4 py-3 text-slate-600 tabular-nums whitespace-nowrap">
                        {new Date(a.created_at).toLocaleDateString('en-IN')}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        {disabledReason ? (
                          <span className="text-[11px] text-slate-400">{disabledReason}</span>
                        ) : confirmDeleteId === a.id ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={deletingAdminId === a.id}
                              onClick={() => handleDeleteAdmin(a.id)}
                              className="px-2.5 py-1 rounded bg-red-600 hover:bg-red-700 text-white text-[11px] font-semibold disabled:opacity-60"
                            >
                              {deletingAdminId === a.id ? 'Removing...' : 'Confirm'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-2 py-1 rounded border border-slate-200 text-slate-600 hover:bg-slate-50 text-[11px]"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(a.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-red-200 text-red-700 hover:bg-red-50 font-medium"
                          >
                            <Trash2 className="w-3 h-3" />
                            <span>Remove</span>
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
                {!envAdminConfigured && admins.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-4 py-10 text-center text-slate-500">
                      No admin accounts found.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Edit Donor Modal */}
      {editingDonor && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveDonor}
            className="bg-white rounded-xl border border-slate-200 max-w-lg w-full p-6 shadow-xl space-y-4"
          >
            <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-3">
              <div>
                <h2 className="font-display font-bold text-lg text-[#0F2D5C]">
                  Edit Donor Record
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Updates donor details used on future receipts and reports.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingDonor(null)}
                aria-label="Close modal"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Full Name <span className="text-red-600">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={donorForm.full_name}
                  onChange={(e) => setDonorForm({ ...donorForm, full_name: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Mobile Number <span className="text-red-600">*</span>
                </label>
                <input
                  type="tel"
                  required
                  value={donorForm.mobile}
                  onChange={(e) => setDonorForm({ ...donorForm, mobile: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm tabular-nums"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Email Address <span className="text-red-600">*</span>
                </label>
                <input
                  type="email"
                  required
                  value={donorForm.email}
                  onChange={(e) => setDonorForm({ ...donorForm, email: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  PAN Number
                </label>
                <input
                  type="text"
                  maxLength={10}
                  value={donorForm.pan_number}
                  onChange={(e) =>
                    setDonorForm({ ...donorForm, pan_number: e.target.value.toUpperCase() })
                  }
                  placeholder="ABCDE1234F"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm font-mono uppercase"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Address <span className="text-red-600">*</span>
                </label>
                <textarea
                  rows={2}
                  required
                  value={donorForm.address}
                  onChange={(e) => setDonorForm({ ...donorForm, address: e.target.value })}
                  placeholder="Door No., Street, City, State, PIN Code"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
            </div>

            <div className="pt-3 border-t border-slate-200 flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setEditingDonor(null)}
                className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingDonor}
                className="px-4 py-2 rounded-lg bg-[#0F2D5C] hover:bg-[#1E3A8A] disabled:opacity-60 text-xs font-semibold text-white"
              >
                {savingDonor ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Add Admin Modal */}
      {showAddAdmin && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleCreateAdmin}
            className="bg-white rounded-xl border border-slate-200 max-w-md w-full p-6 shadow-xl space-y-4"
          >
            <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-3">
              <div>
                <h2 className="font-display font-bold text-lg text-[#0F2D5C]">
                  Add Admin User
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Create a new admin login for the KALVI 40 Admin Portal.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowAddAdmin(false)}
                aria-label="Close modal"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Admin Email <span className="text-red-600">*</span>
                </label>
                <input
                  type="email"
                  required
                  value={newAdminEmail}
                  onChange={(e) => setNewAdminEmail(e.target.value)}
                  placeholder="coordinator@kalvi40.org"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Password (min 8 characters) <span className="text-red-600">*</span>
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={newAdminPassword}
                  onChange={(e) => setNewAdminPassword(e.target.value)}
                  placeholder="Enter strong password"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Role
                </label>
                <select
                  value={newAdminRole}
                  onChange={(e) =>
                    setNewAdminRole(e.target.value as 'admin' | 'super_admin')
                  }
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm"
                >
                  <option value="admin">Admin</option>
                  <option value="super_admin">Super Admin</option>
                </select>
              </div>
            </div>

            <div className="pt-3 border-t border-slate-200 flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setShowAddAdmin(false)}
                className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={creatingAdmin}
                className="px-4 py-2 rounded-lg bg-[#EA580C] hover:bg-[#C2410C] disabled:opacity-60 text-xs font-semibold text-white"
              >
                {creatingAdmin ? 'Creating...' : 'Create Admin'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
