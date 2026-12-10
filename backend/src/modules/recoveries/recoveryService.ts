import type { DataRepository } from '../../repositories/types.js';
import type { RecoveryRecord, RecoveryStatus } from '../../types/domain.js';
import { Errors } from '../../utils/errors.js';
import {
  assertClaimTransition,
  assertRecoveryTransition,
  assertReportTransition,
  canUserApplyRecoveryTransition
} from '../../utils/stateMachine.js';

export class RecoveryService {
  constructor(private readonly repo: DataRepository) {}

  async getParticipants(recovery: RecoveryRecord): Promise<{
    claimantUserId: string;
    finderUserId: string;
    lostReportId: string;
    foundReportId: string;
    matchId: string;
  }> {
    const claim = await this.repo.getClaimById(recovery.claim_id);
    if (!claim) throw Errors.notFound('Associated claim not found.');
    const match = await this.repo.getMatchById(claim.match_id);
    if (!match) throw Errors.notFound('Associated match not found.');
    const foundReport = await this.repo.getFoundReportById(match.found_report_id);
    if (!foundReport) throw Errors.notFound('Associated found report not found.');

    return {
      claimantUserId: claim.claimant_user_id,
      finderUserId: foundReport.user_id,
      lostReportId: match.lost_report_id,
      foundReportId: match.found_report_id,
      matchId: match.id
    };
  }

  async transitionRecovery(input: {
    recoveryId: string;
    actorUserId: string;
    actorIsAdmin: boolean;
    nextStatus: RecoveryStatus;
    reason: string;
    handoverLocation?: string;
    handoverScheduledAt?: string;
    handoverNotes?: string;
    requestId: string;
  }): Promise<RecoveryRecord> {
    const recovery = await this.repo.getRecoveryById(input.recoveryId);
    if (!recovery) throw Errors.notFound('Recovery case not found.');

    const participants = await this.getParticipants(recovery);
    const isClaimant = participants.claimantUserId === input.actorUserId;
    const isFinder = participants.finderUserId === input.actorUserId;

    if (!input.actorIsAdmin && !isClaimant && !isFinder) {
      throw Errors.notFound('Recovery case not found.');
    }

    // Idempotent check if already in requested state
    if (recovery.status === input.nextStatus) {
      return recovery;
    }

    assertRecoveryTransition(recovery.status, input.nextStatus);

    if (
      !canUserApplyRecoveryTransition(
        isClaimant,
        isFinder,
        input.actorIsAdmin,
        recovery.status,
        input.nextStatus
      )
    ) {
      throw Errors.forbidden(
        'You do not have permission to apply this recovery transition.'
      );
    }

    const now = new Date().toISOString();
    const patch: Partial<RecoveryRecord> = {
      status: input.nextStatus
    };

    if (input.actorIsAdmin && !recovery.coordinator_user_id) {
      patch.coordinator_user_id = input.actorUserId;
    }
    if (input.handoverLocation !== undefined) {
      patch.handover_location = input.handoverLocation;
    }
    if (input.handoverScheduledAt !== undefined) {
      patch.handover_scheduled_at = input.handoverScheduledAt;
    }
    if (input.handoverNotes !== undefined) {
      patch.handover_notes = input.handoverNotes;
    }
    if (input.nextStatus === 'handed_over') {
      patch.handed_over_at = now;
    }
    if (input.nextStatus === 'recovered' || input.nextStatus === 'closed') {
      patch.completed_at = recovery.completed_at ?? now;
    }

    const updated = await this.repo.updateRecovery(recovery.id, patch);

    // Sync downstream claim & reports when recovered or closed
    if (input.nextStatus === 'recovered') {
      const claim = await this.repo.getClaimById(recovery.claim_id);
      if (claim && claim.status !== 'completed') {
        assertClaimTransition(claim.status, 'completed');
        await this.repo.updateClaim(claim.id, { status: 'completed' });
      }

      const [lostReport, foundReport, match] = await Promise.all([
        this.repo.getLostReportById(participants.lostReportId),
        this.repo.getFoundReportById(participants.foundReportId),
        this.repo.getMatchById(participants.matchId)
      ]);

      if (lostReport && lostReport.status !== 'recovered' && lostReport.status !== 'closed') {
        assertReportTransition(lostReport.status, 'recovered');
        await this.repo.updateLostReport(lostReport.id, { status: 'recovered' });
      }
      if (foundReport && foundReport.status !== 'recovered' && foundReport.status !== 'closed') {
        assertReportTransition(foundReport.status, 'recovered');
        await this.repo.updateFoundReport(foundReport.id, { status: 'recovered' });
      }
      if (match && match.status !== 'closed') {
        await this.repo.updateMatch(match.id, { status: 'closed' });
      }
    }

    // Notify both claimant and finder without exposing sensitive clues
    const titleMap: Record<RecoveryStatus, string> = {
      pending: 'Recovery Case Opened',
      arranged: 'Handover Arranged',
      handed_over: 'Item Handed Over — Confirmation Requested',
      recovered: 'Item Marked as Recovered',
      disputed: 'Recovery Case Flagged for Dispute Review',
      closed: 'Recovery Case Closed',
      cancelled: 'Recovery Case Cancelled'
    };

    const body = `${titleMap[input.nextStatus]}. ${
      updated.handover_location ? `Location: ${updated.handover_location}. ` : ''
    }Note: ${input.reason}`;

    await Promise.all([
      this.repo.createNotification({
        user_id: participants.claimantUserId,
        type: 'recovery_update',
        title: titleMap[input.nextStatus],
        body,
        related_entity_type: 'recovery',
        related_entity_id: updated.id
      }),
      this.repo.createNotification({
        user_id: participants.finderUserId,
        type: 'recovery_update',
        title: titleMap[input.nextStatus],
        body,
        related_entity_type: 'recovery',
        related_entity_id: updated.id
      })
    ]);

    await this.repo.createAuditLog({
      actor_user_id: input.actorUserId,
      action: 'recovery_transition',
      entity_type: 'recovery',
      entity_id: updated.id,
      details: {
        previous_status: recovery.status,
        next_status: input.nextStatus,
        reason: input.reason
      },
      request_id: input.requestId
    });

    return updated;
  }
}
