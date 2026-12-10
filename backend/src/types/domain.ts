export type DbRole = 'user' | 'admin';
export type ApiRole = 'USER' | 'ADMIN';

export type AccountStatus = 'active' | 'restricted' | 'disabled';

export type ReportStatus =
  | 'active'
  | 'match_found'
  | 'claim_pending'
  | 'recovered'
  | 'closed'
  | 'suspended';

export type AnalysisStatus =
  | 'pending'
  | 'processing'
  | 'completed'
  | 'failed'
  | 'retry_required';

export type MatchStatus =
  | 'detected'
  | 'reviewing'
  | 'accepted'
  | 'rejected'
  | 'claim_in_progress'
  | 'closed';

export type ClaimStatus =
  | 'submitted'
  | 'verification_pending'
  | 'review_required'
  | 'verification_supported'
  | 'rejected'
  | 'withdrawn'
  | 'recovery_in_progress'
  | 'completed';

export type VerificationStatus =
  | 'in_progress'
  | 'more_information_required'
  | 'review_required'
  | 'supported'
  | 'unsuccessful'
  | 'cancelled';

export type RecoveryStatus =
  | 'pending'
  | 'arranged'
  | 'handed_over'
  | 'recovered'
  | 'disputed'
  | 'closed'
  | 'cancelled';

export type NotificationType =
  | 'potential_match'
  | 'claim_update'
  | 'verification_update'
  | 'recovery_update'
  | 'account_security'
  | 'system';

export interface ProfileRecord {
  id: string;
  full_name: string;
  email?: string;
  role: DbRole;
  account_status: AccountStatus;
  avatar_path: string | null;
  created_at: string;
  updated_at: string;
}

export interface LostReportRecord {
  id: string;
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
  status: ReportStatus;
  analysis_status: AnalysisStatus;
  created_at: string;
  updated_at: string;
}

export interface FoundReportRecord {
  id: string;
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
  status: ReportStatus;
  analysis_status: AnalysisStatus;
  created_at: string;
  updated_at: string;
}

export interface PrivateCluePayload {
  distinctive_marks?: string;
  stickers?: string[];
  accessories?: string;
  private_description?: string;
  proof_reference?: string;
}

export interface PrivateItemClueRecord {
  id: string;
  lost_report_id: string;
  clue_payload: PrivateCluePayload;
  created_at: string;
  updated_at: string;
}

export interface ExtractedAttributes {
  category: string;
  brand: string | null;
  colour: string | null;
  shape: string | null;
  material: string | null;
  visible_logos: string[];
  distinctive_markings: string[];
  visible_features: string[];
  uncertain_attributes: string[];
}

export interface ItemAnalysisRecord {
  id: string;
  report_type: 'lost' | 'found';
  report_id: string;
  provider: string;
  model_name: string | null;
  extracted_attributes: ExtractedAttributes | Record<string, unknown>;
  uncertainty: string[];
  raw_response_metadata: Record<string, unknown>;
  status: AnalysisStatus;
  error_code: string | null;
  created_at: string;
}

export interface SignalScore {
  available: boolean;
  score: number | null;
  weight: number;
  normalized_weight?: number;
  method?: string;
  reason?: string;
}

export interface ScoreBreakdown {
  visual_similarity: SignalScore;
  description_similarity: SignalScore;
  item_characteristics: SignalScore;
  location_proximity: SignalScore;
  time_proximity: SignalScore;
}

export interface MatchRecord {
  id: string;
  lost_report_id: string;
  found_report_id: string;
  score: number;
  score_breakdown: ScoreBreakdown;
  matching_attributes: string[];
  conflicting_attributes: string[];
  explanation: string | null;
  algorithm_version: string;
  status: MatchStatus;
  reviewed_by: string | null;
  reviewed_at: string | null;
  review_reason: string | null;
  created_at: string;
  updated_at: string;
}

export interface ClaimRecord {
  id: string;
  match_id: string;
  claimant_user_id: string;
  status: ClaimStatus;
  submitted_note: string | null;
  review_reason: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface VerificationQuestion {
  question_id: string;
  text: string;
  clue_area: string;
}

export interface VerificationAnswer {
  question_id: string;
  answer: string;
  submitted_at: string;
}

export interface VerificationEvaluation {
  outcome_recommendation: 'supported' | 'review_required' | 'more_information_required' | 'unsuccessful';
  confidence_band: 'high' | 'moderate' | 'low';
  consistency_summary: string;
  conflicts_detected: string[];
  question_assessments: Array<{
    question_id: string;
    consistent: 'consistent' | 'partial' | 'inconsistent' | 'unverified';
    note: string;
  }>;
  evaluated_by: 'gemini' | 'deterministic_fallback';
  evaluated_at: string;
}

export interface VerificationSessionRecord {
  id: string;
  claim_id: string;
  status: VerificationStatus;
  questions: VerificationQuestion[];
  answers: VerificationAnswer[];
  evaluation: VerificationEvaluation | Record<string, unknown>;
  attempt_number: number;
  started_at: string;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface RecoveryRecord {
  id: string;
  claim_id: string;
  coordinator_user_id: string | null;
  status: RecoveryStatus;
  handover_location: string | null;
  handover_scheduled_at: string | null;
  handover_notes: string | null;
  handed_over_at: string | null;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface NotificationRecord {
  id: string;
  user_id: string;
  type: NotificationType;
  title: string;
  body: string;
  related_entity_type: string | null;
  related_entity_id: string | null;
  read_at: string | null;
  created_at: string;
}

export interface AuditLogRecord {
  id: string;
  actor_user_id: string | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  details: Record<string, unknown>;
  request_id: string | null;
  created_at: string;
}

export interface PlatformSettingsRecord {
  id: 'default';
  platform_display_name: string;
  min_candidate_match_score: number;
  high_match_threshold: number;
  max_verification_attempts: number;
  updated_by: string | null;
  updated_at: string;
}
