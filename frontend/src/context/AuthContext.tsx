import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode
} from 'react';
import type { RealtimeChannel, SupabaseClient } from '@supabase/supabase-js';
import { apiRequest } from '../lib/apiClient';
import { isBackendConfigured, isSupabaseConfigured } from '../lib/env';
import {
  getSupabaseClient,
  hasLikelySupabaseSession,
  readStoredAccessToken
} from '../lib/supabase';
import type { UserProfile } from '../types/domain';

interface AuthContextValue {
  user: UserProfile | null;
  loading: boolean;
  hasActiveToken: boolean;
  configured: boolean;
  backendConfigured: boolean;
  unreadNotifications: number;
  pendingMatchesCount: number;
  error: string | null;
  clearError: () => void;
  refreshUser: () => Promise<void>;
  refreshBadges: () => Promise<void>;
  syncBadges: (unreadNotifications: number, pendingMatchesCount: number) => void;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const configured = isSupabaseConfigured();
  const backendConfigured = isBackendConfigured();
  const [user, setUser] = useState<UserProfile | null>(null);
  const [hasActiveToken, setHasActiveToken] = useState(
    () => configured && backendConfigured && Boolean(readStoredAccessToken())
  );
  const [loading, setLoading] = useState(
    () => configured && backendConfigured && hasLikelySupabaseSession()
  );
  const [error, setError] = useState<string | null>(null);
  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const [pendingMatchesCount, setPendingMatchesCount] = useState(0);

  const lastVerifiedTokenRef = useRef<string | null>(null);
  const failedTokenRef = useRef<string | null>(null);
  const inFlightTokenRef = useRef<string | null>(null);
  const badgesSyncedRef = useRef(false);
  const badgeTimerRef = useRef<number | null>(null);
  const authSubscriptionRef = useRef<{ unsubscribe: () => void } | null>(null);

  const syncBadges = useCallback((unread: number, pendingMatches: number) => {
    badgesSyncedRef.current = true;
    if (badgeTimerRef.current !== null) {
      window.clearTimeout(badgeTimerRef.current);
      badgeTimerRef.current = null;
    }
    setUnreadNotifications(unread);
    setPendingMatchesCount(pendingMatches);
  }, []);

  const refreshBadges = useCallback(async () => {
    try {
      const [notifRes, matchesRes] = await Promise.all([
        apiRequest<{ unread_count: number }>('/api/v1/notifications?page=1&limit=1'),
        apiRequest<Array<{ status: string }>>('/api/v1/matches?page=1&limit=50')
      ]);
      setUnreadNotifications(notifRes.data.unread_count ?? 0);
      setPendingMatchesCount(
        matchesRes.data.filter((m) =>
          ['detected', 'reviewing', 'accepted'].includes(m.status)
        ).length
      );
    } catch {
      // Non-fatal badge refresh failure
    }
  }, []);

  const verifyTokenAndLoadProfile = useCallback(
    async (accessToken: string | null, options: { force?: boolean; silent?: boolean } = {}) => {
      if (!configured || !backendConfigured || !accessToken) {
        lastVerifiedTokenRef.current = null;
        inFlightTokenRef.current = null;
        if (options.force && configured && !backendConfigured) {
          setError(
            'Backend API URL (VITE_API_BASE_URL) is not configured in Vercel Environment Variables yet.'
          );
        }
        setUser(null);
        setLoading(false);
        return;
      }

      if (!options.force) {
        if (
          lastVerifiedTokenRef.current === accessToken ||
          failedTokenRef.current === accessToken
        ) {
          setLoading(false);
          return;
        }
        if (inFlightTokenRef.current === accessToken) {
          return;
        }
      }

      if (!options.silent && !user) {
        setLoading(true);
      }

      inFlightTokenRef.current = accessToken;
      try {
        setError(null);
        const me = await apiRequest<UserProfile>('/api/v1/me');
        failedTokenRef.current = null;
        lastVerifiedTokenRef.current = accessToken;
        setHasActiveToken(true);
        setUser(me.data);

        // Defer secondary badge calls briefly so /app dashboard can supply them from /dashboard without duplicate API requests
        if (!badgesSyncedRef.current) {
          if (badgeTimerRef.current !== null) {
            window.clearTimeout(badgeTimerRef.current);
          }
          badgeTimerRef.current = window.setTimeout(() => {
            badgeTimerRef.current = null;
            if (!badgesSyncedRef.current) {
              void refreshBadges();
            }
          }, 250);
        }
      } catch (err) {
        lastVerifiedTokenRef.current = null;
        failedTokenRef.current = accessToken;
        setHasActiveToken(false);
        setUser(null);
        const message =
          err instanceof Error ? err.message : 'Unable to verify your session with the backend.';
        // If backend blocked an admin account from using Google OAuth, clear the browser OAuth session
        if (message.toLowerCase().includes('google authentication is restricted')) {
          const supabase = await getSupabaseClient();
          await supabase?.auth.signOut();
        }
        setError(message);
      } finally {
        if (inFlightTokenRef.current === accessToken) {
          inFlightTokenRef.current = null;
        }
        setLoading(false);
      }
    },
    [backendConfigured, configured, refreshBadges, user]
  );

  const ensureAuthSubscription = useCallback(async () => {
    const supabase = await getSupabaseClient();
    if (!supabase) {
      setLoading(false);
      return null;
    }

    if (!authSubscriptionRef.current) {
      const {
        data: { subscription }
      } = supabase.auth.onAuthStateChange((event, session) => {
        if (!session) {
          lastVerifiedTokenRef.current = null;
          failedTokenRef.current = null;
          inFlightTokenRef.current = null;
          badgesSyncedRef.current = false;
          setHasActiveToken(false);
          setUser(null);
          setUnreadNotifications(0);
          setPendingMatchesCount(0);
          setLoading(false);
          return;
        }

        const silent = event === 'TOKEN_REFRESHED' || event === 'INITIAL_SESSION';
        void verifyTokenAndLoadProfile(session.access_token, { silent });
      });
      authSubscriptionRef.current = subscription;
    }

    return supabase;
  }, [verifyTokenAndLoadProfile]);

  const loadAuthenticatedProfile = useCallback(async () => {
    const supabase = await ensureAuthSubscription();
    if (!supabase) {
      setUser(null);
      setLoading(false);
      return;
    }

    const { data: sessionData } = await supabase.auth.getSession();
    await verifyTokenAndLoadProfile(sessionData.session?.access_token ?? null, { force: true });
  }, [ensureAuthSubscription, verifyTokenAndLoadProfile]);

  useEffect(() => {
    if (!configured || !backendConfigured || !hasLikelySupabaseSession()) {
      return () => {
        if (badgeTimerRef.current !== null) {
          window.clearTimeout(badgeTimerRef.current);
        }
        authSubscriptionRef.current?.unsubscribe();
        authSubscriptionRef.current = null;
      };
    }

    let cancelled = false;
    let deferredSubTimer: number | null = null;

    const fastToken = readStoredAccessToken();
    const bindSubscription = () => {
      void ensureAuthSubscription().then(async (supabase) => {
        if (cancelled || !supabase) return;
        const { data } = await supabase.auth.getSession();
        if (cancelled) return;
        const activeToken = data.session?.access_token ?? null;
        setHasActiveToken(Boolean(activeToken));
        await verifyTokenAndLoadProfile(activeToken, {
          silent: Boolean(fastToken)
        });
      });
    };

    queueMicrotask(() => {
      if (cancelled) return;
      if (fastToken) {
        // Verify /api/v1/me immediately via fetch while deferring 233 KB Supabase SDK load until after paint
        void verifyTokenAndLoadProfile(fastToken);
        deferredSubTimer = window.setTimeout(bindSubscription, 1500);
      } else {
        bindSubscription();
      }
    });

    return () => {
      cancelled = true;
      if (deferredSubTimer !== null) {
        window.clearTimeout(deferredSubTimer);
      }
      if (badgeTimerRef.current !== null) {
        window.clearTimeout(badgeTimerRef.current);
      }
      authSubscriptionRef.current?.unsubscribe();
      authSubscriptionRef.current = null;
    };
  }, [backendConfigured, configured, ensureAuthSubscription, verifyTokenAndLoadProfile]);

  // Subscribe to permitted real-time notifications for the signed-in user
  useEffect(() => {
    if (!user) return;

    let active = true;
    let activeClient: SupabaseClient | null = null;
    let channel: RealtimeChannel | null = null;

    const timerId = window.setTimeout(() => {
      void getSupabaseClient().then((supabase) => {
        if (!active || !supabase) return;
        activeClient = supabase;
        channel = supabase
          .channel(`user-notifications-${user.id}`)
          .on(
            'postgres_changes',
            {
              event: '*',
              schema: 'public',
              table: 'notifications',
              filter: `user_id=eq.${user.id}`
            },
            () => {
              void refreshBadges();
            }
          )
          .subscribe();
      });
    }, 1500);

    return () => {
      active = false;
      window.clearTimeout(timerId);
      if (activeClient && channel) {
        void activeClient.removeChannel(channel);
      }
    };
  }, [user, refreshBadges]);

  const signOut = useCallback(async () => {
    const supabase = await getSupabaseClient();
    if (supabase) {
      await supabase.auth.signOut();
    }
    lastVerifiedTokenRef.current = null;
    failedTokenRef.current = null;
    inFlightTokenRef.current = null;
    badgesSyncedRef.current = false;
    setHasActiveToken(false);
    setUser(null);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        hasActiveToken,
        configured,
        backendConfigured,
        unreadNotifications,
        pendingMatchesCount,
        error,
        clearError: () => setError(null),
        refreshUser: loadAuthenticatedProfile,
        refreshBadges,
        syncBadges,
        signOut
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
