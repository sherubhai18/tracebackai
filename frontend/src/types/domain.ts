export type ApiRole = 'USER' | 'ADMIN';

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

export interface UserProfile {
  id: string;
  full_name: string;
  email: string;
  role: ApiRole;
  account_status: 'active' | 'restricted' | 'disabled';
  avatar_path?: string | null;
  created_at?: string;
}

export interface ReportSummary {
  id: string;
  user_id: string;
  item_name: string | null;
  category: string;
  brand: string | null;
  colour: string | null;
  description: string;
  visible_characteristics: string | null;
  last_seen_location?: string;
  last_seen_at?: string;
  found_location?: string;
  found_at?: string;
  custody_notes?: string | null;
  image_path: string;
  image_url: string | null;
  status: ReportStatus;
  analysis_status: AnalysisStatus;
  created_at: string;
  updated_at: string;
  reporter_name?: string;
  finder_name?: string;
  analysis_summary?: {
    status: AnalysisStatus;
    model_name: string | null;
    extracted_attributes: Record<string, unknown>;
    uncertainty: string[];
    created_at: string;
  } | null;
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

export interface MatchSummary {
  id: string;
  score: number;
  score_breakdown: ScoreBreakdown;
  matching_attributes: string[];
  conflicting_attributes: string[];
  explanation: string | null;
  algorithm_version: string;
  status: MatchStatus;
  caller_role_in_match?: 'lost_owner' | 'finder' | 'admin';
  can_claim?: boolean;
  existing_claim_id?: string | null;
  existing_claim_status?: ClaimStatus | null;
  lost_report_summary: {
    id: string;
    item_name: string;
    category: string;
    brand: string | null;
    colour: string | null;
    description?: string;
    last_seen_location: string;
    last_seen_at: string;
    image_url: string | null;
    status?: ReportStatus;
  } | null;
  found_report_summary: {
    id: string;
    item_name: string;
    category: string;
    brand: string | null;
    colour: string | null;
    description?: string;
    found_location: string;
    found_at: string;
    image_url: string | null;
    status?: ReportStatus;
    custody_notes?: string | null;
  } | null;
  created_at: string;
  updated_at: string;
}

export interface ClaimSummary {
  id: string;
  match_id: string;
  claimant_user_id: string;
  status: ClaimStatus;
  submitted_note: string | null;
  review_reason: string | null;
  created_at: string;
  updated_at: string;
  match_score: number | null;
  item_summary: {
    item_name: string;
    category: string;
    found_location: string | null;
    found_at: string | null;
    image_url: string | null;
  } | null;
  latest_verification: {
    id: string;
    status: VerificationStatus;
    answered_count: number;
    total_questions: number;
    attempt_number: number;
  } | null;
  recovery_id: string | null;
}

export interface SanitizedVerificationSession {
  id: string;
  claim_id: string;
  status: VerificationStatus;
  claim_status?: ClaimStatus;
  review_reason?: string | null;
  attempt_number: number;
  questions: Array<{ question_id: string; text: string }>;
  answered_question_ids: string[];
  answers_submitted_count: number;
  total_questions: number;
  answers: Array<{ question_id: string; answer: string; submitted_at: string }>;
  user_summary: string;
  item_context?: {
    item_name: string;
    category: string;
    match_score: number | null;
    found_location: string | null;
    found_at: string | null;
    image_url: string | null;
  } | null;
  started_at: string;
  completed_at: string | null;
}

export interface RecoveryItem {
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
  participant_role?: 'claimant' | 'finder' | 'admin';
  item_name?: string;
  image_url?: string | null;
  claimant_name?: string;
  finder_name?: string;
  match_score?: number | null;
  item_summary?: {
    item_name: string;
    category: string;
    brand: string | null;
    colour: string | null;
    image_url: string | null;
    found_location: string | null;
  } | null;
}

export interface NotificationItem {
  id: string;
  user_id: string;
  type: string;
  title: string;
  body: string;
  related_entity_type: string | null;
  related_entity_id: string | null;
  read_at: string | null;
  created_at: string;
}

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  total_pages: number;
}
