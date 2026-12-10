import crypto from 'node:crypto';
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
import { Errors } from '../../utils/errors.js';

export class MemoryRepository implements DataRepository {
  public readonly tokens = new Map<
    string,
    { userId: string; email: string; authMethod: 'password' | 'google' | 'other' }
  >();
  public readonly profiles = new Map<string, ProfileRecord>();
  public readonly lostReports = new Map<string, LostReportRecord>();
  public readonly foundReports = new Map<string, FoundReportRecord>();
  public readonly privateClues = new Map<string, PrivateItemClueRecord>();
  public readonly storageObjects = new Map<string, { buffer: Buffer; mimeType: string }>();
  public readonly analyses: ItemAnalysisRecord[] = [];
  public readonly matches = new Map<string, MatchRecord>();
  public readonly claims = new Map<string, ClaimRecord>();
  public readonly verifications = new Map<string, VerificationSessionRecord>();
  public readonly recoveries = new Map<string, RecoveryRecord>();
  public readonly notifications = new Map<string, NotificationRecord>();
  public readonly auditLogs: AuditLogRecord[] = [];
  public readonly idempotencyRecords = new Map<
    string,
    { request_hash: string; status_code: number; response_body: unknown }
  >();
  public readonly rateLimits = new Map<string, { windowStartMs: number; count: number }>();

  public settings: PlatformSettingsRecord = {
    id: 'default',
    platform_display_name: 'TRACEBACK AI',
    min_candidate_match_score: 40,
    high_match_threshold: 80,
    max_verification_attempts: 3,
    updated_by: null,
    updated_at: new Date().toISOString()
  };

  seedUser(user: {
    token: string;
    id: string;
    email: string;
    fullName: string;
    role: DbRole;
    accountStatus?: AccountStatus;
    authMethod?: 'password' | 'google' | 'other';
  }) {
    const now = new Date().toISOString();
    this.tokens.set(user.token, {
      userId: user.id,
      email: user.email,
      authMethod: user.authMethod ?? 'password'
    });
    this.profiles.set(user.id, {
      id: user.id,
      full_name: user.fullName,
      email: user.email,
      role: user.role,
      account_status: user.accountStatus ?? 'active',
      avatar_path: null,
      created_at: now,
      updated_at: now
    });
  }

  async verifyAccessToken(
    token: string
  ): Promise<{ userId: string; email: string; authMethod: 'password' | 'google' | 'other' } | null> {
    return this.tokens.get(token) ?? null;
  }

  async getProfileById(userId: string): Promise<ProfileRecord | null> {
    return this.profiles.get(userId) ?? null;
  }

  async ensureProfile(userId: string, email: string, fullName: string): Promise<ProfileRecord> {
    const existing = this.profiles.get(userId);
    if (existing) return { ...existing, email };
    const now = new Date().toISOString();
    const created: ProfileRecord = {
      id: userId,
      full_name: fullName,
      email,
      role: 'user',
      account_status: 'active',
      avatar_path: null,
      created_at: now,
      updated_at: now
    };
    this.profiles.set(userId, created);
    return created;
  }

  async updateProfileFields(
    userId: string,
    patch: { full_name?: string; avatar_path?: string | null }
  ): Promise<ProfileRecord> {
    const existing = this.profiles.get(userId);
    if (!existing) throw Errors.notFound();
    const updated = {
      ...existing,
      ...patch,
      updated_at: new Date().toISOString()
    };
    this.profiles.set(userId, updated);
    return updated;
  }

  async listProfiles(options: { search?: string; role?: DbRole; page: number; limit: number }) {
    let rows = Array.from(this.profiles.values());
    if (options.role) rows = rows.filter((p) => p.role === options.role);
    if (options.search) {
      const q = options.search.toLowerCase();
      rows = rows.filter((p) => p.full_name.toLowerCase().includes(q));
    }
    const reportCounts: Record<string, number> = {};
    for (const r of this.lostReports.values()) {
      reportCounts[r.user_id] = (reportCounts[r.user_id] ?? 0) + 1;
    }
    for (const r of this.foundReports.values()) {
      reportCounts[r.user_id] = (reportCounts[r.user_id] ?? 0) + 1;
    }
    const start = (options.page - 1) * options.limit;
    return {
      items: rows.slice(start, start + options.limit),
      total: rows.length,
      reportCounts
    };
  }

  async updateProfileAdmin(
    userId: string,
    patch: { role?: DbRole; account_status?: AccountStatus }
  ): Promise<ProfileRecord> {
    const existing = this.profiles.get(userId);
    if (!existing) throw Errors.notFound('User profile not found.');
    const updated = { ...existing, ...patch, updated_at: new Date().toISOString() };
    this.profiles.set(userId, updated);
    return updated;
  }

  async findAuthUserByEmail(email: string): Promise<{ id: string; email: string } | null> {
    const target = email.toLowerCase();
    for (const p of this.profiles.values()) {
      if (p.email?.toLowerCase() === target) {
        return { id: p.id, email: p.email };
      }
    }
    return null;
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
    const now = new Date().toISOString();
    const record: LostReportRecord = {
      id: input.id ?? crypto.randomUUID(),
      user_id: input.user_id,
      item_name: input.item_name,
      category: input.category,
      brand: input.brand,
      colour: input.colour,
      description: input.description,
      visible_characteristics: input.visible_characteristics,
      last_seen_location: input.last_seen_location,
      last_seen_lat: input.last_seen_lat,
      last_seen_lng: input.last_seen_lng,
      last_seen_at: input.last_seen_at,
      image_path: input.image_path,
      status: 'active',
      analysis_status: 'pending',
      created_at: now,
      updated_at: now
    };
    this.lostReports.set(record.id, record);
    return record;
  }

  async listLostReports(options: ReportFilterOptions) {
    let rows = Array.from(this.lostReports.values());
    if (options.userId) rows = rows.filter((r) => r.user_id === options.userId);
    if (options.status) rows = rows.filter((r) => r.status === options.status);
    if (options.category) rows = rows.filter((r) => r.category === options.category);
    if (options.search) {
      const s = options.search.toLowerCase();
      rows = rows.filter(
        (r) =>
          r.item_name.toLowerCase().includes(s) ||
          r.description.toLowerCase().includes(s) ||
          (r.brand ?? '').toLowerCase().includes(s)
      );
    }
    rows.sort((a, b) => b.created_at.localeCompare(a.created_at));
    const start = (options.page - 1) * options.limit;
    return { items: rows.slice(start, start + options.limit), total: rows.length };
  }

  async getLostReportById(id: string) {
    return this.lostReports.get(id) ?? null;
  }

  async updateLostReport(id: string, patch: Partial<LostReportRecord>) {
    const existing = this.lostReports.get(id);
    if (!existing) throw Errors.notFound();
    const updated = { ...existing, ...patch, updated_at: new Date().toISOString() };
    this.lostReports.set(id, updated);
    return updated;
  }

  async upsertPrivateClues(lostReportId: string, cluePayload: PrivateCluePayload) {
    const now = new Date().toISOString();
    const existing = this.privateClues.get(lostReportId);
    const rec: PrivateItemClueRecord = {
      id: existing?.id ?? crypto.randomUUID(),
      lost_report_id: lostReportId,
      clue_payload: cluePayload,
      created_at: existing?.created_at ?? now,
      updated_at: now
    };
    this.privateClues.set(lostReportId, rec);
    return rec;
  }

  async getPrivateClues(lostReportId: string) {
    return this.privateClues.get(lostReportId) ?? null;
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
    const now = new Date().toISOString();
    const record: FoundReportRecord = {
      id: input.id ?? crypto.randomUUID(),
      user_id: input.user_id,
      item_name: input.item_name,
      category: input.category,
      brand: input.brand,
      colour: input.colour,
      description: input.description,
      visible_characteristics: input.visible_characteristics,
      found_location: input.found_location,
      found_lat: input.found_lat,
      found_lng: input.found_lng,
      found_at: input.found_at,
      image_path: input.image_path,
      custody_notes: input.custody_notes,
      status: 'active',
      analysis_status: 'pending',
      created_at: now,
      updated_at: now
    };
    this.foundReports.set(record.id, record);
    return record;
  }

  async listFoundReports(options: ReportFilterOptions) {
    let rows = Array.from(this.foundReports.values());
    if (options.userId) rows = rows.filter((r) => r.user_id === options.userId);
    if (options.status) rows = rows.filter((r) => r.status === options.status);
    if (options.category) rows = rows.filter((r) => r.category === options.category);
    if (options.search) {
      const s = options.search.toLowerCase();
      rows = rows.filter(
        (r) =>
          (r.item_name ?? '').toLowerCase().includes(s) ||
          r.description.toLowerCase().includes(s) ||
          (r.brand ?? '').toLowerCase().includes(s)
      );
    }
    rows.sort((a, b) => b.created_at.localeCompare(a.created_at));
    const start = (options.page - 1) * options.limit;
    return { items: rows.slice(start, start + options.limit), total: rows.length };
  }

  async getFoundReportById(id: string) {
    return this.foundReports.get(id) ?? null;
  }

  async updateFoundReport(id: string, patch: Partial<FoundReportRecord>) {
    const existing = this.foundReports.get(id);
    if (!existing) throw Errors.notFound();
    const updated = { ...existing, ...patch, updated_at: new Date().toISOString() };
    this.foundReports.set(id, updated);
    return updated;
  }

  async createSignedUploadUrl(objectPath: string) {
    return {
      signedUrl: `https://storage.test/${objectPath}?upload=1`,
      token: `tok_${crypto.randomUUID().slice(0, 8)}`,
      path: objectPath
    };
  }

  async objectExists(objectPath: string) {
    return this.storageObjects.has(objectPath);
  }

  async createSignedReadUrl(objectPath: string, expiresInSeconds = 300) {
    if (!objectPath) return null;
    return `https://storage.test/signed/${objectPath}?exp=${expiresInSeconds}`;
  }

  async downloadImageBytes(objectPath: string) {
    return this.storageObjects.get(objectPath) ?? null;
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
    const rec: ItemAnalysisRecord = {
      id: crypto.randomUUID(),
      ...input,
      created_at: new Date().toISOString()
    };
    this.analyses.push(rec);
    return rec;
  }

  async getLatestAnalysis(reportType: 'lost' | 'found', reportId: string) {
    const matches = this.analyses.filter(
      (a) => a.report_type === reportType && a.report_id === reportId
    );
    return matches[matches.length - 1] ?? null;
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
    for (const m of this.matches.values()) {
      if (m.lost_report_id === input.lost_report_id && m.found_report_id === input.found_report_id) {
        const updated: MatchRecord = {
          ...m,
          score: input.score,
          score_breakdown: input.score_breakdown,
          matching_attributes: input.matching_attributes,
          conflicting_attributes: input.conflicting_attributes,
          explanation: input.explanation,
          algorithm_version: input.algorithm_version,
          updated_at: new Date().toISOString()
        };
        this.matches.set(m.id, updated);
        return { match: updated, created: false };
      }
    }

    const now = new Date().toISOString();
    const created: MatchRecord = {
      id: crypto.randomUUID(),
      ...input,
      status: 'detected',
      reviewed_by: null,
      reviewed_at: null,
      review_reason: null,
      created_at: now,
      updated_at: now
    };
    this.matches.set(created.id, created);
    return { match: created, created: true };
  }

  async listMatches(options: MatchFilterOptions) {
    let rows = Array.from(this.matches.values());
    if (options.participantUserId) {
      rows = rows.filter((m) => {
        const lost = this.lostReports.get(m.lost_report_id);
        const found = this.foundReports.get(m.found_report_id);
        return (
          lost?.user_id === options.participantUserId ||
          found?.user_id === options.participantUserId
        );
      });
    }
    if (options.status) rows = rows.filter((m) => m.status === options.status);
    if (options.minScore !== undefined) rows = rows.filter((m) => m.score >= options.minScore!);
    if (options.maxScore !== undefined) rows = rows.filter((m) => m.score <= options.maxScore!);
    rows.sort((a, b) => b.score - a.score);
    const start = (options.page - 1) * options.limit;
    return { items: rows.slice(start, start + options.limit), total: rows.length };
  }

  async getMatchById(id: string) {
    return this.matches.get(id) ?? null;
  }

  async updateMatch(id: string, patch: Partial<MatchRecord>) {
    const existing = this.matches.get(id);
    if (!existing) throw Errors.notFound();
    const updated = { ...existing, ...patch, updated_at: new Date().toISOString() };
    this.matches.set(id, updated);
    return updated;
  }

  async createClaim(input: {
    match_id: string;
    claimant_user_id: string;
    submitted_note: string | null;
  }): Promise<ClaimRecord> {
    const dup = await this.getActiveClaimForUserAndMatch(input.match_id, input.claimant_user_id);
    if (dup) throw Errors.duplicateClaim();
    const now = new Date().toISOString();
    const claim: ClaimRecord = {
      id: crypto.randomUUID(),
      match_id: input.match_id,
      claimant_user_id: input.claimant_user_id,
      status: 'submitted',
      submitted_note: input.submitted_note,
      review_reason: null,
      reviewed_by: null,
      reviewed_at: null,
      created_at: now,
      updated_at: now
    };
    this.claims.set(claim.id, claim);
    return claim;
  }

  async listClaims(options: ClaimFilterOptions) {
    let rows = Array.from(this.claims.values());
    if (options.claimantUserId) rows = rows.filter((c) => c.claimant_user_id === options.claimantUserId);
    if (options.matchId) rows = rows.filter((c) => c.match_id === options.matchId);
    if (options.status) rows = rows.filter((c) => c.status === options.status);
    rows.sort((a, b) => b.created_at.localeCompare(a.created_at));
    const start = (options.page - 1) * options.limit;
    return { items: rows.slice(start, start + options.limit), total: rows.length };
  }

  async getClaimById(id: string) {
    return this.claims.get(id) ?? null;
  }

  async getActiveClaimForUserAndMatch(matchId: string, claimantUserId: string) {
    for (const c of this.claims.values()) {
      if (
        c.match_id === matchId &&
        c.claimant_user_id === claimantUserId &&
        !['rejected', 'withdrawn', 'completed'].includes(c.status)
      ) {
        return c;
      }
    }
    return null;
  }

  async updateClaim(id: string, patch: Partial<ClaimRecord>) {
    const existing = this.claims.get(id);
    if (!existing) throw Errors.notFound();
    const updated = { ...existing, ...patch, updated_at: new Date().toISOString() };
    this.claims.set(id, updated);
    return updated;
  }

  async createVerificationSession(input: {
    claim_id: string;
    questions: VerificationQuestion[];
    attempt_number: number;
  }): Promise<VerificationSessionRecord> {
    const now = new Date().toISOString();
    const rec: VerificationSessionRecord = {
      id: crypto.randomUUID(),
      claim_id: input.claim_id,
      status: 'in_progress',
      questions: input.questions,
      answers: [],
      evaluation: {},
      attempt_number: input.attempt_number,
      started_at: now,
      completed_at: null,
      created_at: now,
      updated_at: now
    };
    this.verifications.set(rec.id, rec);
    return rec;
  }

  async listVerificationSessions(options: VerificationFilterOptions) {
    let rows = Array.from(this.verifications.values());
    if (options.claimId) rows = rows.filter((v) => v.claim_id === options.claimId);
    if (options.status) rows = rows.filter((v) => v.status === options.status);
    rows.sort((a, b) => b.created_at.localeCompare(a.created_at));
    const start = (options.page - 1) * options.limit;
    return { items: rows.slice(start, start + options.limit), total: rows.length };
  }

  async getVerificationSessionById(id: string) {
    return this.verifications.get(id) ?? null;
  }

  async getVerificationSessionsByClaimId(claimId: string) {
    return Array.from(this.verifications.values())
      .filter((v) => v.claim_id === claimId)
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
  }

  async updateVerificationSession(
    id: string,
    patch: Partial<{
      status: VerificationStatus;
      answers: VerificationAnswer[];
      evaluation: VerificationEvaluation | Record<string, unknown>;
      completed_at: string | null;
    }>
  ) {
    const existing = this.verifications.get(id);
    if (!existing) throw Errors.notFound();
    const updated = { ...existing, ...patch, updated_at: new Date().toISOString() };
    this.verifications.set(id, updated);
    return updated;
  }

  async createRecovery(input: {
    claim_id: string;
    coordinator_user_id?: string | null;
    handover_location?: string | null;
    handover_scheduled_at?: string | null;
    handover_notes?: string | null;
  }): Promise<RecoveryRecord> {
    const now = new Date().toISOString();
    const rec: RecoveryRecord = {
      id: crypto.randomUUID(),
      claim_id: input.claim_id,
      coordinator_user_id: input.coordinator_user_id ?? null,
      status: 'pending',
      handover_location: input.handover_location ?? null,
      handover_scheduled_at: input.handover_scheduled_at ?? null,
      handover_notes: input.handover_notes ?? null,
      handed_over_at: null,
      completed_at: null,
      created_at: now,
      updated_at: now
    };
    this.recoveries.set(rec.id, rec);
    return rec;
  }

  async listRecoveries(options: RecoveryFilterOptions) {
    let rows = Array.from(this.recoveries.values());
    if (options.participantUserId) {
      rows = rows.filter((r) => {
        const claim = this.claims.get(r.claim_id);
        const match = claim ? this.matches.get(claim.match_id) : undefined;
        const found = match ? this.foundReports.get(match.found_report_id) : undefined;
        return (
          claim?.claimant_user_id === options.participantUserId ||
          found?.user_id === options.participantUserId
        );
      });
    }
    if (options.status) rows = rows.filter((r) => r.status === options.status);
    const start = (options.page - 1) * options.limit;
    return { items: rows.slice(start, start + options.limit), total: rows.length };
  }

  async getRecoveryById(id: string) {
    return this.recoveries.get(id) ?? null;
  }

  async getRecoveryByClaimId(claimId: string) {
    for (const r of this.recoveries.values()) {
      if (r.claim_id === claimId) return r;
    }
    return null;
  }

  async updateRecovery(id: string, patch: Partial<RecoveryRecord>) {
    const existing = this.recoveries.get(id);
    if (!existing) throw Errors.notFound();
    const updated = { ...existing, ...patch, updated_at: new Date().toISOString() };
    this.recoveries.set(id, updated);
    return updated;
  }

  async createNotification(input: {
    user_id: string;
    type: NotificationType;
    title: string;
    body: string;
    related_entity_type?: string | null;
    related_entity_id?: string | null;
  }): Promise<NotificationRecord> {
    const rec: NotificationRecord = {
      id: crypto.randomUUID(),
      user_id: input.user_id,
      type: input.type,
      title: input.title,
      body: input.body,
      related_entity_type: input.related_entity_type ?? null,
      related_entity_id: input.related_entity_id ?? null,
      read_at: null,
      created_at: new Date().toISOString()
    };
    this.notifications.set(rec.id, rec);
    return rec;
  }

  async listNotifications(userId: string, page: number, limit: number) {
    const all = Array.from(this.notifications.values())
      .filter((n) => n.user_id === userId)
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
    const unreadCount = all.filter((n) => !n.read_at).length;
    const start = (page - 1) * limit;
    return { items: all.slice(start, start + limit), total: all.length, unreadCount };
  }

  async getNotificationById(id: string) {
    return this.notifications.get(id) ?? null;
  }

  async markNotificationRead(id: string, userId: string) {
    const existing = this.notifications.get(id);
    if (!existing || existing.user_id !== userId) return null;
    const updated = { ...existing, read_at: new Date().toISOString() };
    this.notifications.set(id, updated);
    return updated;
  }

  async markAllNotificationsRead(userId: string) {
    let count = 0;
    for (const n of this.notifications.values()) {
      if (n.user_id === userId && !n.read_at) {
        this.notifications.set(n.id, { ...n, read_at: new Date().toISOString() });
        count += 1;
      }
    }
    return count;
  }

  async createAuditLog(input: {
    actor_user_id: string | null;
    action: string;
    entity_type: string;
    entity_id?: string | null;
    details?: Record<string, unknown>;
    request_id?: string | null;
  }): Promise<AuditLogRecord> {
    const rec: AuditLogRecord = {
      id: crypto.randomUUID(),
      actor_user_id: input.actor_user_id,
      action: input.action,
      entity_type: input.entity_type,
      entity_id: input.entity_id ?? null,
      details: input.details ?? {},
      request_id: input.request_id ?? null,
      created_at: new Date().toISOString()
    };
    this.auditLogs.unshift(rec);
    return rec;
  }

  async listAuditLogs(options: AuditFilterOptions) {
    let rows = [...this.auditLogs];
    if (options.action) rows = rows.filter((l) => l.action === options.action);
    if (options.entityType) rows = rows.filter((l) => l.entity_type === options.entityType);
    const start = (options.page - 1) * options.limit;
    return { items: rows.slice(start, start + options.limit), total: rows.length };
  }

  async getIdempotencyRecord(userId: string, operation: string, key: string) {
    return this.idempotencyRecords.get(`${userId}:${operation}:${key}`) ?? null;
  }

  async saveIdempotencyRecord(input: {
    user_id: string;
    operation: string;
    idempotency_key: string;
    request_hash: string;
    status_code: number;
    response_body: unknown;
  }) {
    this.idempotencyRecords.set(
      `${input.user_id}:${input.operation}:${input.idempotency_key}`,
      {
        request_hash: input.request_hash,
        status_code: input.status_code,
        response_body: input.response_body
      }
    );
  }

  async consumeRateLimit(bucketKey: string, windowSeconds: number, maxRequests: number) {
    const nowMs = Date.now();
    const existing = this.rateLimits.get(bucketKey);
    if (!existing || nowMs >= existing.windowStartMs + windowSeconds * 1000) {
      this.rateLimits.set(bucketKey, { windowStartMs: nowMs, count: 1 });
      return {
        allowed: true,
        remaining: Math.max(0, maxRequests - 1),
        resetAt: new Date(nowMs + windowSeconds * 1000).toISOString()
      };
    }
    if (existing.count >= maxRequests) {
      return {
        allowed: false,
        remaining: 0,
        resetAt: new Date(existing.windowStartMs + windowSeconds * 1000).toISOString()
      };
    }
    existing.count += 1;
    return {
      allowed: true,
      remaining: Math.max(0, maxRequests - existing.count),
      resetAt: new Date(existing.windowStartMs + windowSeconds * 1000).toISOString()
    };
  }

  async getPlatformSettings() {
    return this.settings;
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
  ) {
    this.settings = {
      ...this.settings,
      ...patch,
      updated_by: adminUserId,
      updated_at: new Date().toISOString()
    };
    return this.settings;
  }

  async getPlatformAnalytics(): Promise<PlatformAnalyticsSummary> {
    const lost = Array.from(this.lostReports.values());
    const found = Array.from(this.foundReports.values());
    const matches = Array.from(this.matches.values());
    const vers = Array.from(this.verifications.values());
    const recs = Array.from(this.recoveries.values());
    return {
      total_reports: lost.length + found.length,
      total_lost_reports: lost.length,
      total_found_reports: found.length,
      potential_matches: matches.length,
      pending_verifications: vers.filter((v) =>
        ['in_progress', 'more_information_required', 'review_required'].includes(v.status)
      ).length,
      active_recoveries: recs.filter((r) =>
        ['pending', 'arranged', 'handed_over', 'disputed'].includes(r.status)
      ).length,
      recovered_items: recs.filter((r) => ['recovered', 'closed'].includes(r.status)).length,
      reports_by_category: [],
      reports_trend: [],
      recovery_trend: [],
      match_outcomes: [],
      verification_outcomes: []
    };
  }
}
