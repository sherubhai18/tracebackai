import { describe, expect, it } from 'vitest';
import {
  assertClaimTransition,
  assertMatchTransition,
  assertRecoveryTransition,
  assertReportTransition,
  canUserApplyRecoveryTransition
} from '../utils/stateMachine.js';

describe('Workflow State Machines & Transition Authorization', () => {
  it('enforces valid report transitions and rejects closed->active mutations', () => {
    expect(() => assertReportTransition('active', 'match_found')).not.toThrow();
    expect(() => assertReportTransition('recovered', 'closed')).not.toThrow();
    expect(() => assertReportTransition('closed', 'active')).toThrow();
  });

  it('enforces match and claim transitions', () => {
    expect(() => assertMatchTransition('detected', 'claim_in_progress')).not.toThrow();
    expect(() => assertMatchTransition('closed', 'accepted')).toThrow();
    expect(() => assertClaimTransition('submitted', 'verification_pending')).not.toThrow();
    expect(() => assertClaimTransition('review_required', 'recovery_in_progress')).not.toThrow();
    expect(() => assertClaimTransition('rejected', 'recovery_in_progress')).toThrow();
  });

  it('prevents skipping recovery steps or unauthorized recovery completions', () => {
    expect(() => assertRecoveryTransition('pending', 'recovered')).toThrow();
    expect(() => assertRecoveryTransition('pending', 'arranged')).not.toThrow();
    expect(() => assertRecoveryTransition('arranged', 'handed_over')).not.toThrow();
    expect(() => assertRecoveryTransition('handed_over', 'recovered')).not.toThrow();

    // Non-admin claimant cannot jump recovery to arranged/handed_over unilaterally if finder-only
    expect(canUserApplyRecoveryTransition(true, false, false, 'arranged', 'handed_over')).toBe(false);
    // Finder can mark handed_over from arranged
    expect(canUserApplyRecoveryTransition(false, true, false, 'arranged', 'handed_over')).toBe(true);
    // Claimant can confirm received ('recovered') from handed_over
    expect(canUserApplyRecoveryTransition(true, false, false, 'handed_over', 'recovered')).toBe(true);
    // Outsider cannot touch recovery
    expect(canUserApplyRecoveryTransition(false, false, false, 'handed_over', 'recovered')).toBe(false);
  });
});
