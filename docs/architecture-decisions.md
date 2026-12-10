# TRACEBACK AI — Architecture & Specification Decisions

This document records explicit cross-specification reconciliations made during implementation.

## 1. Enum Casing (`database.md` vs `api.md` / `architecture.md`)
- **Observation:** `database.md` defines lowercase PostgreSQL enum literals (`'user' | 'admin'`, `'active'`, `'detected'`, `'submitted'`, `'in_progress'`, `'arranged'`), while `api.md` §4.1 shows `"role": "USER"` and `api.md` §4.2–6.13 uses lowercase workflow statuses (`"active"`, `"detected"`, `"submitted"`, `"in_progress"`, `"arranged"`).
- **Resolution:** PostgreSQL stores exact lowercase enums from `database.md`. The API serializer returns `"USER" | "ADMIN"` for `profile.role` per `api.md` §4.1 while accepting/normalizing role case internally, and uses exact `database.md` lowercase strings for all report, analysis, match, claim, verification, recovery, and notification enum statuses.

## 2. Private Clues Storage (`PRD §8` vs `database.md §6.6` & `api.md §6.2`)
- **Observation:** The summary table in `PRD §8` lists `private_clues` under `lost_reports` with an adjacent schema note advising separation into a protected table. `database.md §6.6` and `api.md §6.2` specify a dedicated `private_item_clues` table with zero browser read access.
- **Resolution:** `lost_reports` omits `private_clues`. All private verification facts are stored strictly in `private_item_clues`, inaccessible to browser clients via RLS and never returned by report, match, or list endpoints.

## 3. Operational Tables for Stateless Cloud Run (`api.md §11` & `architecture.md §14`)
- **Observation:** `api.md §10–11` and `architecture.md §14` require rate-limiting, idempotency keys, and minimal platform settings (`design.md §8.10`) to survive Cloud Run restarts and multi-instance scaling, while `database.md` defines the 11 domain tables.
- **Resolution:** Added `0011_operational_tables.sql` (`idempotency_keys`, `rate_limit_buckets`, `platform_settings`) with strict `service_role`-only access so stateless Cloud Run instances do not rely on process memory for idempotency, rate limiting, or admin threshold settings.

## 4. Visual Similarity vs. Structured Image Understanding
- **Observation:** `AGENTS.md`, `architecture.md`, `database.md`, and `api.md` prohibit labeling Gemini structured attribute extraction as true image-embedding similarity.
- **Resolution:** Unless `pgvector` and a compatible multimodal image embedding pipeline are explicitly configured, `score_breakdown.visual_similarity` is recorded honestly as `{ "available": false, "score": null, "method": "image_embedding_not_configured" }`. Gemini visual attribute extraction (category, brand, colour, shape, material, visible logos, distinctive markings) feeds into `item_characteristics` and `description_similarity`, and overall match score weights are normalized across the actually available signals.

## 5. Verification Evidence Cross-Check
- **Observation:** In the primary demo path, User A reports a lost item (including `private_item_clues`), User B reports a found item (with photo & visible traits), and User A claims the resulting match.
- **Resolution:** Only the lost-report owner (`lost_report.user_id`) may initiate a claim on a match involving their lost report. During verification, the backend generates questions without leaking private clue answers or unseen found-report details, and evaluates claimant answers against both `private_item_clues` and the matched `found_report` evidence/Gemini visual features. Ambiguous or conflicting responses route to `review_required` for admin review; Gemini never autonomously approves ownership release.
