import { lazy, Suspense, useState, type ReactNode } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import {
  BarChart3,
  Bell,
  Bot,
  CheckCircle2,
  ClipboardList,
  FileSearch,
  LayoutDashboard,
  LogOut,
  Menu,
  PackageCheck,
  PackagePlus,
  ScrollText,
  SearchCheck,
  Settings,
  ShieldCheck,
  Sparkles,
  User as UserIcon,
  Users,
  X
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { BrandLogo } from '../components/ui/Primitives';

const AssistantDrawer = lazy(() =>
  import('../components/domain/AssistantDrawer').then((m) => ({ default: m.AssistantDrawer }))
);

interface NavItem {
  to: string;
  label: string;
  icon: ReactNode;
  badge?: number;
  end?: boolean;
}

export function PortalLayout({
  portal,
  title,
  subtitle,
  children
}: {
  portal: 'user' | 'admin';
  title: string;
  subtitle?: string;
  children: ReactNode;
}) {
  const { user, unreadNotifications, pendingMatchesCount, signOut } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [assistantOpen, setAssistantOpen] = useState(false);
  const navigate = useNavigate();

  const userNav: NavItem[] = [
    { to: '/app', label: 'Dashboard', icon: <LayoutDashboard className="h-4 w-4" />, end: true },
    { to: '/app/report-lost', label: 'Report Lost Item', icon: <FileSearch className="h-4 w-4" /> },
    { to: '/app/report-found', label: 'Report Found Item', icon: <PackagePlus className="h-4 w-4" /> },
    { to: '/app/my-reports', label: 'My Reports', icon: <ClipboardList className="h-4 w-4" /> },
    {
      to: '/app/matches',
      label: 'AI Matches',
      icon: <Sparkles className="h-4 w-4" />,
      badge: pendingMatchesCount
    },
    { to: '/app/verification', label: 'Verification Center', icon: <ShieldCheck className="h-4 w-4" /> },
    { to: '/app/recoveries', label: 'My Recoveries', icon: <PackageCheck className="h-4 w-4" /> },
    {
      to: '/app/notifications',
      label: 'Notifications',
      icon: <Bell className="h-4 w-4" />,
      badge: unreadNotifications
    },
    { to: '/app/profile', label: 'Profile', icon: <UserIcon className="h-4 w-4" /> }
  ];

  const adminNav: NavItem[] = [
    { to: '/admin', label: 'Dashboard', icon: <LayoutDashboard className="h-4 w-4" />, end: true },
    { to: '/admin/lost-reports', label: 'Lost Reports', icon: <FileSearch className="h-4 w-4" /> },
    { to: '/admin/found-reports', label: 'Found Reports', icon: <PackagePlus className="h-4 w-4" /> },
    { to: '/admin/matches', label: 'AI Matches', icon: <SearchCheck className="h-4 w-4" /> },
    { to: '/admin/verifications', label: 'Verifications', icon: <ShieldCheck className="h-4 w-4" /> },
    { to: '/admin/recoveries', label: 'Recoveries', icon: <CheckCircle2 className="h-4 w-4" /> },
    { to: '/admin/users', label: 'Users', icon: <Users className="h-4 w-4" /> },
    { to: '/admin/analytics', label: 'Analytics', icon: <BarChart3 className="h-4 w-4" /> },
    { to: '/admin/audit-logs', label: 'Audit Logs', icon: <ScrollText className="h-4 w-4" /> },
    { to: '/admin/settings', label: 'Settings', icon: <Settings className="h-4 w-4" /> }
  ];

  const navItems = portal === 'admin' ? adminNav : userNav;
  const initial = (user?.full_name?.trim()[0] || user?.email?.[0] || 'U').toUpperCase();

  async function handleLogout() {
    await signOut();
    navigate(portal === 'admin' ? '/admin/login' : '/auth');
  }

  const renderSidebar = (scopeLabel: string) => (
    <div className="flex h-full flex-col justify-between bg-white px-4 py-5">
      <div>
        <div className="px-2">
          <Link to={portal === 'admin' ? '/admin' : '/app'} onClick={() => setMobileOpen(false)}>
            <BrandLogo subtitle={portal === 'admin' ? 'Admin Portal' : undefined} />
          </Link>
        </div>

        <nav className="mt-6 space-y-1" aria-label={scopeLabel}>
          {navItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              onClick={() => setMobileOpen(false)}
              className={({ isActive }) =>
                `flex items-center justify-between rounded-xl px-3 py-2.5 text-[13.5px] font-medium transition-colors ${
                  isActive
                    ? 'bg-[#F7F5FF] text-[#6D3BE8] font-semibold shadow-[inset_3px_0_0_#6D3BE8]'
                    : 'text-[#64748B] hover:bg-[#F7F5FF]/60 hover:text-[#241A3A]'
                }`
              }
            >
              <span className="flex items-center gap-3">
                {item.icon}
                <span>{item.label}</span>
              </span>
              {typeof item.badge === 'number' && item.badge > 0 && (
                <span className="inline-flex min-w-5 items-center justify-center rounded-full bg-[#6D3BE8] px-1.5 py-0.5 text-[11px] font-semibold text-white">
                  {item.badge}
                </span>
              )}
            </NavLink>
          ))}
        </nav>
      </div>

      <div className="space-y-2 border-t border-[#EAE4FA] pt-4">
        {user?.role === 'ADMIN' && (
          <Link
            to={portal === 'admin' ? '/app' : '/admin'}
            onClick={() => setMobileOpen(false)}
            className="flex items-center justify-center rounded-xl border border-[#EAE4FA] bg-[#F7F5FF] px-3 py-2 text-xs font-semibold text-[#6D3BE8] hover:bg-[#EAE4FA]/60"
          >
            {portal === 'admin' ? 'Switch to User Portal' : 'Open Admin Portal'}
          </Link>
        )}
        <button
          type="button"
          onClick={handleLogout}
          className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-[#64748B] hover:bg-red-50 hover:text-red-700 cursor-pointer"
        >
          <LogOut className="h-4 w-4" />
          <span>Logout</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#FAFAFC] text-[#241A3A]">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-xl focus:bg-[#6D3BE8] focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white focus:shadow-lg"
      >
        Skip to main content
      </a>

      {/* Desktop persistent sidebar */}
      <aside
        aria-label="Primary sidebar"
        className="fixed inset-y-0 left-0 z-30 hidden w-[250px] border-r border-[#EAE4FA] bg-white lg:block"
      >
        {renderSidebar(`${portal} desktop navigation`)}
      </aside>

      {/* Mobile slide-over drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-[#241A3A]/35"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <aside
            aria-label="Mobile navigation"
            className="relative z-10 w-72 max-w-[85vw] border-r border-[#EAE4FA] bg-white shadow-xl"
          >
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              aria-label="Close navigation drawer"
              className="absolute right-3 top-4 rounded-lg p-1.5 text-[#64748B] hover:bg-[#F7F5FF]"
            >
              <X className="h-5 w-5" />
            </button>
            {renderSidebar(`${portal} mobile navigation`)}
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex min-h-screen flex-col lg:pl-[250px]">
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-[#EAE4FA] bg-white/95 px-4 backdrop-blur-xs sm:px-8">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              className="rounded-xl border border-[#EAE4FA] p-2 text-[#241A3A] hover:bg-[#F7F5FF] lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div>
              <h1 className="text-lg font-bold text-[#241A3A] sm:text-xl leading-tight">{title}</h1>
              {subtitle && <p className="hidden text-xs text-[#64748B] sm:block">{subtitle}</p>}
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setAssistantOpen(true)}
              className="inline-flex h-10 items-center gap-2 rounded-xl border border-[#EAE4FA] bg-[#F7F5FF] px-3 text-xs font-semibold text-[#6D3BE8] hover:bg-[#EAE4FA]/70 cursor-pointer"
            >
              <Bot className="h-4 w-4" />
              <span className="hidden sm:inline">AI Assistant</span>
            </button>

            <Link
              to="/app/notifications"
              aria-label="Notifications"
              className="relative flex h-10 w-10 items-center justify-center rounded-xl border border-[#EAE4FA] bg-white text-[#64748B] hover:bg-[#F7F5FF] hover:text-[#6D3BE8]"
            >
              <Bell className="h-4.5 w-4.5" />
              {unreadNotifications > 0 && (
                <span className="absolute -right-1 -top-1 flex h-4.5 min-w-4.5 items-center justify-center rounded-full bg-[#6D3BE8] px-1 text-[10px] font-bold text-white">
                  {unreadNotifications > 9 ? '9+' : unreadNotifications}
                </span>
              )}
            </Link>

            <Link
              to={portal === 'admin' ? '/admin/settings' : '/app/profile'}
              className="flex items-center gap-2.5 rounded-xl border border-[#EAE4FA] bg-white py-1.5 pl-1.5 pr-3 hover:bg-[#F7F5FF]"
            >
              <div className="flex h-7 w-7 items-center justify-center rounded-full bg-[#6D3BE8] text-xs font-bold text-white">
                {initial}
              </div>
              <div className="hidden text-left sm:block">
                <p className="text-xs font-semibold text-[#241A3A] leading-none">
                  {user?.full_name ?? 'User'}
                </p>
                <p className="mt-0.5 text-[10px] font-medium text-[#64748B] leading-none">
                  {user?.role === 'ADMIN' ? 'Administrator' : 'Member'}
                </p>
              </div>
            </Link>
          </div>
        </header>

        <main id="main-content" className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-8">
          {children}
        </main>
      </div>

      {assistantOpen && (
        <Suspense fallback={null}>
          <AssistantDrawer open={assistantOpen} onClose={() => setAssistantOpen(false)} />
        </Suspense>
      )}
    </div>
  );
}
