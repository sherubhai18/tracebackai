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
import { AdminDataAccess } from './adminDataAccess.js';
import { JwksVerifier, resolveAuthMethodFromClaims } from './jwksVerifier.js';
import { mimeFromPath, sanitizeSearchTerm } from './supabaseHelpers.js';
import { WorkflowDataAccess } from './workflowDataAccess.js';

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

/**
 * Primary PostgreSQL / Storage / Auth repository backed by Supabase service-role client.
 * Delegates JWT verification to {@link JwksVerifier}, claim/recovery/notification workflow to
 * {@link WorkflowDataAccess}, and admin governance to {@link AdminDataAccess}.
 */
export class SupabaseRepository implements DataRepository {
  private readonly client: SupabaseClient;
  private readonly bucket: string;
  private readonly jwksVerifier: JwksVerifier;
  private readonly adminDao: AdminDataAccess;
  private readonly workflowDao: WorkflowDataAccess;
  private readonly profileCache = new Map<string, { value: ProfileRecord; expiresAt: number }>();
  private readonly signedUrlCache = new Map<string, { url: string | null; expiresAt: number }>();

  constructor(supabaseUrl: string, serviceRoleKey: string, bucket = 'item-photos') {
    this.bucket = bucket;
    this.client = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false }
    });
    this.jwksVerifier = new JwksVerifier(supabaseUrl);
    this.adminDao = new AdminDataAccess(this.client);
    this.workflowDao = new WorkflowDataAccess(this.client);
  }

  async verifyAccessToken(
    token: string
  ): Promise<{ userId: string; email: string; authMethod: 'password' | 'google' | 'other' } | null> {
    const localResult = await this.jwksVerifier.verifyToken(token);
    if (localResult.status === 'verified') {
      return localResult.claims;
    }
    if (localResult.status === 'invalid') {
      return null;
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
    if (!data.user) return null;

    let authMethod: 'password' | 'google' | 'other' = 'password';
    const parts = token.split('.');
    try {
      if (parts.length === 3 && parts[1]) {
        const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')) as {
          amr?: Array<{ method?: string; provider?: string }>;
          app_metadata?: { provider?: string };
        };
        authMethod = resolveAuthMethodFromClaims({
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
      .insert({ id: userId, full_name: safeName.slice(0, 120), role: 'user' })
      .select('*')
      .single();

    if (error) {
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

  listProfiles(options: { search?: string; role?: DbRole; page: number; limit: number }) {
    return this.adminDao.listProfiles(options);
  }

  async updateProfileAdmin(
    userId: string,
    patch: { role?: DbRole; account_status?: AccountStatus }
  ): Promise<ProfileRecord> {
    const profile = await this.adminDao.updateProfileAdmin(userId, patch);
    this.profileCache.delete(userId);
    return profile;
  }

  findAuthUserByEmail(email: string) {
    return this.adminDao.findAuthUserByEmail(email);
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
    const { data, error } = await this.client.from('lost_reports').insert(input).select('*').single();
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
      const s = sanitizeSearchTerm(options.search);
      query = query.or(
        `item_name.ilike.%${s}%,brand.ilike.%${s}%,description.ilike.%${s}%,last_seen_location.ilike.%${s}%`
      );
    }

    const sortBy = LOST_REPORT_SORT_ALLOWLIST.has(options.sortBy ?? '') ? options.sortBy! : 'created_at';
    const ascending = options.sortOrder === 'asc';
    const from = (options.page - 1) * options.limit;
    const { data, count, error } = await query
      .order(sortBy, { ascending })
      .range(from, from + options.limit - 1);

    if (error) throw Errors.internal('Failed to query lost reports.');
    return { items: (data ?? []) as LostReportRecord[], total: count ?? 0 };
  }

  async getLostReportById(id: string): Promise<LostReportRecord | null> {
    const { data, error } = await this.client.from('lost_reports').select('*').eq('id', id).maybeSingle();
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
      .upsert({ lost_report_id: lostReportId, clue_payload: cluePayload }, { onConflict: 'lost_report_id' })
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
    const { data, error } = await this.client.from('found_reports').insert(input).select('*').single();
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
      const s = sanitizeSearchTerm(options.search);
      query = query.or(
        `item_name.ilike.%${s}%,brand.ilike.%${s}%,description.ilike.%${s}%,found_location.ilike.%${s}%`
      );
    }

    const sortBy = FOUND_REPORT_SORT_ALLOWLIST.has(options.sortBy ?? '') ? options.sortBy! : 'created_at';
    const ascending = options.sortOrder === 'asc';
    const from = (options.page - 1) * options.limit;
    const { data, count, error } = await query
      .order(sortBy, { ascending })
      .range(from, from + options.limit - 1);

    if (error) throw Errors.internal('Failed to query found reports.');
    return { items: (data ?? []) as FoundReportRecord[], total: count ?? 0 };
  }

  async getFoundReportById(id: string): Promise<FoundReportRecord | null> {
    const { data, error } = await this.client.from('found_reports').select('*').eq('id', id).maybeSingle();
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
    const { data, error } = await this.client.storage.from(this.bucket).createSignedUploadUrl(objectPath);
    if (error || !data) throw Errors.storageUnavailable('Could not issue signed upload URL.');
    return { signedUrl: data.signedUrl, token: data.token, path: data.path };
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
    return { buffer: Buffer.from(arrayBuffer), mimeType: data.type || mimeFromPath(objectPath) };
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
    const { data, error } = await this.client.from('item_analyses').insert(input).select('*').single();
    if (error || !data) throw Errors.internal('Failed to persist item analysis.');
    return data as ItemAnalysisRecord;
  }

  async getLatestAnalysis(reportType: 'lost' | 'found', reportId: string): Promise<ItemAnalysisRecord | null> {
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

    const { data: createdRow, error } = await this.client.from('matches').insert(input).select('*').single();
    if (error || !createdRow) throw Errors.internal('Failed to create candidate match.');
    return { match: createdRow as MatchRecord, created: true };
  }

  async listMatches(options: MatchFilterOptions): Promise<{ items: MatchRecord[]; total: number }> {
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
      if (participantLostIds.length > 0) orParts.push(`lost_report_id.in.(${participantLostIds.join(',')})`);
      if (participantFoundIds.length > 0) orParts.push(`found_report_id.in.(${participantFoundIds.join(',')})`);
      query = query.or(orParts.join(','));
    }

    const sortBy = MATCH_SORT_ALLOWLIST.has(options.sortBy ?? '') ? options.sortBy! : 'score';
    const ascending = options.sortOrder === 'asc';
    const from = (options.page - 1) * options.limit;
    const { data, count, error } = await query
      .order(sortBy, { ascending })
      .range(from, from + options.limit - 1);

    if (error) throw Errors.internal('Failed to query candidate matches.');
    return { items: (data ?? []) as MatchRecord[], total: count ?? 0 };
  }

  async getMatchById(id: string): Promise<MatchRecord | null> {
    const { data, error } = await this.client.from('matches').select('*').eq('id', id).maybeSingle();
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

  // Workflow DAO delegations
  createClaim(input: { match_id: string; claimant_user_id: string; submitted_note: string | null }): Promise<ClaimRecord> {
    return this.workflowDao.createClaim(input);
  }
  listClaims(options: ClaimFilterOptions): Promise<{ items: ClaimRecord[]; total: number }> {
    return this.workflowDao.listClaims(options);
  }
  getClaimById(id: string): Promise<ClaimRecord | null> {
    return this.workflowDao.getClaimById(id);
  }
  getActiveClaimForUserAndMatch(matchId: string, claimantUserId: string): Promise<ClaimRecord | null> {
    return this.workflowDao.getActiveClaimForUserAndMatch(matchId, claimantUserId);
  }
  updateClaim(id: string, patch: Partial<Pick<ClaimRecord, 'status' | 'review_reason' | 'reviewed_by' | 'reviewed_at'>>): Promise<ClaimRecord> {
    return this.workflowDao.updateClaim(id, patch);
  }
  createVerificationSession(input: { claim_id: string; questions: VerificationQuestion[]; attempt_number: number }): Promise<VerificationSessionRecord> {
    return this.workflowDao.createVerificationSession(input);
  }
  listVerificationSessions(options: VerificationFilterOptions): Promise<{ items: VerificationSessionRecord[]; total: number }> {
    return this.workflowDao.listVerificationSessions(options);
  }
  getVerificationSessionById(id: string): Promise<VerificationSessionRecord | null> {
    return this.workflowDao.getVerificationSessionById(id);
  }
  getVerificationSessionsByClaimId(claimId: string): Promise<VerificationSessionRecord[]> {
    return this.workflowDao.getVerificationSessionsByClaimId(claimId);
  }
  updateVerificationSession(
    id: string,
    patch: Partial<{
      status: VerificationStatus;
      answers: VerificationAnswer[];
      evaluation: VerificationEvaluation | Record<string, unknown>;
      completed_at: string | null;
    }>
  ): Promise<VerificationSessionRecord> {
    return this.workflowDao.updateVerificationSession(id, patch);
  }
  createRecovery(input: {
    claim_id: string;
    coordinator_user_id?: string | null;
    handover_location?: string | null;
    handover_scheduled_at?: string | null;
    handover_notes?: string | null;
  }): Promise<RecoveryRecord> {
    return this.workflowDao.createRecovery(input);
  }
  listRecoveries(options: RecoveryFilterOptions): Promise<{ items: RecoveryRecord[]; total: number }> {
    return this.workflowDao.listRecoveries(options);
  }
  getRecoveryById(id: string): Promise<RecoveryRecord | null> {
    return this.workflowDao.getRecoveryById(id);
  }
  getRecoveryByClaimId(claimId: string): Promise<RecoveryRecord | null> {
    return this.workflowDao.getRecoveryByClaimId(claimId);
  }
  updateRecovery(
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
    return this.workflowDao.updateRecovery(id, patch);
  }
  createNotification(input: {
    user_id: string;
    type: NotificationType;
    title: string;
    body: string;
    related_entity_type?: string | null;
    related_entity_id?: string | null;
  }): Promise<NotificationRecord> {
    return this.workflowDao.createNotification(input);
  }
  listNotifications(userId: string, page: number, limit: number): Promise<{ items: NotificationRecord[]; total: number; unreadCount: number }> {
    return this.workflowDao.listNotifications(userId, page, limit);
  }
  getNotificationById(id: string): Promise<NotificationRecord | null> {
    return this.workflowDao.getNotificationById(id);
  }
  markNotificationRead(id: string, userId: string): Promise<NotificationRecord | null> {
    return this.workflowDao.markNotificationRead(id, userId);
  }
  markAllNotificationsRead(userId: string): Promise<number> {
    return this.workflowDao.markAllNotificationsRead(userId);
  }
  getIdempotencyRecord(userId: string, operation: string, idempotencyKey: string) {
    return this.workflowDao.getIdempotencyRecord(userId, operation, idempotencyKey);
  }
  saveIdempotencyRecord(input: {
    user_id: string;
    operation: string;
    idempotency_key: string;
    request_hash: string;
    status_code: number;
    response_body: unknown;
  }) {
    return this.workflowDao.saveIdempotencyRecord(input);
  }

  // Admin DAO delegations
  createAuditLog(input: {
    actor_user_id: string | null;
    action: string;
    entity_type: string;
    entity_id?: string | null;
    details?: Record<string, unknown>;
    request_id?: string | null;
  }): Promise<AuditLogRecord> {
    return this.adminDao.createAuditLog(input);
  }
  listAuditLogs(options: AuditFilterOptions): Promise<{ items: AuditLogRecord[]; total: number }> {
    return this.adminDao.listAuditLogs(options);
  }
  consumeRateLimit(bucketKey: string, windowSeconds: number, maxRequests: number) {
    return this.adminDao.consumeRateLimit(bucketKey, windowSeconds, maxRequests);
  }
  getPlatformSettings(): Promise<PlatformSettingsRecord> {
    return this.adminDao.getPlatformSettings();
  }
  updatePlatformSettings(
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
    return this.adminDao.updatePlatformSettings(patch, adminUserId);
  }
  getPlatformAnalytics(fromIso?: string, toIso?: string): Promise<PlatformAnalyticsSummary> {
    return this.adminDao.getPlatformAnalytics(fromIso, toIso);
  }
}
