# TRACEBACK AI — Agent Instructions

**File:** `AGENTS.md`  
**Version:** 1.0  
**Applies to:** All AI coding agents and human contributors working in this repository  
**Product:** AI-powered Lost & Found Recovery Platform

This file is the repository-wide working agreement. Follow it before changing code. If a task conflicts with these instructions, stop and explain the conflict rather than silently weakening security or changing the agreed product direction.

---

## 1. Product mission

TRACEBACK AI helps people recover lost belongings by connecting lost-item reports with found-item reports.

The core experience is:

1. A user reports a lost item or a found item, including a photograph, description, time and location.
2. The backend analyses available evidence and finds plausible counterpart reports.
3. The system ranks candidate matches and explains the supporting and conflicting signals.
4. A claimant submits a claim and completes an ownership-verification process based on private clues.
5. An administrator reviews uncertain or disputed cases and coordinates a safe handover.
6. The recovery status is recorded and relevant users are notified.

**The central demo path is:** report lost item → report found item → AI-assisted candidate match → ownership verification → admin review where needed → recovery status.

AI similarity is not proof of ownership. Never present a match score as certainty or allow an AI response alone to authorize release of an item.

## 2. Agreed technology baseline

Keep this stack stable unless the project owner explicitly approves a change.

| Layer | Technology |
|---|---|
| Frontend | React + Vite |
| Language | TypeScript preferred; follow the existing repository if already established |
| Styling | Tailwind CSS |
| Authentication | Supabase Auth (email/password) |
| Database | Supabase PostgreSQL |
| File storage | Supabase Storage, private buckets |
| Realtime | Supabase Realtime where it adds clear value |
| Backend | One modular API application deployed to Google Cloud Run |
| AI | Google Gemini, called from the backend only |
| Optional vector search | PostgreSQL `pgvector`, only if a compatible embedding model is actually configured |

Use a **modular monolith**, not microservices. Keep modules separated in code while keeping deployment and integration simple for a solo hackathon project.

Do not introduce Firebase, a second database, another AI provider, a new state-management framework, or a new deployment platform without explicit approval.

## 3. Repository reconnaissance before coding

Before making changes:

1. Inspect the existing directory tree, package scripts, dependencies, environment examples and current implementation.
2. Read the relevant project documents: `TRACEBACK_AI_PRD_v1.0.docx`, `design.md`, `architecture.md`, `database.md` and `api.md` when present.
3. Identify what is already implemented. Do not overwrite working code or regenerate the application from scratch just because a task mentions a feature.
4. Check the current branch and working tree. Preserve unrelated user changes.
5. Reuse existing components, utilities, types, API clients and conventions.
6. If a required document or implementation detail is missing, state the assumption and choose the smallest reversible implementation.

Do not claim a feature is complete until it exists, is wired into the application and has been tested.

## 4. Product scope and priorities

### P0 — required vertical slice

Prioritize a working end-to-end path over a large collection of disconnected screens:

- Public landing page and authentication.
- User profile and role-aware routing.
- Create and view lost reports.
- Create and view found reports.
- Secure image upload and image display.
- Backend-driven item analysis.
- Candidate match generation and explanation.
- Claim submission.
- Ownership verification workflow.
- Admin review and decision.
- Recovery status tracking.
- Basic in-app notifications and audit events for sensitive actions.

### P1 — add after P0 works

- Better filters, search, pagination and dashboard summaries.
- Realtime refresh for relevant status changes.
- Admin analytics and export where feasible.
- More complete empty, loading, error and retry states.
- Improved accessibility and mobile polish.

### P2 — optional enhancements

- pgvector-based image embedding retrieval, if a compatible embedding model is available and tested.
- Advanced analytics, sophisticated notification channels and nonessential automation.

Do not spend hackathon time building P2 features while the P0 recovery flow is incomplete.

## 5. Roles and access model

The MVP has only two authenticated roles:

- `USER`: can manage their own reports, view matches they are authorized to see, submit claims, complete verification and track their recoveries.
- `ADMIN`: can review and manage reports, matches, claims, verification outcomes and recoveries according to explicit server-side permissions.

Lost reporter, finder and claimant are **activities of a USER account**, not separate roles or portals.

### Authentication rules

- Use Supabase Auth for identity and session management.
- The frontend may use a Supabase access token, but the backend must verify it on every protected request.
- Do not trust a user ID, role, owner ID or admin flag supplied by the browser.
- Do not provide public admin registration.
- Provision admin accounts through a trusted setup process.
- Enforce authorization in backend handlers and database RLS. Hiding a button or route is not authorization.
- Deny access by default when identity, role or resource ownership cannot be established.

## 6. Security and privacy — non-negotiable

1. **Secrets:** Never place Gemini API keys, Supabase service-role keys or other server secrets in frontend code, committed files, client-visible environment variables or logs.
2. **Environment:** Read secrets from server-side environment variables or the deployment secret manager. Keep `.env` files out of version control; maintain a safe `.env.example` with placeholder values only.
3. **Storage:** Use private storage buckets for item photographs. Validate file type, size and ownership. Use short-lived signed URLs or an authorized backend delivery path.
4. **Private clues:** Ownership clues and verification answers are sensitive. Do not return them from ordinary report endpoints, expose them in browser state, include them in logs, or show them to the finder/claimant.
5. **Verification:** Send only the minimum necessary evidence to the AI service. Validate and constrain its output. Keep the final decision under backend/admin control.
6. **Authorization:** Apply record-level checks to every read and write. Verify ownership of the specific report, claim, match or recovery.
7. **Input validation:** Validate request bodies, query parameters, identifiers, file metadata and AI output on the server.
8. **Abuse prevention:** Rate-limit report creation, uploads, claims and verification attempts. Avoid unlimited retries.
9. **Auditability:** Record sensitive administrative decisions and important state transitions in an append-only audit log. Do not allow ordinary users to modify audit records.
10. **Errors:** Do not return stack traces, secrets, raw provider errors or private evidence to clients.
11. **AI trust boundary:** Treat all model output as untrusted data. The model must never execute SQL, call privileged tools, change roles, approve claims or directly transition recovery states.
12. **Data minimization:** Collect and expose only information needed for the recovery workflow. Do not reveal exact private location details unnecessarily.

If a task appears to require weakening any of these controls, stop and explain the risk.

## 7. AI analysis and matching rules

### Image and text analysis

- Call Gemini from the backend only.
- Ask for structured, schema-constrained item attributes, such as category, brand, colour, shape, visible markings and distinctive characteristics.
- Parse and validate the response. Handle malformed, incomplete, refused or unavailable responses.
- Store analysis status and validated output. Do not assume every image can be analysed successfully.
- Keep original user descriptions alongside extracted attributes; do not silently replace user-provided information.

### Candidate matching

The matching engine is deterministic backend logic that uses available, validated signals. Initial suggested weights are a starting point, not proven performance:

| Signal | Initial weight |
|---|---:|
| Visual similarity | 40% |
| Description similarity | 25% |
| Item characteristics | 15% |
| Location context | 10% |
| Time context | 10% |

Important rules:

- Do not label attribute overlap as true image-embedding similarity.
- True visual embedding similarity requires a compatible embedding model and a working vector pipeline. If that is not configured, use the available structured attributes and text/context signals and describe the method honestly.
- If a signal is missing, mark it unavailable and normalize the weights across the available signals. Do not silently treat missing evidence as zero or as a perfect match.
- Store the score components and concise reasons so the UI can explain the result.
- Include conflicts and uncertainty, not only similarities.
- Avoid exposing private clues in match explanations.
- A score is a ranking aid, not a probability of ownership and not proof.

### Ownership verification

- Use private clues supplied by the original reporter or other protected evidence.
- Do not reveal the expected answer while asking a question.
- Do not let the claimant see private clues or the finder see claimant answers.
- Use attempt limits and rate limits.
- AI may help generate or evaluate questions, but the backend validates the result and an authorized admin reviews ambiguous or disputed cases.
- Never automatically authorize item release solely because Gemini says a claimant is correct.

## 8. Data and API conventions

Follow `database.md` and `api.md` as the implementation contracts when they are present.

- Use the documented table names, enums, relationships and lifecycle states.
- Use UUID identifiers where the schema specifies them.
- Use timestamps consistently and store timezone-aware values.
- Use database constraints and transactions for integrity-sensitive operations.
- Use migrations for schema changes. Do not rely on undocumented manual dashboard edits.
- Keep API response envelopes and error formats consistent with `api.md`.
- Validate pagination limits and sort fields.
- Use idempotency protection for operations that may be retried, where appropriate.
- Enforce allowed state transitions on the backend; never accept arbitrary status strings from the client.
- Do not create duplicate parallel tables or endpoints for the same concept without a clear migration plan.

If the existing code differs from the documents, inspect the implementation and report the discrepancy. Do not silently create a third competing contract.

## 9. Workflow and state integrity

Implement state changes as explicit, validated transitions. At minimum, preserve the lifecycle concepts documented in `database.md`:

- Reports: draft/submitted, analysis and matching progress, active/closed states.
- Matches: candidate/review states and accepted, rejected or dismissed outcomes.
- Claims: submitted, verification/review and final decision states.
- Recoveries: coordination, handover and completion/cancellation states.

Use the exact enum values in the project schema rather than inventing new spellings. Reject invalid transitions with a clear client-safe error. Use transactions when a single action changes multiple related records. Ensure retries do not create duplicate claims, notifications or audit events.

## 10. Frontend and design system

Follow `design.md`.

### Brand

- Primary purple: `#6D3BE8`
- Pure white: `#FFFFFF`
- Soft lavender: `#F7F5FF`
- Deep purple: `#241A3A`
- Light purple: `#EAE4FA`
- Secondary text: `#64748B`

White is the canvas; purple is the identity. Keep the interface clean, premium, calm and trustworthy. Avoid excessive gradients, decorative glassmorphism and unnecessary animation.

### UX requirements

- Build responsive layouts for desktop, tablet and mobile.
- Keep user and admin navigation clearly distinct.
- Provide loading, empty, success, error and retry states for every asynchronous workflow.
- Use clear status labels and plain language.
- Explain why an AI match was suggested and show uncertainty.
- Never use copy such as “100% match”, “ownership confirmed by AI” or “guaranteed recovery”.
- Use accessible labels, keyboard focus states, adequate contrast and semantic controls.
- Avoid dead buttons, fake charts, fabricated activity, placeholder metrics presented as real data, and links that do nothing.

## 11. Code quality and implementation practices

- Prefer small, cohesive modules and clear names.
- Keep business logic out of React components and route handlers where practical.
- Keep database access behind repository/data-access functions.
- Keep Gemini calls behind a dedicated AI service module.
- Keep authorization checks centralized and explicit.
- Define shared request/response and domain types. Avoid `any`; if unavoidable, isolate it and validate at the boundary.
- Handle asynchronous errors and cancellation appropriately.
- Do not swallow exceptions or return success-shaped fallback data after a failed operation.
- Avoid unnecessary dependencies. Explain why a new dependency is needed before adding it.
- Do not duplicate utilities or create multiple competing API clients.
- Keep comments focused on non-obvious decisions, invariants and security boundaries.
- Do not reformat or rewrite unrelated files.
- Never commit generated secrets, credentials, private user data or local build artifacts.

## 12. Testing expectations

Add or update tests for changed behaviour. Prioritize:

### Authentication and authorization
- Unauthenticated requests are rejected.
- USER cannot access another user's private records.
- USER cannot invoke admin operations.
- ADMIN-only actions are protected on the server.
- Invalid or expired tokens are rejected.

### Reports and media
- Valid lost/found reports can be created and retrieved by authorized users.
- Invalid input and unsupported files are rejected.
- Private images cannot be fetched by unauthorized users.
- Report ownership is enforced.

### AI and matching
- Malformed Gemini output is handled safely.
- Provider failure does not corrupt report data.
- Missing signals are handled transparently.
- Match explanations correspond to stored score components.
- Private clues are never included in public responses.

### Claims, verification and recovery
- Claim creation is authorized and duplicate-safe.
- Verification attempts are limited.
- Private answers remain private.
- Invalid state transitions are rejected.
- Admin decisions are audited.
- Recovery transitions are authorized and consistent.

Run the relevant lint, type-check, test and build commands available in the repository. If a command cannot run, state why. Never report tests as passing unless they were actually run and passed.

## 13. Environment and deployment

- Keep frontend and backend environment variables clearly separated.
- Frontend variables must contain only values intended to be public, such as the Supabase project URL and anon/publishable key.
- Gemini and Supabase service-role credentials belong only in the Cloud Run backend environment or secret manager.
- Configure CORS for the actual deployed frontend origin; do not use unrestricted production CORS.
- Configure Supabase Auth redirect URLs for local and deployed environments.
- Confirm private storage policies and RLS in the deployed project.
- Deploy the backend to Google Cloud Run.
- Do not expose internal admin or diagnostic endpoints publicly without authentication and authorization.
- Do not claim deployment is complete until the deployed URL has been smoke-tested.

## 14. Agent workflow for every task

Use this sequence:

1. **Understand:** Restate the requested outcome and identify the affected user journey.
2. **Inspect:** Read relevant code and project documents before editing.
3. **Plan:** List the smallest set of files and changes required. Identify security and data implications.
4. **Implement:** Make focused changes consistent with existing conventions.
5. **Validate:** Run targeted tests, type checks, lint and build as applicable.
6. **Review:** Check authorization, privacy, error handling, responsive behaviour and accidental unrelated changes.
7. **Report:** Summarize what changed, files touched, commands/tests run and any remaining limitations.

For ambiguous tasks, make a conservative assumption and state it. Ask a question only when the ambiguity blocks safe implementation or could cause substantial rework.

## 15. Definition of done

A task is done only when:

- The requested behaviour is implemented, not merely represented by a static UI.
- The frontend is connected to the intended backend/API where applicable.
- Authentication, authorization and RLS implications are addressed.
- Loading, empty, error and success states are handled.
- Relevant tests and build checks have been run, or limitations are clearly stated.
- No secrets or private evidence are exposed.
- No unrelated working changes have been overwritten.
- The final response accurately distinguishes implemented, tested, deployed and still-pending work.

## 16. Hackathon execution principle

The project is being built by a solo participant under a short deadline. Prefer a reliable, demonstrable vertical slice over breadth. Use realistic seed/demo data only when clearly identified as demo data. Do not fake AI results, database persistence, admin decisions or recovery completion.

When time is limited, simplify the interface or defer optional features; do not remove authentication, server-side authorization, private evidence handling or the core recovery workflow.

---

**Instruction priority:** Security and privacy → data integrity → working end-to-end recovery flow → usability and visual polish → optional enhancements.
