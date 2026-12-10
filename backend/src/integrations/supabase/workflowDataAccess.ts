import type { SupabaseClient } from '@supabase/supabase-js';
import type { ClaimFilterOptions, RecoveryFilterOptions, VerificationFilterOptions } from '../../repositories/types.js';
import type {
  ClaimRecord,
  NotificationRecord,
  NotificationType,
  RecoveryRecord,
  VerificationAnswer,
  VerificationEvaluation,
  VerificationQuestion,
  VerificationSessionRecord,
  VerificationStatus
} from '../../types/domain.js';
import { Errors } from '../../utils/errors.js';

/**
 * Encapsulates persistence for claims, ownership verification sessions,
 * recovery coordination, user notifications, and idempotency records.
 */
export class WorkflowDataAccess {
  constructor(private readonly client: SupabaseClient) {}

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
    const { data, error } = await this.client.from('claims').select('*').eq('id', id).maybeSingle();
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
}
