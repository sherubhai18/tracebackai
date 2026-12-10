import { useCallback, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell, CheckCheck, ShieldCheck, Sparkles, PackageCheck } from 'lucide-react';
import { useAsyncEffect } from '../../hooks/useAsyncEffect';
import { PortalLayout } from '../../layouts/PortalLayout';
import { useAuth } from '../../context/AuthContext';
import { apiRequest } from '../../lib/apiClient';
import { Button, buttonClasses, Card } from '../../components/ui/Primitives';
import { EmptyState, ErrorBanner, LoadingState, Pagination } from '../../components/ui/Feedback';
import type { NotificationItem } from '../../types/domain';

function targetRoute(n: NotificationItem): string {
  switch (n.related_entity_type) {
    case 'match':
      return '/app/matches';
    case 'claim':
    case 'verification_session':
      return '/app/verification';
    case 'recovery':
      return '/app/recoveries';
    default:
      return '/app/my-reports';
  }
}

export function NotificationsPage() {
  const { refreshBadges } = useAuth();
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadNotifications = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<{ items: NotificationItem[]; unread_count: number }>(
        `/api/v1/notifications?page=${page}&limit=15`
      );
      setItems(res.data.items);
      setUnreadCount(res.data.unread_count);
      setTotalPages(res.meta?.total_pages ?? 1);
      await refreshBadges();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load notifications.');
    } finally {
      setLoading(false);
    }
  }, [page, refreshBadges]);

  useAsyncEffect(loadNotifications);

  async function markOneRead(id: string) {
    try {
      await apiRequest(`/api/v1/notifications/${id}/read`, { method: 'PATCH' });
      await loadNotifications();
    } catch {
      // Ignore transient error
    }
  }

  async function markAllRead() {
    try {
      await apiRequest('/api/v1/notifications/read-all', { method: 'POST' });
      await loadNotifications();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to mark notifications as read.');
    }
  }

  function iconForType(type: string) {
    if (type === 'potential_match') return <Sparkles className="h-4.5 w-4.5" />;
    if (type === 'verification_update' || type === 'claim_update')
      return <ShieldCheck className="h-4.5 w-4.5" />;
    if (type === 'recovery_update') return <PackageCheck className="h-4.5 w-4.5" />;
    return <Bell className="h-4.5 w-4.5" />;
  }

  return (
    <PortalLayout
      portal="user"
      title="Notifications"
      subtitle="Stay updated on AI matches, verification requests, and recovery milestones."
    >
      <div className="mb-5 flex items-center justify-between">
        <p className="text-sm text-[#64748B]">
          <strong className="text-[#241A3A]">{unreadCount}</strong> unread notification(s)
        </p>
        {unreadCount > 0 && (
          <Button size="sm" variant="secondary" onClick={markAllRead}>
            <CheckCheck className="h-4 w-4" /> Mark all as read
          </Button>
        )}
      </div>

      {error && (
        <div className="mb-4">
          <ErrorBanner message={error} onRetry={loadNotifications} />
        </div>
      )}

      {loading ? (
        <LoadingState label="Loading notifications..." />
      ) : items.length === 0 ? (
        <EmptyState
          icon={<Bell className="h-6 w-6" />}
          title="No notifications yet"
          description="You will be notified here when AI analysis finishes, candidate matches are found, or verification and recovery states change."
        />
      ) : (
        <Card className="divide-y divide-[#EAE4FA]">
          {items.map((n) => (
            <div
              key={n.id}
              className={`flex flex-wrap items-start justify-between gap-4 p-4 sm:p-5 ${
                n.read_at ? 'bg-white' : 'bg-[#F7F5FF]/55'
              }`}
            >
              <div className="flex items-start gap-3.5">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#F7F5FF] text-[#6D3BE8]">
                  {iconForType(n.type)}
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-sm font-semibold text-[#241A3A]">{n.title}</h2>
                    {!n.read_at && (
                      <span className="h-2 w-2 rounded-full bg-[#6D3BE8]" aria-label="Unread" />
                    )}
                  </div>
                  <p className="mt-1 text-sm text-[#64748B]">{n.body}</p>
                  <p className="mt-1.5 text-xs text-[#64748B]">
                    {new Date(n.created_at).toLocaleString()}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <Link
                  to={targetRoute(n)}
                  onClick={() => !n.read_at && void markOneRead(n.id)}
                  className={buttonClasses('secondary', 'sm')}
                >
                  Open
                </Link>
                {!n.read_at && (
                  <Button size="sm" variant="ghost" onClick={() => markOneRead(n.id)}>
                    Mark read
                  </Button>
                )}
              </div>
            </div>
          ))}
        </Card>
      )}
      <Pagination page={page} totalPages={totalPages} onPageChange={setPage} />
    </PortalLayout>
  );
}
