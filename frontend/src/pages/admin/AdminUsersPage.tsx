import { useCallback, useState, type FormEvent } from 'react';
import { Plus, Search, Shield, Users } from 'lucide-react';
import { useAsyncEffect } from '../../hooks/useAsyncEffect';
import { PortalLayout } from '../../layouts/PortalLayout';
import { apiRequest } from '../../lib/apiClient';
import { Button, Card } from '../../components/ui/Primitives';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { EmptyState, ErrorBanner, LoadingState, Modal, Pagination } from '../../components/ui/Feedback';

interface AdminUserItem {
  id: string;
  full_name: string;
  email: string | null;
  role: 'USER' | 'ADMIN';
  account_status: 'active' | 'restricted' | 'disabled';
  report_count: number;
  created_at: string;
}

export function AdminUsersPage() {
  const [users, setUsers] = useState<AdminUserItem[]>([]);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [provisionOpen, setProvisionOpen] = useState(false);
  const [adminEmail, setAdminEmail] = useState('');
  const [provisionReason, setProvisionReason] = useState('');
  const [saving, setSaving] = useState(false);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({ page: String(page), limit: '15' });
      if (search.trim()) qs.set('q', search.trim());
      if (roleFilter) qs.set('role', roleFilter);
      const res = await apiRequest<AdminUserItem[]>(`/api/v1/admin/users?${qs.toString()}`);
      setUsers(res.data);
      setTotalPages(res.meta?.total_pages ?? 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load users.');
    } finally {
      setLoading(false);
    }
  }, [page, search, roleFilter]);

  useAsyncEffect(loadUsers);

  async function handleAccountStatusChange(
    userId: string,
    accountStatus: 'active' | 'restricted' | 'disabled'
  ) {
    setError(null);
    try {
      await apiRequest(`/api/v1/admin/users/${userId}`, {
        method: 'PATCH',
        body: {
          account_status: accountStatus,
          reason: `Account status changed to ${accountStatus} via Admin User Management.`
        }
      });
      await loadUsers();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update account status.');
    }
  }

  async function handleProvisionAdmin(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await apiRequest('/api/v1/admin/users/provision-admin', {
        method: 'POST',
        body: {
          email: adminEmail.trim(),
          reason: provisionReason.trim() || 'Authorized admin provisioning by existing administrator.'
        }
      });
      setProvisionOpen(false);
      setAdminEmail('');
      setProvisionReason('');
      await loadUsers();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to provision administrator.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <PortalLayout
      portal="admin"
      title="User Management"
      subtitle="View registered members, account statuses, and provision authorized administrators."
    >
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-1 flex-wrap items-center gap-3">
          <div className="relative min-w-60 flex-1 max-w-md">
            <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]" />
            <input
              type="text"
              aria-label="Search users by name"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search users by name..."
              className="h-10 w-full rounded-xl border border-[#EAE4FA] bg-white pl-10 pr-3 text-sm focus:border-[#6D3BE8] focus:outline-none"
            />
          </div>
          <select
            aria-label="Filter by role"
            value={roleFilter}
            onChange={(e) => {
              setRoleFilter(e.target.value);
              setPage(1);
            }}
            className="h-10 rounded-xl border border-[#EAE4FA] bg-white px-3 text-sm"
          >
            <option value="">All Roles</option>
            <option value="user">User</option>
            <option value="admin">Admin</option>
          </select>
        </div>

        <Button size="sm" onClick={() => setProvisionOpen(true)}>
          <Plus className="h-4 w-4" /> Provision Admin
        </Button>
      </div>

      {error && (
        <div className="mb-4">
          <ErrorBanner message={error} onRetry={loadUsers} />
        </div>
      )}

      {loading ? (
        <LoadingState label="Loading users..." />
      ) : users.length === 0 ? (
        <EmptyState
          icon={<Users className="h-6 w-6" />}
          title="No users match your filter"
          description="Try clearing the search query or role filter."
        />
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[#EAE4FA] bg-[#F7F5FF]/70 text-xs font-semibold text-[#64748B]">
                <tr>
                  <th scope="col" className="px-4 py-3.5">User</th>
                  <th scope="col" className="px-4 py-3.5">Email</th>
                  <th scope="col" className="px-4 py-3.5">Role</th>
                  <th scope="col" className="px-4 py-3.5">Reports</th>
                  <th scope="col" className="px-4 py-3.5">Status</th>
                  <th scope="col" className="px-4 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EAE4FA]">
                {users.map((u) => (
                  <tr key={u.id} className="hover:bg-[#F7F5FF]/35">
                    <td className="px-4 py-3.5">
                      <div className="flex items-center gap-3">
                        <div className="flex h-8 w-8 items-center justify-center rounded-full bg-[#F7F5FF] text-xs font-bold text-[#6D3BE8]">
                          {(u.full_name[0] || 'U').toUpperCase()}
                        </div>
                        <span className="font-semibold text-[#241A3A]">{u.full_name}</span>
                      </div>
                    </td>
                    <td className="px-4 py-3.5 text-xs text-[#64748B]">
                      {u.email ?? 'Protected'}
                    </td>
                    <td className="px-4 py-3.5">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                          u.role === 'ADMIN'
                            ? 'bg-[#6D3BE8] text-white'
                            : 'bg-[#F7F5FF] text-[#6D3BE8]'
                        }`}
                      >
                        {u.role === 'ADMIN' && <Shield className="h-3 w-3" />}
                        {u.role}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 text-xs font-medium text-[#241A3A]">
                      {u.report_count}
                    </td>
                    <td className="px-4 py-3.5">
                      <StatusBadge status={u.account_status} />
                    </td>
                    <td className="px-4 py-3.5 text-right">
                      <select
                        aria-label={`Change account status for ${u.full_name}`}
                        value={u.account_status}
                        onChange={(e) =>
                          void handleAccountStatusChange(
                            u.id,
                            e.target.value as 'active' | 'restricted' | 'disabled'
                          )
                        }
                        className="h-8 rounded-lg border border-[#EAE4FA] bg-white px-2 text-xs"
                      >
                        <option value="active">Active</option>
                        <option value="restricted">Restricted</option>
                        <option value="disabled">Disabled</option>
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="px-4 pb-4">
            <Pagination page={page} totalPages={totalPages} onPageChange={setPage} />
          </div>
        </Card>
      )}

      <Modal
        open={provisionOpen}
        onClose={() => setProvisionOpen(false)}
        title="Provision Trusted Administrator"
        subtitle="Only an existing authenticated ADMIN may elevate a registered user account."
      >
        <form onSubmit={handleProvisionAdmin} className="space-y-4">
          <div>
            <label htmlFor="adminEmail" className="block text-sm font-medium text-[#241A3A]">
              Registered User Email
            </label>
            <input
              id="adminEmail"
              type="email"
              required
              value={adminEmail}
              onChange={(e) => setAdminEmail(e.target.value)}
              placeholder="staff@example.com"
              className="mt-1.5 h-11 w-full rounded-xl border border-[#EAE4FA] px-3.5 text-sm"
            />
          </div>
          <div>
            <label htmlFor="provReason" className="block text-sm font-medium text-[#241A3A]">
              Provisioning Justification (Audited)
            </label>
            <input
              id="provReason"
              required
              minLength={3}
              value={provisionReason}
              onChange={(e) => setProvisionReason(e.target.value)}
              placeholder="Authorized campus Lost & Found coordinator"
              className="mt-1.5 h-11 w-full rounded-xl border border-[#EAE4FA] px-3.5 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setProvisionOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={saving}>
              Provision Admin Role
            </Button>
          </div>
        </form>
      </Modal>
    </PortalLayout>
  );
}
