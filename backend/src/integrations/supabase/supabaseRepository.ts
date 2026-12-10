import { createPublicKey, verify as cryptoVerify, type JsonWebKey, type KeyObject } from 'node:crypto';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type {
  AuditFilterOptions,
  ClaimFilterOptions,
  DataRepository,
  MatchFilterOptions,
  PlatformAnalyticsSummary,
  RecoveryFilterOptions,
  ReportFilterOptions,
  VerificationFilterOptions
} from '../../repositories/types.js';
import type {
  AccountStatus,
  AnalysisStatus,
  AuditLogRecord,
  ClaimRecord,
  DbRole,
  FoundReportRecord,
  ItemAnalysisRecord,
  LostReportRecord,
  MatchRecord,
  NotificationRecord,
  NotificationType,
  PlatformSettingsRecord,
  PrivateCluePayload,
  PrivateItemClueRecord,
  ProfileRecord,
  RecoveryRecord,
  ScoreBreakdown,
  VerificationAnswer,
  VerificationEvaluation,
  VerificationQuestion,
  VerificationSessionRecord,
  VerificationStatus
} from '../../types/domain.js';
import { AppError, Errors } from '../../utils/errors.js';
import { logEvent } from '../../utils/logger.js';

const LOST_REPORT_SORT_ALLOWLIST = new Set([
  'created_at',
  'updated_at',
  'last_seen_at',
  'item_name',
  'status'
]);
const FOUND_REPORT_SORT_ALLOWLIST = new Set([
  'created_at',
  'updated_at',
  'found_at',
  'item_name',
  'status'
]);
const MATCH_SORT_ALLOWLIST = new Set(['score', 'created_at', 'updated_at', 'status']);

function mimeFromPath(objectPath: string): string {
  const lower = objectPath.toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.gif')) return 'image/gif';
  if (lower.endsWith('.avif')) return 'image/avif';
  if (lower.endsWith('.bmp')) return 'image/bmp';
  if (lower.endsWith('.heic')) return 'image/heic';
  if (lower.endsWith('.heif')) return 'image/heif';
  return 'image/jpeg';
}

export class SupabaseRepository implements DataRepository {
  private readonly client: SupabaseClient;
  private readonly supabaseUrl: string;
  private readonly bucket: string;
  private jwksCache: { keys: Map<string, { alg: string; key: KeyObject }>; expiresAt: number } | null = null;
  private jwksFetchPromise: Promise<Map<string, { alg: string; key: KeyObject }>> | null = null;
  private readonly profileCache = new Map<string, { value: ProfileRecord; expiresAt: number }>();
  private readonly signedUrlCache = new Map<string, { url: string | null; expiresAt: number }>();

  constructor(supabaseUrl: string, serviceRoleKey: string, bucket = 'item-photos') {
    this.supabaseUrl = supabaseUrl.replace(/\/+$/, '');
    this.bucket = bucket;
    this.client = createClient(supabaseUrl, serviceRoleKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false
      }
    });
  }

  private async getJwksKeys(forceRefresh = false): Promise<Map<string, { alg: string; key: KeyObject }>> {
    const now = Date.now();
    if (!forceRefresh && this.jwksCache && this.jwksCache.expiresAt > now) {
      return this.jwksCache.keys;
    }
    if (!forceRefresh && this.jwksFetchPromise) {
      return this.jwksFetchPromise;
    }

    this.jwksFetchPromise = (async () => {
      try {
        const res = await fetch(`${this.supabaseUrl}/auth/v1/.well-known/jwks.json`, {
          headers: { Accept: 'application/json' }
        });
        if (!res.ok) {
          return this.jwksCache?.keys ?? new Map();
        }
        const body = (await res.json()) as {
          keys?: Array<JsonWebKey & { kid?: string; alg?: string }>;
        };
        const map = new Map<string, { alg: string; key: KeyObject }>();
        for (const jwk of body.keys ?? []) {
          if (!jwk.kid) continue;
          try {
            const key = createPublicKey({ key: jwk, format: 'jwk' });
            map.set(jwk.kid, { alg: jwk.alg ?? 'ES256', key });
          } catch {
            // Skip malformed JWK entry
          }
        }
        this.jwksCache = { keys: map, expiresAt: Date.now() + 10 * 60 * 1000 };
        return map;
      } catch {
        return this.jwksCache?.keys ?? new Map();
      } finally {
        this.jwksFetchPromise = null;
      }
    })();

    return this.jwksFetchPromise;
  }

  private resolveAuthMethodFromClaims(
    payload: {
      amr?: Array<{ method?: string; provider?: string }>;
      app_metadata?: { provider?: string };
    }
  ): 'password' | 'google' | 'other' {
    const amr = payload.amr ?? [];
    const hasGoogleAmr = amr.some(
      (entry) =>
        entry.provider === 'google' ||
        (entry.method === 'oauth' && payload.app_metadata?.provider === 'google')
    );
    const hasPasswordAmr = amr.some((entry) => entry.method === 'password');
    if (hasGoogleAmr && !hasPasswordAmr) {
      return 'google';
    }
    if (!hasPasswordAmr && payload.app_metadata?.provider === 'google') {
      return 'google';
    }
    return 'password';
  }

  async verifyAccessToken(
    token: string
  ): Promise<{ userId: string; email: string; authMethod: 'password' | 'google' | 'other' } | null> {
    // Attempt fast asymmetric cryptographic verification via Supabase JWKS before network fallback
    const parts = token.split('.');
    if (parts.length === 3 && parts[0] && parts[1] && parts[2]) {
      try {
        const header = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8')) as {
          alg?: string;
          kid?: string;
        };
        if (header.kid && (header.alg === 'ES256' || header.alg === 'RS256')) {
          let keys = await this.getJwksKeys(false);
          let entry = keys.get(header.kid);
          if (!entry) {
            keys = await this.getJwksKeys(true);
            entry = keys.get(header.kid);
          }

          if (entry) {
            const signingInput = Buffer.from(`${parts[0]}.${parts[1]}`, 'utf8');
            const signature = Buffer.from(parts[2], 'base64url');
            const validSig =
              header.alg === 'ES256'
                ? cryptoVerify(
                    'sha256',
                    signingInput,
                    { key: entry.key, dsaEncoding: 'ieee-p1363' },
                    signature
                  )
                : cryptoVerify('sha256', signingInput, entry.key, signature);

            if (!validSig) {
              return null;
            }

            const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')) as {
              sub?: string;
              email?: string;
              exp?: number;
              nbf?: number;
              iss?: string;
              amr?: Array<{ method?: string; provider?: string }>;
              app_metadata?: { provider?: string };
            };

            const nowSec = Math.floor(Date.now() / 1000);
            if (!payload.sub || typeof payload.exp !== 'number' || payload.exp <= nowSec) {
              return null;
            }
            if (typeof payload.nbf === 'number' && payload.nbf > nowSec) {
              return null;
            }
            if (payload.iss && payload.iss !== `${this.supabaseUrl}/auth/v1`) {
              return null;
            }

            return {
              userId: payload.sub,
              email: payload.email ?? '',
              authMethod: this.resolveAuthMethodFromClaims(payload)
            };
          }
        }
      } catch {
        // Fall through to remote auth.getUser verification for non-JWKS or malformed header tokens
      }
    }

    const { data, error } = await this.client.auth.getUser(token);
    if (error) {
      const msg = error.message || '';
      if (
        error.name === 'AuthRetryableFetchError' ||
        error.status === 0 ||
        msg.toLowerCase().includes('fetch failed')
      ) {
        logEvent('error', 'Backend failed to reach Supabase Auth service', {
          errorName: error.name,
          errorMessage: msg
        });
        throw new AppError(
          503,
          'SERVICE_NOT_CONFIGURED',
          'Backend server cannot reach Supabase Auth over the current network/DNS. Switch OS DNS to 1.1.1.1 / 8.8.8.8 or enable a VPN/hotspot without ISP blocking.'
        );
      }
      return null;
    }
    if (!data.user) {
      return null;
    }

    let authMethod: 'password' | 'google' | 'other' = 'password';
    try {
      if (parts.length === 3 && parts[1]) {
        const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')) as {
          amr?: Array<{ method?: string; provider?: string }>;
          app_metadata?: { provider?: string };
        };
        authMethod = this.resolveAuthMethodFromClaims({
          amr: payload.amr,
          app_metadata: payload.app_metadata ?? data.user.app_metadata
        });
      }
    } catch {
      if (data.user.app_metadata?.provider === 'google') {
        authMethod = 'google';
      }
    }

    return {
      userId: data.user.id,
      email: data.user.email ?? '',
      authMethod
    };
  }

  async getProfileById(userId: string): Promise<ProfileRecord | null> {
    const now = Date.now();
    const cached = this.profileCache.get(userId);
    if (cached && cached.expiresAt > now) {
      return cached.value;
    }

    const { data, error } = await this.client
      .from('profiles')
      .select('*')
      .eq('id', userId)
      .maybeSingle();

    if (error) throw Errors.internal('Failed to load user profile.');
    if (!data) return null;
    const profile = data as ProfileRecord;
    this.profileCache.set(userId, { value: profile, expiresAt: now + 15_000 });
    return profile;
  }

  async ensureProfile(userId: string, email: string, fullName: string): Promise<ProfileRecord> {
    const existing = await this.getProfileById(userId);
    if (existing) {
      return { ...existing, email };
    }

    const safeName = fullName.trim() || email.split('@')[0] || 'New User';
    const { data, error } = await this.client
      .from('profiles')
      .insert({
        id: userId,
        full_name: safeName.slice(0, 120),
        role: 'user'
      })
      .select('*')
      .single();

    if (error) {
      // Handle race condition if trigger created profile concurrently
      this.profileCache.delete(userId);
      const retried = await this.getProfileById(userId);
      if (retried) return { ...retried, email };
      throw Errors.internal('Failed to initialize user profile.');
    }

    const profile = data as ProfileRecord;
    this.profileCache.set(userId, { value: profile, expiresAt: Date.now() + 15_000 });
    return { ...profile, email };
  }

  async updateProfileFields(
    userId: string,
    patch: { full_name?: string; avatar_path?: string | null }
  ): Promise<ProfileRecord> {
    const updateData: Record<string, unknown> = {};
    if (patch.full_name !== undefined) updateData.full_name = patch.full_name;
    if (patch.avatar_path !== undefined) updateData.avatar_path = patch.avatar_path;

    const { data, error } = await this.client
      .from('profiles')
      .update(updateData)
      .eq('id', userId)
      .select('*')
      .single();

    if (error || !data) throw Errors.internal('Failed to update profile.');
    const profile = data as ProfileRecord;
    this.profileCache.set(userId, { value: profile, expiresAt: Date.now() + 15_000 });
    return profile;
  }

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
      query = query.ilike('full_name', `%${options.search}%`);
    }

    const from = (options.page - 1) * options.limit;
    const to = from + options.limit - 1;
    const { data, count, error } = await query
      .order('created_at', { ascending: false })
      .range(from, to);

    if (error) throw Errors.internal('Failed to list users.');

    const profiles = (data ?? []) as ProfileRecord[];

    // Attach emails from auth.admin safely without exposing sensitive fields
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
    const profile = data as ProfileRecord;
    this.profileCache.delete(userId);
    return profile;
  }

  async findAuthUserByEmail(email: string): Promise<{ id: string; email: string } | null> {
    const target = email.trim().toLowerCase();
    const { data, error } = await this.client.auth.admin.listUsers({ page: 1, perPage: 1000 });
    if (error) throw Errors.internal('Failed to look up user by email.');
    const found = (data?.users ?? []).find((u) => (u.email ?? '').toLowerCase() === target);
    if (!found || !found.email) return null;
    return { id: found.id, email: found.email };
  }

  async createLostReport(input: {
    id?: string;
    user_id: string;
    item_name: string;
    category: string;
    brand: string | null;
    colour: string | null;
    description: string;
    visible_characteristics: string | null;
    last_seen_location: string;
    last_seen_lat: number | null;
    last_seen_lng: number | null;
    last_seen_at: string;
    image_path: string;
  }): Promise<LostReportRecord> {
    const { data, error } = await this.client
      .from('lost_reports')
      .insert(input)
      .select('*')
      .single();

    if (error || !data) throw Errors.internal('Failed to create lost report.');
    return data as LostReportRecord;
  }

  async listLostReports(
    options: ReportFilterOptions
  ): Promise<{ items: LostReportRecord[]; total: number }> {
    let query = this.client.from('lost_reports').select('*', { count: 'exact' });
    if (options.userId) query = query.eq('user_id', options.userId);
    if (options.status) query = query.eq('status', options.status);
    if (options.category) query = query.eq('category', options.category);
    if (options.createdFrom) query = query.gte('created_at', options.createdFrom);
    if (options.createdTo) query = query.lte('created_at', options.createdTo);
    if (options.search) {
      const s = options.search.replace(/[%_]/g, '');
      query = query.or(
        `item_name.ilike.%${s}%,brand.ilike.%${s}%,description.ilike.%${s}%,last_seen_location.ilike.%${s}%`
      );
    }

    const sortBy = LOST_REPORT_SORT_ALLOWLIST.has(options.sortBy ?? '')
      ? options.sortBy!
      : 'created_at';
    const ascending = options.sortOrder === 'asc';
    const from = (options.page - 1) * options.limit;
    const to = from + options.limit - 1;

    const { data, count, error } = await query
      .order(sortBy, { ascending })
      .range(from, to);

    if (error) throw Errors.internal('Failed to query lost reports.');
    return { items: (data ?? []) as LostReportRecord[], total: count ?? 0 };
  }

  async getLostReportById(id: string): Promise<LostReportRecord | null> {
    const { data, error } = await this.client
      .from('lost_reports')
      .select('*')
      .eq('id', id)
      .maybeSingle();

    if (error) throw Errors.internal('Failed to load lost report.');
    return (data as LostReportRecord) ?? null;
  }

  async updateLostReport(
    id: string,
    patch: Partial<
      Pick<
        LostReportRecord,
        | 'item_name'
        | 'category'
        | 'brand'
        | 'colour'
        | 'description'
        | 'visible_characteristics'
        | 'last_seen_location'
        | 'last_seen_lat'
        | 'last_seen_lng'
        | 'last_seen_at'
        | 'status'
        | 'analysis_status'
      >
    >
  ): Promise<LostReportRecord> {
    const { data, error } = await this.client
      .from('lost_reports')
      .update(patch)
      .eq('id', id)
      .select('*')
      .maybeSingle();

    if (error) throw Errors.internal('Failed to update lost report.');
    if (!data) throw Errors.notFound('Lost report not found.');
    return data as LostReportRecord;
  }

  async upsertPrivateClues(
    lostReportId: string,
    cluePayload: PrivateCluePayload
  ): Promise<PrivateItemClueRecord> {
    const { data, error } = await this.client
      .from('private_item_clues')
      .upsert(
        {
          lost_report_id: lostReportId,
          clue_payload: cluePayload
        },
        { onConflict: 'lost_report_id' }
      )
      .select('*')
      .single();

    if (error || !data) throw Errors.internal('Failed to save private verification clues.');
    return data as PrivateItemClueRecord;
  }

  async getPrivateClues(lostReportId: string): Promise<PrivateItemClueRecord | null> {
    const { data, error } = await this.client
      .from('private_item_clues')
      .select('*')
      .eq('lost_report_id', lostReportId)
      .maybeSingle();

    if (error) throw Errors.internal('Failed to retrieve private verification clues.');
    return (data as PrivateItemClueRecord) ?? null;
  }

  async createFoundReport(input: {
    id?: string;
    user_id: string;
    item_name: string | null;
    category: string;
    brand: string | null;
    colour: string | null;
    description: string;
    visible_characteristics: string | null;
    found_location: string;
    found_lat: number | null;
    found_lng: number | null;
    found_at: string;
    image_path: string;
    custody_notes: string | null;
  }): Promise<FoundReportRecord> {
    const { data, error } = await this.client
      .from('found_reports')
      .insert(input)
      .select('*')
      .single();

    if (error || !data) throw Errors.internal('Failed to create found report.');
    return data as FoundReportRecord;
  }

  async listFoundReports(
    options: ReportFilterOptions
  ): Promise<{ items: FoundReportRecord[]; total: number }> {
    let query = this.client.from('found_reports').select('*', { count: 'exact' });
    if (options.userId) query = query.eq('user_id', options.userId);
    if (options.status) query = query.eq('status', options.status);
    if (options.category) query = query.eq('category', options.category);
    if (options.createdFrom) query = query.gte('created_at', options.createdFrom);
    if (options.createdTo) query = query.lte('created_at', options.createdTo);
    if (options.search) {
      const s = options.search.replace(/[%_]/g, '');
      query = query.or(
        `item_name.ilike.%${s}%,brand.ilike.%${s}%,description.ilike.%${s}%,found_location.ilike.%${s}%`
      );
    }

    const sortBy = FOUND_REPORT_SORT_ALLOWLIST.has(options.sortBy ?? '')
      ? options.sortBy!
      : 'created_at';
    const ascending = options.sortOrder === 'asc';
    const from = (options.page - 1) * options.limit;
    const to = from + options.limit - 1;

    const { data, count, error } = await query
      .order(sortBy, { ascending })
      .range(from, to);

    if (error) throw Errors.internal('Failed to query found reports.');
    return { items: (data ?? []) as FoundReportRecord[], total: count ?? 0 };
  }

  async getFoundReportById(id: string): Promise<FoundReportRecord | null> {
    const { data, error } = await this.client
      .from('found_reports')
      .select('*')
      .eq('id', id)
      .maybeSingle();

    if (error) throw Errors.internal('Failed to load found report.');
    return (data as FoundReportRecord) ?? null;
  }

  async updateFoundReport(
    id: string,
    patch: Partial<
      Pick<
        FoundReportRecord,
        | 'item_name'
        | 'category'
        | 'brand'
        | 'colour'
        | 'description'
        | 'visible_characteristics'
        | 'found_location'
        | 'found_lat'
        | 'found_lng'
        | 'found_at'
        | 'custody_notes'
        | 'status'
        | 'analysis_status'
      >
    >
  ): Promise<FoundReportRecord> {
    const { data, error } = await this.client
      .from('found_reports')
      .update(patch)
      .eq('id', id)
      .select('*')
      .maybeSingle();

    if (error) throw Errors.internal('Failed to update found report.');
    if (!data) throw Errors.notFound('Found report not found.');
    return data as FoundReportRecord;
  }

  async createSignedUploadUrl(
    objectPath: string
  ): Promise<{ signedUrl: string; token?: string; path: string }> {
    const { data, error } = await this.client.storage
      .from(this.bucket)
      .createSignedUploadUrl(objectPath);

    if (error || !data) {
      throw Errors.storageUnavailable('Could not issue signed upload URL.');
    }
    return {
      signedUrl: data.signedUrl,
      token: data.token,
      path: data.path
    };
  }

  async objectExists(objectPath: string): Promise<boolean> {
    const parts = objectPath.split('/');
    const fileName = parts.pop();
    const folder = parts.join('/');
    if (!fileName) return false;

    const { data, error } = await this.client.storage
      .from(this.bucket)
      .list(folder, { search: fileName, limit: 10 });

    if (error || !data) return false;
    return data.some((entry) => entry.name === fileName);
  }

  async createSignedReadUrl(objectPath: string, expiresInSeconds = 300): Promise<string | null> {
    if (!objectPath) return null;
    const cacheKey = `${objectPath}:${expiresInSeconds}`;
    const now = Date.now();
    const cached = this.signedUrlCache.get(cacheKey);
    if (cached && cached.expiresAt > now) {
      return cached.url;
    }

    const { data, error } = await this.client.storage
      .from(this.bucket)
      .createSignedUrl(objectPath, expiresInSeconds);

    const url = error || !data ? null : data.signedUrl;
    if (url) {
      const ttlMs = Math.min(60_000, Math.max(5_000, Math.floor(expiresInSeconds * 250)));
      this.signedUrlCache.set(cacheKey, { url, expiresAt: now + ttlMs });
    }
    return url;
  }

  async downloadImageBytes(
    objectPath: string
  ): Promise<{ buffer: Buffer; mimeType: string } | null> {
    const { data, error } = await this.client.storage.from(this.bucket).download(objectPath);
    if (error || !data) return null;
    const arrayBuffer = await data.arrayBuffer();
    return {
      buffer: Buffer.from(arrayBuffer),
      mimeType: data.type || mimeFromPath(objectPath)
    };
  }

  async createItemAnalysis(input: {
    report_type: 'lost' | 'found';
    report_id: string;
    provider: string;
    model_name: string | null;
    extracted_attributes: Record<string, unknown>;
    uncertainty: string[];
    raw_response_metadata: Record<string, unknown>;
    status: AnalysisStatus;
    error_code: string | null;
  }): Promise<ItemAnalysisRecord> {
    const { data, error } = await this.client
      .from('item_analyses')
      .insert(input)
      .select('*')
      .single();

    if (error || !data) throw Errors.internal('Failed to persist item analysis.');
    return data as ItemAnalysisRecord;
  }

  async getLatestAnalysis(
    reportType: 'lost' | 'found',
    reportId: string
  ): Promise<ItemAnalysisRecord | null> {
    const { data, error } = await this.client
      .from('item_analyses')
      .select('*')
      .eq('report_type', reportType)
      .eq('report_id', reportId)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error) throw Errors.internal('Failed to load item analysis.');
    return (data as ItemAnalysisRecord) ?? null;
  }

  async upsertMatch(input: {
    lost_report_id: string;
    found_report_id: string;
    score: number;
    score_breakdown: ScoreBreakdown;
    matching_attributes: string[];
    conflicting_attributes: string[];
    explanation: string;
    algorithm_version: string;
  }): Promise<{ match: MatchRecord; created: boolean }> {
    const { data: existing } = await this.client
      .from('matches')
      .select('*')
      .eq('lost_report_id', input.lost_report_id)
      .eq('found_report_id', input.found_report_id)
      .maybeSingle();

    if (existing) {
      const { data: updated, error } = await this.client
        .from('matches')
        .update({
          score: input.score,
          score_breakdown: input.score_breakdown,
          matching_attributes: input.matching_attributes,
          conflicting_attributes: input.conflicting_attributes,
          explanation: input.explanation,
          algorithm_version: input.algorithm_version
        })
        .eq('id', (existing as MatchRecord).id)
        .select('*')
        .single();

      if (error || !updated) throw Errors.internal('Failed to update existing candidate match.');
      return { match: updated as MatchRecord, created: false };
    }

    const { data: createdRow, error } = await this.client
      .from('matches')
      .insert(input)
      .select('*')
      .single();

    if (error || !createdRow) throw Errors.internal('Failed to create candidate match.');
    return { match: createdRow as MatchRecord, created: true };
  }

  async listMatches(
    options: MatchFilterOptions
  ): Promise<{ items: MatchRecord[]; total: number }> {
    let participantLostIds: string[] | null = null;
    let participantFoundIds: string[] | null = null;

    if (options.participantUserId) {
      const [lostRes, foundRes] = await Promise.all([
        this.client.from('lost_reports').select('id').eq('user_id', options.participantUserId),
        this.client.from('found_reports').select('id').eq('user_id', options.participantUserId)
      ]);
      participantLostIds = (lostRes.data ?? []).map((r) => (r as { id: string }).id);
      participantFoundIds = (foundRes.data ?? []).map((r) => (r as { id: string }).id);

      if (participantLostIds.length === 0 && participantFoundIds.length === 0) {
        return { items: [], total: 0 };
      }
    }

    let query = this.client.from('matches').select('*', { count: 'exact' });
    if (options.status) query = query.eq('status', options.status);
    if (options.minScore !== undefined) query = query.gte('score', options.minScore);
    if (options.maxScore !== undefined) query = query.lte('score', options.maxScore);

    if (participantLostIds !== null && participantFoundIds !== null) {
      const orParts: string[] = [];
      if (participantLostIds.length > 0) {
        orParts.push(`lost_report_id.in.(${participantLostIds.join(',')})`);
      }
      if (participantFoundIds.length > 0) {
        orParts.push(`found_report_id.in.(${participantFoundIds.join(',')})`);
      }
      query = query.or(orParts.join(','));
    }

    const sortBy = MATCH_SORT_ALLOWLIST.has(options.sortBy ?? '') ? options.sortBy! : 'score';
    const ascending = options.sortOrder === 'asc';
    const from = (options.page - 1) * options.limit;
    const to = from + options.limit - 1;

    const { data, count, error } = await query
      .order(sortBy, { ascending })
      .range(from, to);

    if (error) throw Errors.internal('Failed to query candidate matches.');
    return { items: (data ?? []) as MatchRecord[], total: count ?? 0 };
  }

  async getMatchById(id: string): Promise<MatchRecord | null> {
    const { data, error } = await this.client
      .from('matches')
      .select('*')
      .eq('id', id)
      .maybeSingle();

    if (error) throw Errors.internal('Failed to load match.');
    return (data as MatchRecord) ?? null;
  }

  async updateMatch(
    id: string,
    patch: Partial<Pick<MatchRecord, 'status' | 'reviewed_by' | 'reviewed_at' | 'review_reason'>>
  ): Promise<MatchRecord> {
    const { data, error } = await this.client
      .from('matches')
      .update(patch)
      .eq('id', id)
      .select('*')
      .maybeSingle();

    if (error) throw Errors.internal('Failed to update match.');
    if (!data) throw Errors.notFound('Match not found.');
    return data as MatchRecord;
  }

  async createClaim(input: {
    match_id: string;
    claimant_user_id: string;
    submitted_note: string | null;
  }): Promise<ClaimRecord> {
    const { data, error } = await this.client
      .from('claims')
      .insert(input)
      .select('*')
      .single();

    if (error) {
      if (error.code === '23505') {
        throw Errors.duplicateClaim();
      }
      throw Errors.internal('Failed to create claim.');
    }
    return data as ClaimRecord;
  }

  async listClaims(options: ClaimFilterOptions): Promise<{ items: ClaimRecord[]; total: number }> {
    let query = this.client.from('claims').select('*', { count: 'exact' });
    if (options.claimantUserId) query = query.eq('claimant_user_id', options.claimantUserId);
    if (options.matchId) query = query.eq('match_id', options.matchId);
    if (options.status) query = query.eq('status', options.status);

    const from = (options.page - 1) * options.limit;
    const to = from + options.limit - 1;
    const { data, count, error } = await query
      .order('created_at', { ascending: false })
      .range(from, to);

    if (error) throw Errors.internal('Failed to query claims.');
    return { items: (data ?? []) as ClaimRecord[], total: count ?? 0 };
  }

  async getClaimById(id: string): Promise<ClaimRecord | null> {
    const { data, error } = await this.client
      .from('claims')
      .select('*')
      .eq('id', id)
      .maybeSingle();

    if (error) throw Errors.internal('Failed to load claim.');
    return (data as ClaimRecord) ?? null;
  }

  async getActiveClaimForUserAndMatch(
    matchId: string,
    claimantUserId: string
  ): Promise<ClaimRecord | null> {
    const { data, error } = await this.client
      .from('claims')
      .select('*')
      .eq('match_id', matchId)
      .eq('claimant_user_id', claimantUserId)
      .not('status', 'in', '("rejected","withdrawn","completed")')
      .maybeSingle();

    if (error) throw Errors.internal('Failed to check existing claims.');
    return (data as ClaimRecord) ?? null;
  }

  async updateClaim(
    id: string,
    patch: Partial<Pick<ClaimRecord, 'status' | 'review_reason' | 'reviewed_by' | 'reviewed_at'>>
  ): Promise<ClaimRecord> {
    const { data, error } = await this.client
      .from('claims')
      .update(patch)
      .eq('id', id)
      .select('*')
      .maybeSingle();

    if (error) throw Errors.internal('Failed to update claim.');
    if (!data) throw Errors.notFound('Claim not found.');
    return data as ClaimRecord;
  }

  async createVerificationSession(input: {
    claim_id: string;
    questions: VerificationQuestion[];
    attempt_number: number;
  }): Promise<VerificationSessionRecord> {
    const { data, error } = await this.client
      .from('verification_sessions')
      .insert({
        claim_id: input.claim_id,
        questions: input.questions,
        attempt_number: input.attempt_number
      })
      .select('*')
      .single();

    if (error || !data) throw Errors.internal('Failed to start verification session.');
    return data as VerificationSessionRecord;
  }

  async listVerificationSessions(
    options: VerificationFilterOptions
  ): Promise<{ items: VerificationSessionRecord[]; total: number }> {
    let query = this.client.from('verification_sessions').select('*', { count: 'exact' });
    if (options.claimId) query = query.eq('claim_id', options.claimId);
    if (options.status) query = query.eq('status', options.status);

    const from = (options.page - 1) * options.limit;
    const to = from + options.limit - 1;
    const { data, count, error } = await query
      .order('created_at', { ascending: false })
      .range(from, to);

    if (error) throw Errors.internal('Failed to query verification sessions.');
    return { items: (data ?? []) as VerificationSessionRecord[], total: count ?? 0 };
  }

  async getVerificationSessionById(id: string): Promise<VerificationSessionRecord | null> {
    const { data, error } = await this.client
      .from('verification_sessions')
      .select('*')
      .eq('id', id)
      .maybeSingle();

    if (error) throw Errors.internal('Failed to load verification session.');
    return (data as VerificationSessionRecord) ?? null;
  }

  async getVerificationSessionsByClaimId(claimId: string): Promise<VerificationSessionRecord[]> {
    const { data, error } = await this.client
      .from('verification_sessions')
      .select('*')
      .eq('claim_id', claimId)
      .order('created_at', { ascending: false });

    if (error) throw Errors.internal('Failed to load verification sessions.');
    return (data ?? []) as VerificationSessionRecord[];
  }

  async updateVerificationSession(
    id: string,
    patch: Partial<{
      status: VerificationStatus;
      answers: VerificationAnswer[];
      evaluation: VerificationEvaluation | Record<string, unknown>;
      completed_at: string | null;
    }>
  ): Promise<VerificationSessionRecord> {
    const { data, error } = await this.client
      .from('verification_sessions')
      .update(patch)
      .eq('id', id)
      .select('*')
      .maybeSingle();

    if (error) throw Errors.internal('Failed to update verification session.');
    if (!data) throw Errors.notFound('Verification session not found.');
    return data as VerificationSessionRecord;
  }

  async createRecovery(input: {
    claim_id: string;
    coordinator_user_id?: string | null;
    handover_location?: string | null;
    handover_scheduled_at?: string | null;
    handover_notes?: string | null;
  }): Promise<RecoveryRecord> {
    const { data, error } = await this.client
      .from('recoveries')
      .insert(input)
      .select('*')
      .single();

    if (error || !data) throw Errors.internal('Failed to create recovery record.');
    return data as RecoveryRecord;
  }

  async listRecoveries(
    options: RecoveryFilterOptions
  ): Promise<{ items: RecoveryRecord[]; total: number }> {
    let claimIdsFilter: string[] | null = null;
    if (options.participantUserId) {
      const [claimantClaims, foundReports] = await Promise.all([
        this.client.from('claims').select('id').eq('claimant_user_id', options.participantUserId),
        this.client.from('found_reports').select('id').eq('user_id', options.participantUserId)
      ]);
      const directClaimIds = (claimantClaims.data ?? []).map((c) => (c as { id: string }).id);
      const foundIds = (foundReports.data ?? []).map((f) => (f as { id: string }).id);

      let finderClaimIds: string[] = [];
      if (foundIds.length > 0) {
        const { data: mRows } = await this.client
          .from('matches')
          .select('id')
          .in('found_report_id', foundIds);
        const matchIds = (mRows ?? []).map((m) => (m as { id: string }).id);
        if (matchIds.length > 0) {
          const { data: cRows } = await this.client
            .from('claims')
            .select('id')
            .in('match_id', matchIds);
          finderClaimIds = (cRows ?? []).map((c) => (c as { id: string }).id);
        }
      }

      claimIdsFilter = Array.from(new Set([...directClaimIds, ...finderClaimIds]));
      if (claimIdsFilter.length === 0) {
        return { items: [], total: 0 };
      }
    }

    let query = this.client.from('recoveries').select('*', { count: 'exact' });
    if (options.status) query = query.eq('status', options.status);
    if (claimIdsFilter) query = query.in('claim_id', claimIdsFilter);

    const from = (options.page - 1) * options.limit;
    const to = from + options.limit - 1;
    const { data, count, error } = await query
      .order('updated_at', { ascending: false })
      .range(from, to);

    if (error) throw Errors.internal('Failed to query recoveries.');
    return { items: (data ?? []) as RecoveryRecord[], total: count ?? 0 };
  }

  async getRecoveryById(id: string): Promise<RecoveryRecord | null> {
    const { data, error } = await this.client
      .from('recoveries')
      .select('*')
      .eq('id', id)
      .maybeSingle();

    if (error) throw Errors.internal('Failed to load recovery record.');
    return (data as RecoveryRecord) ?? null;
  }

  async getRecoveryByClaimId(claimId: string): Promise<RecoveryRecord | null> {
    const { data, error } = await this.client
      .from('recoveries')
      .select('*')
      .eq('claim_id', claimId)
      .maybeSingle();

    if (error) throw Errors.internal('Failed to load recovery record for claim.');
    return (data as RecoveryRecord) ?? null;
  }

  async updateRecovery(
    id: string,
    patch: Partial<
      Pick<
        RecoveryRecord,
        | 'coordinator_user_id'
        | 'status'
        | 'handover_location'
        | 'handover_scheduled_at'
        | 'handover_notes'
        | 'handed_over_at'
        | 'completed_at'
      >
    >
  ): Promise<RecoveryRecord> {
    const { data, error } = await this.client
      .from('recoveries')
      .update(patch)
      .eq('id', id)
      .select('*')
      .maybeSingle();

    if (error) throw Errors.internal('Failed to update recovery record.');
    if (!data) throw Errors.notFound('Recovery case not found.');
    return data as RecoveryRecord;
  }

  async createNotification(input: {
    user_id: string;
    type: NotificationType;
    title: string;
    body: string;
    related_entity_type?: string | null;
    related_entity_id?: string | null;
  }): Promise<NotificationRecord> {
    const { data, error } = await this.client
      .from('notifications')
      .insert(input)
      .select('*')
      .single();

    if (error || !data) throw Errors.internal('Failed to create notification.');
    return data as NotificationRecord;
  }

  async listNotifications(
    userId: string,
    page: number,
    limit: number
  ): Promise<{ items: NotificationRecord[]; total: number; unreadCount: number }> {
    const from = (page - 1) * limit;
    const to = from + limit - 1;
    const [listRes, unreadRes] = await Promise.all([
      this.client
        .from('notifications')
        .select('*', { count: 'exact' })
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
        .range(from, to),
      this.client
        .from('notifications')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', userId)
        .is('read_at', null)
    ]);

    if (listRes.error) throw Errors.internal('Failed to query notifications.');
    return {
      items: (listRes.data ?? []) as NotificationRecord[],
      total: listRes.count ?? 0,
      unreadCount: unreadRes.count ?? 0
    };
  }

  async getNotificationById(id: string): Promise<NotificationRecord | null> {
    const { data, error } = await this.client
      .from('notifications')
      .select('*')
      .eq('id', id)
      .maybeSingle();

    if (error) throw Errors.internal('Failed to load notification.');
    return (data as NotificationRecord) ?? null;
  }

  async markNotificationRead(id: string, userId: string): Promise<NotificationRecord | null> {
    const { data, error } = await this.client
      .from('notifications')
      .update({ read_at: new Date().toISOString() })
      .eq('id', id)
      .eq('user_id', userId)
      .select('*')
      .maybeSingle();

    if (error) throw Errors.internal('Failed to mark notification read.');
    return (data as NotificationRecord) ?? null;
  }

  async markAllNotificationsRead(userId: string): Promise<number> {
    const { data, error } = await this.client
      .from('notifications')
      .update({ read_at: new Date().toISOString() })
      .eq('user_id', userId)
      .is('read_at', null)
      .select('id');

    if (error) throw Errors.internal('Failed to mark notifications read.');
    return (data ?? []).length;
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
      const s = options.search.replace(/[%_]/g, '');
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

  async getIdempotencyRecord(
    userId: string,
    operation: string,
    idempotencyKey: string
  ): Promise<{ request_hash: string; status_code: number; response_body: unknown } | null> {
    const { data, error } = await this.client
      .from('idempotency_keys')
      .select('request_hash, status_code, response_body, expires_at')
      .eq('user_id', userId)
      .eq('operation', operation)
      .eq('idempotency_key', idempotencyKey)
      .maybeSingle();

    if (error || !data) return null;
    if (new Date((data as { expires_at: string }).expires_at).getTime() < Date.now()) {
      return null;
    }
    return data as { request_hash: string; status_code: number; response_body: unknown };
  }

  async saveIdempotencyRecord(input: {
    user_id: string;
    operation: string;
    idempotency_key: string;
    request_hash: string;
    status_code: number;
    response_body: unknown;
  }): Promise<void> {
    await this.client.from('idempotency_keys').upsert(input, {
      onConflict: 'user_id,operation,idempotency_key'
    });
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

    const lostRows = (lostRes.data ?? []) as Array<{ category: string; status: string; created_at: string }>;
    const foundRows = (foundRes.data ?? []) as Array<{ category: string; status: string; created_at: string }>;
    const matchRows = (matchRes.data ?? []) as Array<{ status: string; created_at: string }>;
    const verRows = (verRes.data ?? []) as Array<{ status: string; created_at: string }>;
    const recRows = (recRes.data ?? []) as Array<{ status: string; created_at: string; completed_at: string | null }>;

    const catCounts = new Map<string, number>();
    const trendMap = new Map<string, { lost: number; found: number }>();

    for (const r of lostRows) {
      const cat = r.category.toLowerCase();
      catCounts.set(cat, (catCounts.get(cat) ?? 0) + 1);
      const day = r.created_at.slice(0, 10);
      const cur = trendMap.get(day) ?? { lost: 0, found: 0 };
      cur.lost += 1;
      trendMap.set(day, cur);
    }
    for (const r of foundRows) {
      const cat = r.category.toLowerCase();
      catCounts.set(cat, (catCounts.get(cat) ?? 0) + 1);
      const day = r.created_at.slice(0, 10);
      const cur = trendMap.get(day) ?? { lost: 0, found: 0 };
      cur.found += 1;
      trendMap.set(day, cur);
    }

    const matchStatusMap = new Map<string, number>();
    for (const m of matchRows) {
      matchStatusMap.set(m.status, (matchStatusMap.get(m.status) ?? 0) + 1);
    }

    const verStatusMap = new Map<string, number>();
    for (const v of verRows) {
      verStatusMap.set(v.status, (verStatusMap.get(v.status) ?? 0) + 1);
    }

    const recTrendMap = new Map<string, number>();
    for (const rec of recRows) {
      const day = (rec.completed_at ?? rec.created_at).slice(0, 10);
      recTrendMap.set(day, (recTrendMap.get(day) ?? 0) + 1);
    }

    return {
      total_reports: lostRows.length + foundRows.length,
      total_lost_reports: lostRows.length,
      total_found_reports: foundRows.length,
      potential_matches: matchRows.length,
      pending_verifications: verRows.filter((v) =>
        ['in_progress', 'more_information_required', 'review_required'].includes(v.status)
      ).length,
      active_recoveries: recRows.filter((r) =>
        ['pending', 'arranged', 'handed_over', 'disputed'].includes(r.status)
      ).length,
      recovered_items: recRows.filter((r) => ['recovered', 'closed'].includes(r.status)).length,
      reports_by_category: Array.from(catCounts.entries()).map(([category, count]) => ({
        category,
        count
      })),
      reports_trend: Array.from(trendMap.entries())
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([date, vals]) => ({ date, ...vals })),
      recovery_trend: Array.from(recTrendMap.entries())
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([date, count]) => ({ date, count })),
      match_outcomes: Array.from(matchStatusMap.entries()).map(([status, count]) => ({
        status,
        count
      })),
      verification_outcomes: Array.from(verStatusMap.entries()).map(([status, count]) => ({
        status,
        count
      }))
    };
  }
}
