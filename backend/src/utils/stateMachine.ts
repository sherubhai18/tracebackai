import {
  ClaimStatus,
  MatchStatus,
  RecoveryStatus,
  ReportStatus
} from '../types/domain.js';
import { Errors } from './errors.js';

const REPORT_TRANSITIONS: Record<ReportStatus, ReportStatus[]> = {
  active: ['match_found', 'claim_pending', 'recovered', 'closed', 'suspended'],
  match_found: ['active', 'claim_pending', 'recovered', 'closed', 'suspended'],
  claim_pending: ['active', 'match_found', 'recovered', 'closed', 'suspended'],
  recovered: ['closed'],
  suspended: ['active', 'closed'],
  closed: []
};

const MATCH_TRANSITIONS: Record<MatchStatus, MatchStatus[]> = {
  detected: ['reviewing', 'accepted', 'rejected', 'claim_in_progress', 'closed'],
  reviewing: ['accepted', 'rejected', 'claim_in_progress', 'closed'],
  accepted: ['claim_in_progress', 'rejected', 'closed'],
  claim_in_progress: ['accepted', 'closed', 'rejected'],
  rejected: ['reviewing', 'closed'],
  closed: []
};

const CLAIM_TRANSITIONS: Record<ClaimStatus, ClaimStatus[]> = {
  submitted: ['verification_pending', 'review_required', 'rejected', 'withdrawn'],
  verification_pending: ['review_required', 'verification_supported', 'rejected', 'withdrawn'],
  review_required: [
    'verification_supported',
    'recovery_in_progress',
    'verification_pending',
    'rejected',
    'withdrawn'
  ],
  verification_supported: ['recovery_in_progress', 'review_required', 'rejected'],
  recovery_in_progress: ['completed', 'review_required', 'rejected'],
  rejected: [],
  withdrawn: [],
  completed: []
};

const RECOVERY_TRANSITIONS: Record<RecoveryStatus, RecoveryStatus[]> = {
  pending: ['arranged', 'disputed', 'cancelled'],
  arranged: ['handed_over', 'disputed', 'cancelled'],
  handed_over: ['recovered', 'disputed'],
  disputed: ['arranged', 'handed_over', 'cancelled', 'closed'],
  recovered: ['closed'],
  closed: [],
  cancelled: []
};

export function assertReportTransition(current: ReportStatus, next: ReportStatus): void {
  if (current === next) return;
  if (!REPORT_TRANSITIONS[current].includes(next)) {
    throw Errors.invalidTransition(
      `Report status cannot transition from '${current}' to '${next}'.`
    );
  }
}

export function assertMatchTransition(current: MatchStatus, next: MatchStatus): void {
  if (current === next) return;
  if (!MATCH_TRANSITIONS[current].includes(next)) {
    throw Errors.invalidTransition(
      `Match status cannot transition from '${current}' to '${next}'.`
    );
  }
}

export function assertClaimTransition(current: ClaimStatus, next: ClaimStatus): void {
  if (current === next) return;
  if (!CLAIM_TRANSITIONS[current].includes(next)) {
    throw Errors.invalidTransition(
      `Claim status cannot transition from '${current}' to '${next}'.`
    );
  }
}

export function assertRecoveryTransition(current: RecoveryStatus, next: RecoveryStatus): void {
  if (current === next) return;
  if (!RECOVERY_TRANSITIONS[current].includes(next)) {
    throw Errors.invalidTransition(
      `Recovery status cannot transition from '${current}' to '${next}'.`
    );
  }
}

export function canUserApplyRecoveryTransition(
  isClaimant: boolean,
  isFinder: boolean,
  isAdmin: boolean,
  current: RecoveryStatus,
  next: RecoveryStatus
): boolean {
  if (isAdmin) return true;
  if (!isClaimant && !isFinder) return false;

  // Non-admin participants can arrange handover, confirm handover/recovery, or flag a dispute,
  // but cannot unilaterally resolve disputes or close arbitrary cases without valid progression.
  if (current === 'pending' && next === 'arranged') return isFinder || isClaimant;
  if (current === 'arranged' && next === 'handed_over') return isFinder;
  if (current === 'handed_over' && next === 'recovered') return isClaimant;
  if ((current === 'arranged' || current === 'handed_over') && next === 'disputed') {
    return isClaimant || isFinder;
  }
  return false;
}
