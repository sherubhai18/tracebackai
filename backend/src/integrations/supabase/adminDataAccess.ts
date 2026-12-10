import type { SupabaseClient } from '@supabase/supabase-js';
import type { AuditFilterOptions, PlatformAnalyticsSummary } from '../../repositories/types.js';
import type {
  AccountStatus,
  AuditLogRecord,
  DbRole,
  PlatformSettingsRecord,
  ProfileRecord
} from '../../types/domain.js';
import { Errors } from '../../utils/errors.js';
import { buildPlatformAnalyticsSummary, sanitizeSearchTerm } from './supabaseHelpers.js';

/**
 * Encapsulates administrative governance, user provisioning, audit logs,
 * distributed rate-limit buckets, platform settings, and analytics queries.
 */
export class AdminDataAccess {
  constructor(private readonly client: SupabaseClient) {}

  async listProfiles(options: {
    search?: string;
    role?: DbRole;
    page: number;
    limit: number;
  }): Promise<{ items: ProfileRecord[]; total: number; reportCounts: Record<string, number> }> {
    let query = this.client.from('profiles').select('*', { count: 'exact' });
    if (options.role) {
      query = query.eq('role', options.role);
    }
    if (options.search) {
      query = query.ilike('full_name', `%${sanitizeSearchTerm(options.search)}%`);
    }

    const from = (options.page - 1) * options.limit;
    const to = from + options.limit - 1;
    const { data, count, error } = await query
      .order('created_at', { ascending: false })
      .range(from, to);

    if (error) throw Errors.internal('Failed to list users.');

    const profiles = (data ?? []) as ProfileRecord[];
    const emailMap = new Map<string, string>();
    try {
      const { data: authUsers } = await this.client.auth.admin.listUsers({
        page: 1,
        perPage: 1000
      });
      for (const u of authUsers?.users ?? []) {
        if (u.email) emailMap.set(u.id, u.email);
      }
    } catch {
      // Non-fatal if admin auth user list is unavailable
    }

    const reportCounts: Record<string, number> = {};
    if (profiles.length > 0) {
      const ids = profiles.map((p) => p.id);
      const [lostRes, foundRes] = await Promise.all([
        this.client.from('lost_reports').select('user_id').in('user_id', ids),
        this.client.from('found_reports').select('user_id').in('user_id', ids)
      ]);
      for (const row of lostRes.data ?? []) {
        const uid = (row as { user_id: string }).user_id;
        reportCounts[uid] = (reportCounts[uid] ?? 0) + 1;
      }
      for (const row of foundRes.data ?? []) {
        const uid = (row as { user_id: string }).user_id;
        reportCounts[uid] = (reportCounts[uid] ?? 0) + 1;
      }
    }

    return {
      items: profiles.map((p) => ({
        ...p,
        email: emailMap.get(p.id)
      })),
      total: count ?? profiles.length,
      reportCounts
    };
  }

  async updateProfileAdmin(
    userId: string,
    patch: { role?: DbRole; account_status?: AccountStatus }
  ): Promise<ProfileRecord> {
    const updateData: Record<string, unknown> = {};
    if (patch.role !== undefined) updateData.role = patch.role;
    if (patch.account_status !== undefined) updateData.account_status = patch.account_status;

    const { data, error } = await this.client
      .from('profiles')
      .update(updateData)
      .eq('id', userId)
      .select('*')
      .maybeSingle();

    if (error) throw Errors.internal('Failed to update user account.');
    if (!data) throw Errors.notFound('User profile not found.');
    return data as ProfileRecord;
  }

  async findAuthUserByEmail(email: string): Promise<{ id: string; email: string } | null> {
    const target = email.trim().toLowerCase();
    const { data, error } = await this.client.auth.admin.listUsers({ page: 1, perPage: 1000 });
    if (error) throw Errors.internal('Failed to look up user by email.');
    const found = (data?.users ?? []).find((u) => (u.email ?? '').toLowerCase() === target);
    if (!found || !found.email) return null;
    return { id: found.id, email: found.email };
  }

  async createAuditLog(input: {
    actor_user_id: string | null;
    action: string;
    entity_type: string;
    entity_id?: string | null;
    details?: Record<string, unknown>;
    request_id?: string | null;
  }): Promise<AuditLogRecord> {
    const { data, error } = await this.client
      .from('audit_logs')
      .insert({
        actor_user_id: input.actor_user_id,
        action: input.action,
        entity_type: input.entity_type,
        entity_id: input.entity_id ?? null,
        details: input.details ?? {},
        request_id: input.request_id ?? null
      })
      .select('*')
      .single();

    if (error || !data) throw Errors.internal('Failed to write audit log.');
    return data as AuditLogRecord;
  }

  async listAuditLogs(
    options: AuditFilterOptions
  ): Promise<{ items: AuditLogRecord[]; total: number }> {
    let query = this.client.from('audit_logs').select('*', { count: 'exact' });
    if (options.action) query = query.eq('action', options.action);
    if (options.entityType) query = query.eq('entity_type', options.entityType);
    if (options.actorUserId) query = query.eq('actor_user_id', options.actorUserId);
    if (options.search) {
      const s = sanitizeSearchTerm(options.search);
      query = query.or(`action.ilike.%${s}%,entity_type.ilike.%${s}%`);
    }

    const from = (options.page - 1) * options.limit;
    const to = from + options.limit - 1;
    const { data, count, error } = await query
      .order('created_at', { ascending: false })
      .range(from, to);

    if (error) throw Errors.internal('Failed to query audit logs.');
    return { items: (data ?? []) as AuditLogRecord[], total: count ?? 0 };
  }

  async consumeRateLimit(
    bucketKey: string,
    windowSeconds: number,
    maxRequests: number
  ): Promise<{ allowed: boolean; remaining: number; resetAt: string }> {
    const now = new Date();
    const { data: existing } = await this.client
      .from('rate_limit_buckets')
      .select('*')
      .eq('bucket_key', bucketKey)
      .maybeSingle();

    if (!existing) {
      await this.client.from('rate_limit_buckets').upsert({
        bucket_key: bucketKey,
        window_start: now.toISOString(),
        request_count: 1,
        updated_at: now.toISOString()
      });
      return {
        allowed: true,
        remaining: Math.max(0, maxRequests - 1),
        resetAt: new Date(now.getTime() + windowSeconds * 1000).toISOString()
      };
    }

    const row = existing as { window_start: string; request_count: number };
    const windowStart = new Date(row.window_start);
    const windowEndMs = windowStart.getTime() + windowSeconds * 1000;

    if (now.getTime() >= windowEndMs) {
      await this.client
        .from('rate_limit_buckets')
        .update({
          window_start: now.toISOString(),
          request_count: 1,
          updated_at: now.toISOString()
        })
        .eq('bucket_key', bucketKey);
      return {
        allowed: true,
        remaining: Math.max(0, maxRequests - 1),
        resetAt: new Date(now.getTime() + windowSeconds * 1000).toISOString()
      };
    }

    if (row.request_count >= maxRequests) {
      return {
        allowed: false,
        remaining: 0,
        resetAt: new Date(windowEndMs).toISOString()
      };
    }

    const nextCount = row.request_count + 1;
    await this.client
      .from('rate_limit_buckets')
      .update({
        request_count: nextCount,
        updated_at: now.toISOString()
      })
      .eq('bucket_key', bucketKey);

    return {
      allowed: true,
      remaining: Math.max(0, maxRequests - nextCount),
      resetAt: new Date(windowEndMs).toISOString()
    };
  }

  async getPlatformSettings(): Promise<PlatformSettingsRecord> {
    const { data, error } = await this.client
      .from('platform_settings')
      .select('*')
      .eq('id', 'default')
      .maybeSingle();

    if (error || !data) {
      return {
        id: 'default',
        platform_display_name: 'TRACEBACK AI',
        min_candidate_match_score: 40,
        high_match_threshold: 80,
        max_verification_attempts: 3,
        updated_by: null,
        updated_at: new Date().toISOString()
      };
    }

    return data as PlatformSettingsRecord;
  }

  async updatePlatformSettings(
    patch: Partial<
      Pick<
        PlatformSettingsRecord,
        | 'platform_display_name'
        | 'min_candidate_match_score'
        | 'high_match_threshold'
        | 'max_verification_attempts'
      >
    >,
    adminUserId: string
  ): Promise<PlatformSettingsRecord> {
    const { data, error } = await this.client
      .from('platform_settings')
      .upsert(
        {
          id: 'default',
          ...patch,
          updated_by: adminUserId,
          updated_at: new Date().toISOString()
        },
        { onConflict: 'id' }
      )
      .select('*')
      .single();

    if (error || !data) throw Errors.internal('Failed to update platform settings.');
    return data as PlatformSettingsRecord;
  }

  async getPlatformAnalytics(fromIso?: string, toIso?: string): Promise<PlatformAnalyticsSummary> {
    let lostQ = this.client.from('lost_reports').select('category, status, created_at');
    let foundQ = this.client.from('found_reports').select('category, status, created_at');
    let matchQ = this.client.from('matches').select('status, created_at');
    let verQ = this.client.from('verification_sessions').select('status, created_at');
    let recQ = this.client.from('recoveries').select('status, created_at, completed_at');

    if (fromIso) {
      lostQ = lostQ.gte('created_at', fromIso);
      foundQ = foundQ.gte('created_at', fromIso);
      matchQ = matchQ.gte('created_at', fromIso);
      verQ = verQ.gte('created_at', fromIso);
      recQ = recQ.gte('created_at', fromIso);
    }
    if (toIso) {
      lostQ = lostQ.lte('created_at', toIso);
      foundQ = foundQ.lte('created_at', toIso);
      matchQ = matchQ.lte('created_at', toIso);
      verQ = verQ.lte('created_at', toIso);
      recQ = recQ.lte('created_at', toIso);
    }

    const [lostRes, foundRes, matchRes, verRes, recRes] = await Promise.all([
      lostQ,
      foundQ,
      matchQ,
      verQ,
      recQ
    ]);

    return buildPlatformAnalyticsSummary({
      lostRows: (lostRes.data ?? []) as Array<{ category: string; status: string; created_at: string }>,
      foundRows: (foundRes.data ?? []) as Array<{ category: string; status: string; created_at: string }>,
      matchRows: (matchRes.data ?? []) as Array<{ status: string; created_at: string }>,
      verRows: (verRes.data ?? []) as Array<{ status: string; created_at: string }>,
      recRows: (recRes.data ?? []) as Array<{ status: string; created_at: string; completed_at: string | null }>
    });
  }
}
