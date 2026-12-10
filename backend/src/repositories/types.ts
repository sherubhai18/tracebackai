import type {
  AccountStatus,
  AnalysisStatus,
  AuditLogRecord,
  ClaimRecord,
  ClaimStatus,
  DbRole,
  FoundReportRecord,
  ItemAnalysisRecord,
  LostReportRecord,
  MatchRecord,
  MatchStatus,
  NotificationRecord,
  NotificationType,
  PlatformSettingsRecord,
  PrivateCluePayload,
  PrivateItemClueRecord,
  ProfileRecord,
  RecoveryRecord,
  RecoveryStatus,
  ReportStatus,
  ScoreBreakdown,
  VerificationAnswer,
  VerificationEvaluation,
  VerificationQuestion,
  VerificationSessionRecord,
  VerificationStatus
} from '../types/domain.js';

export interface ListQueryOptions {
  page: number;
  limit: number;
  sortBy?: string;
  sortOrder?: 'asc' | 'desc';
}

export interface ReportFilterOptions extends ListQueryOptions {
  userId?: string;
  status?: ReportStatus;
  category?: string;
  search?: string;
  createdFrom?: string;
  createdTo?: string;
}

export interface MatchFilterOptions extends ListQueryOptions {
  participantUserId?: string;
  status?: MatchStatus;
  minScore?: number;
  maxScore?: number;
}

export interface ClaimFilterOptions extends ListQueryOptions {
  claimantUserId?: string;
  matchId?: string;
  status?: ClaimStatus;
}

export interface VerificationFilterOptions extends ListQueryOptions {
  claimId?: string;
  status?: VerificationStatus;
}

export interface RecoveryFilterOptions extends ListQueryOptions {
  participantUserId?: string;
  status?: RecoveryStatus;
}

export interface AuditFilterOptions extends ListQueryOptions {
  action?: string;
  entityType?: string;
  actorUserId?: string;
  search?: string;
}

export interface PlatformAnalyticsSummary {
  total_reports: number;
  total_lost_reports: number;
  total_found_reports: number;
  potential_matches: number;
  pending_verifications: number;
  active_recoveries: number;
  recovered_items: number;
  reports_by_category: Array<{ category: string; count: number }>;
  reports_trend: Array<{ date: string; lost: number; found: number }>;
  recovery_trend: Array<{ date: string; count: number }>;
  match_outcomes: Array<{ status: string; count: number }>;
  verification_outcomes: Array<{ status: string; count: number }>;
}

export interface DataRepository {
  // Identity & Profiles
  verifyAccessToken(
    token: string
  ): Promise<{ userId: string; email: string; authMethod: 'password' | 'google' | 'other' } | null>;
  getProfileById(userId: string): Promise<ProfileRecord | null>;
  ensureProfile(userId: string, email: string, fullName: string): Promise<ProfileRecord>;
  updateProfileFields(
    userId: string,
    patch: { full_name?: string; avatar_path?: string | null }
  ): Promise<ProfileRecord>;
  listProfiles(options: {
    search?: string;
    role?: DbRole;
    page: number;
    limit: number;
  }): Promise<{ items: ProfileRecord[]; total: number; reportCounts: Record<string, number> }>;
  updateProfileAdmin(
    userId: string,
    patch: { role?: DbRole; account_status?: AccountStatus }
  ): Promise<ProfileRecord>;
  findAuthUserByEmail(email: string): Promise<{ id: string; email: string } | null>;

  // Lost Reports & Private Clues
  createLostReport(input: {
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
  }): Promise<LostReportRecord>;
  listLostReports(options: ReportFilterOptions): Promise<{ items: LostReportRecord[]; total: number }>;
  getLostReportById(id: string): Promise<LostReportRecord | null>;
  updateLostReport(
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
  ): Promise<LostReportRecord>;
  upsertPrivateClues(lostReportId: string, cluePayload: PrivateCluePayload): Promise<PrivateItemClueRecord>;
  getPrivateClues(lostReportId: string): Promise<PrivateItemClueRecord | null>;

  // Found Reports
  createFoundReport(input: {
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
  }): Promise<FoundReportRecord>;
  listFoundReports(options: ReportFilterOptions): Promise<{ items: FoundReportRecord[]; total: number }>;
  getFoundReportById(id: string): Promise<FoundReportRecord | null>;
  updateFoundReport(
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
  ): Promise<FoundReportRecord>;

  // Storage
  createSignedUploadUrl(objectPath: string): Promise<{ signedUrl: string; token?: string; path: string }>;
  objectExists(objectPath: string): Promise<boolean>;
  createSignedReadUrl(objectPath: string, expiresInSeconds?: number): Promise<string | null>;
  downloadImageBytes(objectPath: string): Promise<{ buffer: Buffer; mimeType: string } | null>;

  // Item Analyses
  createItemAnalysis(input: {
    report_type: 'lost' | 'found';
    report_id: string;
    provider: string;
    model_name: string | null;
    extracted_attributes: Record<string, unknown>;
    uncertainty: string[];
    raw_response_metadata: Record<string, unknown>;
    status: AnalysisStatus;
    error_code: string | null;
  }): Promise<ItemAnalysisRecord>;
  getLatestAnalysis(reportType: 'lost' | 'found', reportId: string): Promise<ItemAnalysisRecord | null>;

  // Matches
  upsertMatch(input: {
    lost_report_id: string;
    found_report_id: string;
    score: number;
    score_breakdown: ScoreBreakdown;
    matching_attributes: string[];
    conflicting_attributes: string[];
    explanation: string;
    algorithm_version: string;
  }): Promise<{ match: MatchRecord; created: boolean }>;
  listMatches(options: MatchFilterOptions): Promise<{ items: MatchRecord[]; total: number }>;
  getMatchById(id: string): Promise<MatchRecord | null>;
  updateMatch(
    id: string,
    patch: Partial<Pick<MatchRecord, 'status' | 'reviewed_by' | 'reviewed_at' | 'review_reason'>>
  ): Promise<MatchRecord>;

  // Claims
  createClaim(input: {
    match_id: string;
    claimant_user_id: string;
    submitted_note: string | null;
  }): Promise<ClaimRecord>;
  listClaims(options: ClaimFilterOptions): Promise<{ items: ClaimRecord[]; total: number }>;
  getClaimById(id: string): Promise<ClaimRecord | null>;
  getActiveClaimForUserAndMatch(matchId: string, claimantUserId: string): Promise<ClaimRecord | null>;
  updateClaim(
    id: string,
    patch: Partial<Pick<ClaimRecord, 'status' | 'review_reason' | 'reviewed_by' | 'reviewed_at'>>
  ): Promise<ClaimRecord>;

  // Verification Sessions
  createVerificationSession(input: {
    claim_id: string;
    questions: VerificationQuestion[];
    attempt_number: number;
  }): Promise<VerificationSessionRecord>;
  listVerificationSessions(
    options: VerificationFilterOptions
  ): Promise<{ items: VerificationSessionRecord[]; total: number }>;
  getVerificationSessionById(id: string): Promise<VerificationSessionRecord | null>;
  getVerificationSessionsByClaimId(claimId: string): Promise<VerificationSessionRecord[]>;
  updateVerificationSession(
    id: string,
    patch: Partial<{
      status: VerificationStatus;
      answers: VerificationAnswer[];
      evaluation: VerificationEvaluation | Record<string, unknown>;
      completed_at: string | null;
    }>
  ): Promise<VerificationSessionRecord>;

  // Recoveries
  createRecovery(input: {
    claim_id: string;
    coordinator_user_id?: string | null;
    handover_location?: string | null;
    handover_scheduled_at?: string | null;
    handover_notes?: string | null;
  }): Promise<RecoveryRecord>;
  listRecoveries(options: RecoveryFilterOptions): Promise<{ items: RecoveryRecord[]; total: number }>;
  getRecoveryById(id: string): Promise<RecoveryRecord | null>;
  getRecoveryByClaimId(claimId: string): Promise<RecoveryRecord | null>;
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
  ): Promise<RecoveryRecord>;

  // Notifications
  createNotification(input: {
    user_id: string;
    type: NotificationType;
    title: string;
    body: string;
    related_entity_type?: string | null;
    related_entity_id?: string | null;
  }): Promise<NotificationRecord>;
  listNotifications(
    userId: string,
    page: number,
    limit: number
  ): Promise<{ items: NotificationRecord[]; total: number; unreadCount: number }>;
  getNotificationById(id: string): Promise<NotificationRecord | null>;
  markNotificationRead(id: string, userId: string): Promise<NotificationRecord | null>;
  markAllNotificationsRead(userId: string): Promise<number>;

  // Audit Logs
  createAuditLog(input: {
    actor_user_id: string | null;
    action: string;
    entity_type: string;
    entity_id?: string | null;
    details?: Record<string, unknown>;
    request_id?: string | null;
  }): Promise<AuditLogRecord>;
  listAuditLogs(options: AuditFilterOptions): Promise<{ items: AuditLogRecord[]; total: number }>;

  // Operational & Analytics
  getIdempotencyRecord(
    userId: string,
    operation: string,
    idempotencyKey: string
  ): Promise<{ request_hash: string; status_code: number; response_body: unknown } | null>;
  saveIdempotencyRecord(input: {
    user_id: string;
    operation: string;
    idempotency_key: string;
    request_hash: string;
    status_code: number;
    response_body: unknown;
  }): Promise<void>;
  consumeRateLimit(
    bucketKey: string,
    windowSeconds: number,
    maxRequests: number
  ): Promise<{ allowed: boolean; remaining: number; resetAt: string }>;
  getPlatformSettings(): Promise<PlatformSettingsRecord>;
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
  ): Promise<PlatformSettingsRecord>;
  getPlatformAnalytics(fromIso?: string, toIso?: string): Promise<PlatformAnalyticsSummary>;
}
