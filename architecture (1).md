# TRACEBACK AI --- System Architecture

**Version:** 1.0\
**Product:** AI-powered Lost & Found Recovery Platform\
**Architecture style:** Modular monolith with managed backend services\
**Primary backend:** Supabase\
**AI provider:** Google Gemini\
**Deployment target:** Google Cloud Run\
**Related documents:** `TRACEBACK_AI_PRD_v1.0.docx`, `design.md`

------------------------------------------------------------------------

## 1. Architecture overview

TRACEBACK AI helps users recover belongings by connecting lost-item
reports with found-item reports. It analyses submitted images and
descriptions, ranks potential matches using contextual signals, supports
ownership verification and coordinates recovery through user and
administrator workflows.

The hackathon implementation should use a **modular monolith**, not a
collection of independently deployed microservices. Keep logical
responsibilities separated in code while minimizing deployment and
integration overhead.

### High-level architecture

``` mermaid
flowchart TB
    U[User Portal] --> WEB[React + Vite Web Application]
    A[Admin Portal] --> WEB
    P[Public Website] --> WEB

    WEB --> AUTH[Supabase Auth]
    WEB --> API[Backend API on Cloud Run]

    API --> DB[(Supabase PostgreSQL)]
    API --> ST[Supabase Storage]
    API --> AI[AI & Matching Modules]
    API --> NOTIF[Notification Module]
    API --> AUDIT[Audit Module]

    AI --> GEM[Google Gemini API]
    AI --> VEC[pgvector - optional embedding search]

    NOTIF --> DB
    AUDIT --> DB
    API --> DB

    DB -. Realtime subscriptions .-> WEB
```

### Main architectural decisions

-   React + Vite provides the public site, User Portal and Admin Portal.
-   Supabase Auth provides identity and login sessions.
-   Supabase PostgreSQL stores application data.
-   Supabase Storage stores report photographs in private buckets.
-   A backend API deployed on Google Cloud Run handles privileged
    operations and AI orchestration.
-   Gemini performs image understanding and assists with verification
    question generation/evaluation.
-   Matching is a deterministic backend module that combines validated
    features and contextual signals.
-   pgvector is an optional enhancement for true image-embedding
    similarity.
-   Supabase Realtime may deliver in-app updates where useful.
-   Sensitive actions are authorized server-side and protected by
    database RLS.

## 2. System boundaries

### 2.1 Frontend

**Technology:** React + Vite.

Responsibilities: - Render public, user and admin experiences. - Handle
form state and client-side validation for usability. - Upload report
data through authorized backend flows. - Display AI analysis, match
explanations and workflow status. - Subscribe to permitted realtime
updates. - Never contain Gemini secrets or Supabase service-role
credentials.

The frontend is not a trusted security boundary. All access checks must
also occur on the backend and in RLS policies.

### 2.2 Backend API

**Deployment:** Google Cloud Run.

Responsibilities: - Verify Supabase access tokens. - Enforce role and
record-level authorization. - Validate requests and file metadata. -
Create and update reports, matches, claims and recoveries. - Request
Gemini analysis from server-side code. - Generate and rank candidate
matches. - Orchestrate ownership verification. - Trigger notifications
and audit events. - Enforce allowed state transitions.

For the hackathon, deploy this as one backend application with separate
modules/routes.

### 2.3 Supabase

Services used: - **Auth:** email/password authentication and session
identity. - **PostgreSQL:** relational application records. -
**Storage:** private report images. - **Realtime:** selected in-app
updates. - **pgvector:** optional image embedding search if a compatible
embedding model is configured.

### 2.4 AI provider

**Google Gemini** is called only from backend services.

Responsibilities: - Extract structured item attributes from photographs
and descriptions. - Generate contextual ownership-verification
questions. - Assist with evaluating claimant answers against protected
evidence. - Return structured outputs that the backend validates before
use.

Gemini output is untrusted input. It must not directly update database
records or decide privileged workflow transitions.

------------------------------------------------------------------------

## 3. Logical backend modules

``` mermaid
flowchart TB
    ROUTER[API Router]
    AUTHZ[Authentication & Authorization]
    REPORTS[Report Management]
    MEDIA[Media Management]
    ANALYSIS[Image & Description Analysis]
    MATCH[Matching Engine]
    CLAIMS[Claims Management]
    VERIFY[Ownership Verification]
    RECOVERY[Recovery Orchestrator]
    NOTIFY[Notification Service]
    AUDIT[Audit Service]
    REPO[Database / Storage Adapters]

    ROUTER --> AUTHZ
    ROUTER --> REPORTS
    ROUTER --> CLAIMS
    ROUTER --> RECOVERY

    REPORTS --> MEDIA
    REPORTS --> ANALYSIS
    ANALYSIS --> MATCH
    MATCH --> CLAIMS
    CLAIMS --> VERIFY
    VERIFY --> RECOVERY

    REPORTS --> NOTIFY
    MATCH --> NOTIFY
    VERIFY --> NOTIFY
    RECOVERY --> NOTIFY

    AUTHZ --> AUDIT
    REPORTS --> AUDIT
    CLAIMS --> AUDIT
    VERIFY --> AUDIT
    RECOVERY --> AUDIT

    REPORTS --> REPO
    MEDIA --> REPO
    ANALYSIS --> REPO
    MATCH --> REPO
    CLAIMS --> REPO
    VERIFY --> REPO
    RECOVERY --> REPO
    NOTIFY --> REPO
    AUDIT --> REPO
```

### Module responsibilities

  -----------------------------------------------------------------------
  Module                              Responsibility
  ----------------------------------- -----------------------------------
  Authentication & Authorization      Validate identity, role and
                                      resource access

  Report Management                   Create, read and update lost/found
                                      reports

  Media Management                    Validate uploads and manage private
                                      image storage

  Image & Description Analysis        Call Gemini and validate structured
                                      item attributes

  Matching Engine                     Retrieve candidates, calculate
                                      scores and explain matches

  Claims Management                   Create and manage claims against
                                      candidate matches

  Ownership Verification              Generate questions and evaluate
                                      responses privately

  Recovery Orchestrator               Coordinate valid recovery state
                                      transitions

  Notification Service                Create in-app notifications for
                                      relevant events

  Audit Service                       Record sensitive actions and
                                      administrative decisions

  Database / Storage Adapters         Centralize persistence and storage
                                      access
  -----------------------------------------------------------------------

------------------------------------------------------------------------

## 4. Identity and access architecture

### Roles

Only two authenticated roles are required for the hackathon MVP:

-   `USER`
-   `ADMIN`

A user can act as a lost-item reporter, finder or claimant through the
same account. These are activities, not separate portal roles.

### Authentication flow

``` mermaid
sequenceDiagram
    actor User
    participant Web as React Application
    participant Auth as Supabase Auth
    participant API as Cloud Run API
    participant DB as Supabase PostgreSQL

    User->>Web: Enter email and password
    Web->>Auth: Sign in
    Auth-->>Web: Session and access token
    Web->>API: Request with access token
    API->>Auth: Validate token / user identity
    Auth-->>API: Verified identity
    API->>DB: Read profile and role
    DB-->>API: USER or ADMIN
    API-->>Web: Authorized response
    Web-->>User: Route to correct portal
```

### Authorization rules

-   Link each profile to `auth.users.id`.
-   Public signup creates only a `USER` profile.
-   Admin accounts are provisioned through a trusted setup process.
-   A user cannot update their own role.
-   Backend endpoints verify the access token and role.
-   RLS policies restrict users to records they are allowed to access.
-   Admin-only operations require an admin role check on the server.
-   Hiding an admin page or navigation link is not an authorization
    mechanism.

### Example authorization matrix

  -----------------------------------------------------------------------
  Resource/action         USER                    ADMIN
  ----------------------- ----------------------- -----------------------
  Create lost report      Own report              As explicitly permitted

  Create found report     Own report              As explicitly permitted

  View own reports        Yes                     Yes

  View another user's     No                      Only through protected
  private clues                                   review workflow, if
                                                  required

  Start a claim           Eligible match          Review/support actions

  Review uncertain claims No                      Yes

  Manage recovery status  Own permitted case      Yes
                          actions                 

  View audit logs         No                      Yes

  Change own role         No                      No
  -----------------------------------------------------------------------

------------------------------------------------------------------------

## 5. Data architecture

Use Supabase PostgreSQL with UUID primary keys, foreign keys,
timestamps, indexes and explicit constraints.

### Entity relationship diagram

``` mermaid
erDiagram
    AUTH_USERS ||--|| PROFILES : has
    PROFILES ||--o{ LOST_REPORTS : creates
    PROFILES ||--o{ FOUND_REPORTS : creates
    LOST_REPORTS ||--o{ ITEM_ANALYSES : analyzed_as
    FOUND_REPORTS ||--o{ ITEM_ANALYSES : analyzed_as
    LOST_REPORTS ||--o{ MATCHES : candidate
    FOUND_REPORTS ||--o{ MATCHES : candidate
    MATCHES ||--o{ CLAIMS : receives
    PROFILES ||--o{ CLAIMS : submits
    CLAIMS ||--o{ VERIFICATION_SESSIONS : has
    CLAIMS ||--o| RECOVERIES : may_create
    PROFILES ||--o{ NOTIFICATIONS : receives
    PROFILES ||--o{ AUDIT_LOGS : acts
```

### Core tables

  ---------------------------------------------------------------------------
  Table                     Purpose                 Important fields
  ------------------------- ----------------------- -------------------------
  `profiles`                User profile and role   `id`, `full_name`,
                                                    `role`, `status`,
                                                    `created_at`

  `lost_reports`            Lost-item submissions   `id`, `user_id`,
                                                    `item_name`, `category`,
                                                    `brand`, `colour`,
                                                    `description`,
                                                    `last_seen_location`,
                                                    `last_seen_at`,
                                                    `image_path`, `status`

  `found_reports`           Found-item submissions  `id`, `user_id`,
                                                    `item_name`, `category`,
                                                    `brand`, `colour`,
                                                    `description`,
                                                    `found_location`,
                                                    `found_at`, `image_path`,
                                                    `status`

  `private_item_clues`      Protected ownership     `id`, `lost_report_id`,
                            clues                   `clue_payload`,
                                                    `created_at`

  `item_analyses`           AI-extracted attributes `id`, `report_type`,
                                                    `report_id`,
                                                    `extracted_attributes`,
                                                    `model`,
                                                    `analysis_status`

  `matches`                 Candidate lost/found    `id`, `lost_report_id`,
                            pairs                   `found_report_id`,
                                                    `score`,
                                                    `score_breakdown`,
                                                    `explanation`, `status`

  `claims`                  Claim against a match   `id`, `match_id`,
                                                    `claimant_user_id`,
                                                    `status`, `review_reason`

  `verification_sessions`   Private Q&A             `id`, `claim_id`,
                            verification            `questions`, `answers`,
                                                    `evaluation`, `status`

  `recoveries`              Handover and recovery   `id`, `claim_id`,
                            case                    `coordinator_user_id`,
                                                    `status`,
                                                    `handover_details`,
                                                    `completed_at`

  `notifications`           In-app notifications    `id`, `user_id`, `type`,
                                                    `title`, `body`,
                                                    `related_entity_id`,
                                                    `read_at`

  `audit_logs`              Sensitive action        `id`, `actor_user_id`,
                            history                 `action`, `entity_type`,
                                                    `entity_id`, `details`,
                                                    `created_at`
  ---------------------------------------------------------------------------

### Data modelling rules

-   `profiles.id` should reference `auth.users.id`.
-   Lost and found reports must reference their submitting user.
-   A match must reference one lost report and one found report.
-   A claim must reference a match and claimant.
-   A verification session must reference a claim.
-   A recovery must reference the claim it resolves.
-   Use JSONB only for variable structured outputs such as extracted
    attributes and score breakdowns; keep core relationships in
    relational columns.
-   Use database constraints to prevent invalid or duplicate
    relationships where possible.
-   Add indexes for foreign keys, status fields, timestamps and common
    search filters.
-   Consider a unique constraint on `(lost_report_id, found_report_id)`
    to prevent duplicate candidate pairs.

### Private data separation

Private ownership clues must not be stored in a general report record
that is routinely returned to the browser.

Recommended approach: - Store private clues in `private_item_clues`. -
Restrict direct table access with RLS. - Allow access only through
trusted backend verification operations. - Do not include clue values in
ordinary report APIs, match cards, finder views or logs. - Avoid logging
raw claimant answers or private clue values.

------------------------------------------------------------------------

## 6. Image and file storage architecture

Use a private Supabase Storage bucket for report photographs.

### Upload flow

``` mermaid
sequenceDiagram
    actor User
    participant Web as React Application
    participant API as Cloud Run API
    participant Storage as Supabase Storage
    participant DB as PostgreSQL

    User->>Web: Select photograph
    Web->>API: Request upload authorization
    API->>API: Verify identity and validate upload request
    API-->>Web: Authorized upload instructions
    Web->>Storage: Upload image
    Storage-->>Web: Object path / upload result
    Web->>API: Submit report with object path
    API->>API: Validate ownership of uploaded object
    API->>DB: Create report record
    DB-->>API: Report created
    API-->>Web: Report ID and processing status
```

### Storage requirements

-   Use private buckets for report images.
-   Validate MIME type, file size and extension on the server.
-   Generate opaque storage object names; do not trust user-provided
    paths.
-   Use short-lived signed URLs when a permitted viewer needs access.
-   Check that the uploaded object belongs to the authenticated user or
    authorized report.
-   Do not expose permanent public image URLs for private reports.
-   Define image retention and deletion rules before production use.

------------------------------------------------------------------------

## 7. AI image analysis architecture

Gemini is used to understand images and descriptions and produce
structured attributes.

### Analysis flow

``` mermaid
sequenceDiagram
    participant API as Cloud Run API
    participant DB as PostgreSQL
    participant Storage as Supabase Storage
    participant Gemini as Gemini API

    API->>DB: Load authorized report
    API->>Storage: Retrieve image securely
    Storage-->>API: Image bytes / secure access
    API->>Gemini: Image + description + structured extraction prompt
    Gemini-->>API: Candidate JSON attributes
    API->>API: Validate schema and normalize fields
    API->>DB: Save analysis result and model metadata
    API-->>API: Trigger matching module
```

### Example structured analysis

``` json
{
  "category": "laptop",
  "brand": "HP",
  "colour": "silver",
  "visible_features": [
    "blue sticker near the corner",
    "dark keyboard"
  ],
  "uncertain_attributes": [
    "exact model"
  ]
}
```

This is an illustrative schema. Actual output must be validated against
a defined JSON schema.

### AI reliability rules

-   Treat model output as untrusted.
-   Validate required fields, types and allowed values.
-   Preserve uncertainty and missing information.
-   Never invent a brand, serial number or distinctive mark.
-   Store model name, processing status and timestamp.
-   Make analysis retryable after provider errors.
-   Do not lose a submitted report if Gemini is unavailable.
-   Allow users to correct appropriate descriptive fields.

------------------------------------------------------------------------

## 8. Matching engine architecture

The matching engine is a backend module, not a decision made solely by
the language model.

### Candidate generation and ranking

``` mermaid
flowchart TD
    R[New lost/found report] --> A[Load validated item attributes]
    A --> C[Retrieve eligible opposite-type reports]
    C --> F[Compare item characteristics]
    F --> D[Compare descriptions]
    D --> L[Compare location context]
    L --> T[Compare timestamps]
    T --> V{Embedding search configured?}
    V -->|Yes| E[Calculate image-vector similarity]
    V -->|No| N[Mark embedding signal unavailable]
    E --> S[Calculate weighted score]
    N --> S
    S --> X[Generate explanation and conflicts]
    X --> M[Persist ranked candidate matches]
    M --> Q[Notify authorized users]
```

### Proposed scoring model

Initial configurable weights:

  Signal                       Weight
  ------------------------ ----------
  Visual similarity               40%
  Description similarity          25%
  Item characteristics            15%
  Location proximity              10%
  Time proximity                  10%
  **Total**                  **100%**

Formula:

\[ S = 0.40V + 0.25D + 0.15C + 0.10L + 0.10T \]

Where each component is normalized to a 0--100 range.

These are proposed initial weights, not validated accuracy claims or
official challenge scoring rules.

### Important distinction: image understanding vs image embeddings

-   Gemini image understanding extracts semantic attributes such as
    category, colour, brand and visible marks.
-   Image embeddings represent an image as a numeric vector.
-   pgvector can search stored vectors by similarity.
-   Attribute comparison is not the same as embedding-based image
    similarity.

Only show a true visual embedding score if an actual compatible
embedding model is implemented and its vectors are stored and queried.

### Match record

Store: - Lost report ID - Found report ID - Overall score - Individual
signal scores - Matching attributes - Conflicting attributes -
Explanation - Algorithm version - Match status - Created/updated
timestamps

A match is a lead for further review, never proof of ownership.

------------------------------------------------------------------------

## 9. Ownership verification architecture

Ownership verification must protect the facts that only the genuine
owner should know.

### Verification flow

``` mermaid
sequenceDiagram
    actor Claimant
    participant Web as User Portal
    participant API as Cloud Run API
    participant Private as Protected Clue Store
    participant Gemini as Gemini API
    participant DB as PostgreSQL
    actor Admin

    Claimant->>Web: Start claim
    Web->>API: Create claim request
    API->>API: Verify user and match eligibility
    API->>Private: Retrieve authorized private clues
    Private-->>API: Protected evidence
    API->>Gemini: Generate questions without exposing answers
    Gemini-->>API: Candidate questions
    API->>API: Validate and sanitize questions
    API->>DB: Create verification session
    API-->>Web: First question
    Claimant->>Web: Submit answer
    Web->>API: Answer submission
    API->>API: Evaluate against protected evidence
    API->>DB: Store protected evaluation outcome
    API-->>Web: Continue / review required
    API->>Admin: Route uncertain case for review
```

### Verification rules

-   Do not send expected answers to the browser.
-   Do not include private clues in prompts that are visible to users.
-   Generate questions that do not disclose the answer.
-   Keep claimant answers and evaluation evidence protected.
-   Use server-side evaluation.
-   Rate-limit repeated attempts.
-   Flag inconsistent or suspicious answers.
-   Route ambiguous results to an administrator.
-   Keep an audit trail of decisions without logging raw secrets.

### Verification outcomes

-   `IN_PROGRESS`
-   `MORE_INFORMATION_REQUIRED`
-   `REVIEW_REQUIRED`
-   `SUPPORTED`
-   `UNSUCCESSFUL`
-   `CANCELLED`

The exact final enum should be aligned with database migrations and UI
labels.

AI support is evidence for a review decision, not legal proof of
ownership.

------------------------------------------------------------------------

## 10. Recovery orchestration

The recovery orchestrator manages allowed transitions after a claim has
been reviewed.

### Suggested recovery state flow

``` mermaid
stateDiagram-v2
    [*] --> MATCH_IDENTIFIED
    MATCH_IDENTIFIED --> CLAIM_SUBMITTED
    CLAIM_SUBMITTED --> VERIFICATION_IN_PROGRESS
    VERIFICATION_IN_PROGRESS --> REVIEW_REQUIRED
    VERIFICATION_IN_PROGRESS --> VERIFICATION_SUPPORTED
    REVIEW_REQUIRED --> VERIFICATION_SUPPORTED
    REVIEW_REQUIRED --> REJECTED
    VERIFICATION_SUPPORTED --> HANDOVER_ARRANGED
    HANDOVER_ARRANGED --> RECOVERED
    HANDOVER_ARRANGED --> DISPUTED
    DISPUTED --> REVIEW_REQUIRED
    RECOVERED --> CLOSED
    REJECTED --> CLOSED
```

### Orchestration requirements

-   Every transition must be validated server-side.
-   Record actor, timestamp, previous state and new state.
-   Require a reason for rejection or exceptional transitions.
-   Do not mark an item recovered merely because a claimant passed an AI
    check.
-   Require authorized confirmation of handover.
-   Notify only users who are entitled to receive the update.
-   Make recovery operations idempotent where practical.

------------------------------------------------------------------------

## 11. Notifications and realtime updates

### MVP notification approach

Persist notifications in the `notifications` table.

Trigger events include: - Potential match created. - Claim submitted. -
Verification requires more information. - Admin review completed. -
Handover arranged. - Recovery completed.

### Realtime

Supabase Realtime may subscribe to permitted notification rows or
selected status changes.

Rules: - Subscribe only to the signed-in user's permitted records. - RLS
must protect subscription data. - Realtime is a delivery mechanism, not
the source of truth. - The database remains authoritative. - The UI
should recover by fetching current state after reconnecting.

Email, SMS and push notifications are optional future extensions.

------------------------------------------------------------------------

## 12. API design

Use a versioned REST API on Cloud Run. The exact route names may be
adapted during implementation, but keep responsibilities consistent.

### Authentication context

The frontend sends the Supabase access token:

``` http
Authorization: Bearer <supabase_access_token>
```

The backend verifies the token before processing protected requests.

### Suggested endpoints

  --------------------------------------------------------------------------------------------
  Method                  Endpoint                                     Purpose
  ----------------------- -------------------------------------------- -----------------------
  `GET`                   `/api/v1/me`                                 Current user profile
                                                                       and role

  `POST`                  `/api/v1/reports/lost`                       Create lost report

  `GET`                   `/api/v1/reports/lost`                       List permitted lost
                                                                       reports

  `GET`                   `/api/v1/reports/lost/:id`                   Read authorized lost
                                                                       report

  `POST`                  `/api/v1/reports/found`                      Create found report

  `GET`                   `/api/v1/reports/found`                      List permitted found
                                                                       reports

  `GET`                   `/api/v1/reports/found/:id`                  Read authorized found
                                                                       report

  `POST`                  `/api/v1/reports/:type/:id/analyze`          Request/retry AI
                                                                       analysis

  `GET`                   `/api/v1/matches`                            List matches visible to
                                                                       current user

  `GET`                   `/api/v1/matches/:id`                        Read authorized match
                                                                       details

  `POST`                  `/api/v1/matches/:id/claims`                 Create claim

  `POST`                  `/api/v1/verification/:id/answers`           Submit verification
                                                                       answer

  `GET`                   `/api/v1/verification/:id`                   Read own permitted
                                                                       session status

  `GET`                   `/api/v1/recoveries`                         List permitted recovery
                                                                       cases

  `GET`                   `/api/v1/notifications`                      List own notifications

  `PATCH`                 `/api/v1/notifications/:id/read`             Mark own notification
                                                                       read

  `GET`                   `/api/v1/admin/reports`                      Admin report management

  `GET`                   `/api/v1/admin/verifications`                Admin verification
                                                                       queue

  `POST`                  `/api/v1/admin/claims/:id/decision`          Record admin decision

  `POST`                  `/api/v1/admin/recoveries/:id/transitions`   Apply authorized
                                                                       recovery transition

  `GET`                   `/api/v1/admin/audit-logs`                   Admin audit log search

  `GET`                   `/health`                                    Deployment health check
  --------------------------------------------------------------------------------------------

All endpoints must validate input, enforce permissions, return safe
error messages and avoid leaking private clues.

------------------------------------------------------------------------

## 13. Database security and RLS

Enable RLS on every table exposed through Supabase client access.

### Policy intent

  -------------------------------------------------------------------------
  Table                     USER policy intent      ADMIN policy intent
  ------------------------- ----------------------- -----------------------
  `profiles`                Read/update permitted   Read permitted
                            own profile fields      profiles; role changes
                                                    via trusted process

  `lost_reports`            Read/manage own report; Read/manage according
                            only safe fields for    to admin workflow
                            authorized match views  

  `found_reports`           Read/manage own report; Read/manage according
                            only safe fields for    to admin workflow
                            authorized match views  

  `private_item_clues`      No direct client access No general direct
                                                    client access;
                                                    protected backend
                                                    workflow only

  `item_analyses`           Read permitted analysis Read permitted analysis
                            summaries for own       records
                            reports                 

  `matches`                 Read only matches       Review all permitted
                            involving user's        candidate matches
                            eligible report and     
                            safe fields             

  `claims`                  Read/create own claims  Review and decide
                                                    claims

  `verification_sessions`   Read own permitted      Review through
                            session state, not      protected admin
                            protected evaluation    workflow
                            secrets                 

  `recoveries`              Read permitted          Manage authorized
                            participant cases       recovery workflow

  `notifications`           Read/update own         No blanket access
                            notifications           needed unless
                                                    operationally justified

  `audit_logs`              No access               Read-only access to
                                                    permitted logs
  -------------------------------------------------------------------------

This table describes policy intent, not copy-paste SQL. Implement and
test each policy against actual foreign-key relationships and user
identity.

### Secrets management

Never place these in browser code: - Supabase service-role key. - Gemini
API key. - Database passwords. - Any privileged signing secret.

Use Cloud Run environment variables or secret management for backend
credentials.

------------------------------------------------------------------------

## 14. Failure handling and reliability

  -----------------------------------------------------------------------
  Failure                             Required behaviour
  ----------------------------------- -----------------------------------
  Gemini timeout                      Preserve report; mark analysis
                                      retryable; show clear status

  Gemini invalid JSON                 Reject invalid output; log safe
                                      error metadata; retry or request
                                      review

  Image upload failure                Do not create a report pointing to
                                      a missing object

  Database failure                    Return safe error; do not show
                                      false success

  Duplicate matching event            Avoid duplicate match records where
                                      possible

  Realtime disconnect                 Refetch authoritative state

  Unauthorized access                 Return 401/403 without revealing
                                      whether private records exist

  Cloud Run restart                   Persist all workflow state in
                                      Supabase, not process memory

  Partial workflow failure            Use idempotency keys or safe retry
                                      patterns for repeated actions
  -----------------------------------------------------------------------

------------------------------------------------------------------------

## 15. Deployment architecture

### Target deployment

``` mermaid
flowchart TB
    B[Browser / Mobile Browser]
    B --> HOST[Frontend Hosting]
    B --> RUN[Google Cloud Run Backend]

    RUN --> SB[Supabase Project]
    RUN --> GM[Gemini API]

    SB --> AUTH[Supabase Auth]
    SB --> PG[(PostgreSQL)]
    SB --> STORE[Storage]
    SB --> RT[Realtime]
```

### Deployment responsibilities

**Frontend** - Build React + Vite static assets. - Configure public
Supabase URL and publishable/anon key as appropriate. - Configure
backend API base URL. - Do not embed server secrets.

**Cloud Run backend** - Bind to the `PORT` environment variable. -
Configure Supabase URL and server credentials securely. - Configure
Gemini API key securely. - Configure CORS for the deployed frontend
origin. - Provide `/health`. - Use structured logs and safe error
handling.

**Supabase** - Apply versioned SQL migrations. - Enable RLS and Storage
policies. - Configure Auth settings and redirect URLs. - Configure
required extensions such as pgvector only if used. - Keep development
and demo credentials separate from production secrets.

### Environment variable example

``` env
# Frontend
VITE_SUPABASE_URL=
VITE_SUPABASE_ANON_KEY=
VITE_API_BASE_URL=

# Backend only
SUPABASE_URL=
SUPABASE_SERVICE_ROLE_KEY=
GEMINI_API_KEY=
PORT=
```

Never commit real `.env` values. Use `.env.example` with blank or
placeholder values.

------------------------------------------------------------------------

## 16. Suggested project structure

``` text
traceback-ai/
├── frontend/
│   ├── src/
│   │   ├── app/
│   │   ├── components/
│   │   ├── layouts/
│   │   ├── pages/
│   │   │   ├── public/
│   │   │   ├── user/
│   │   │   └── admin/
│   │   ├── features/
│   │   │   ├── auth/
│   │   │   ├── reports/
│   │   │   ├── matches/
│   │   │   ├── verification/
│   │   │   ├── recoveries/
│   │   │   └── notifications/
│   │   ├── lib/
│   │   └── styles/
│   └── package.json
├── backend/
│   ├── src/
│   │   ├── routes/
│   │   ├── middleware/
│   │   ├── modules/
│   │   │   ├── auth/
│   │   │   ├── reports/
│   │   │   ├── media/
│   │   │   ├── ai-analysis/
│   │   │   ├── matching/
│   │   │   ├── claims/
│   │   │   ├── verification/
│   │   │   ├── recoveries/
│   │   │   ├── notifications/
│   │   │   └── audit/
│   │   ├── integrations/
│   │   │   ├── supabase/
│   │   │   └── gemini/
│   │   ├── validators/
│   │   ├── config/
│   │   └── server.ts
│   └── package.json
├── supabase/
│   ├── migrations/
│   ├── seed.sql
│   └── config.toml
├── docs/
│   ├── PRD.md
│   ├── design.md
│   └── architecture.md
├── .env.example
├── .gitignore
└── README.md
```

This is a recommended organization. If the hackathon starter project
already has a structure, adapt it without unnecessary restructuring.

------------------------------------------------------------------------

## 17. Testing strategy

### Unit tests

-   Score normalization and weighted match calculation.
-   Attribute comparison and conflict detection.
-   Allowed state transitions.
-   Input validation and schema parsing.
-   Role and permission helpers.

### Integration tests

-   Supabase Auth token verification.
-   Report creation and storage upload.
-   Gemini analysis and malformed response handling.
-   Match persistence and duplicate prevention.
-   Claim and verification workflow.
-   Notification creation.
-   Admin decision and audit logging.

### Security tests

-   User A cannot read User B's private report.
-   User cannot access private ownership clues.
-   User cannot assign self the ADMIN role.
-   User cannot call admin endpoints.
-   User cannot read another claimant's verification answers.
-   Public clients cannot use service-role credentials.
-   Storage objects cannot be accessed without authorization.

### End-to-end demo test

1.  Register or sign in as User A.
2.  Submit a lost-item report with a photograph and private ownership
    clues.
3.  Sign in as User B.
4.  Submit a similar found-item report.
5.  Confirm analysis and candidate matching run.
6.  Sign in as User A and inspect the potential match.
7.  Submit a claim and complete verification.
8.  Sign in as Admin and review uncertain cases.
9.  Advance the case through authorized recovery steps.
10. Confirm the final recovery state and audit history.

Use test accounts and synthetic sample data. Do not use real sensitive
personal information in a public demo.

------------------------------------------------------------------------

## 18. Hackathon implementation order

Build one complete vertical slice before expanding the feature set.

  Order   Work                                                  Priority
  ------- ----------------------------------------------------- ----------
  1       React app, backend skeleton and Supabase connection   P0
  2       Auth, profile and role authorization                  P0
  3       Lost/found report forms and private image upload      P0
  4       Gemini attribute extraction                           P0
  5       Candidate retrieval and deterministic matching        P0
  6       Match list and explanation UI                         P0
  7       Basic claim and ownership verification flow           P0
  8       Admin review and recovery state transitions           P0
  9       In-app notifications and audit events                 P1
  10      pgvector image embeddings and realtime polish         P2

### Scope control

If time is limited: - Prefer a working report-to-recovery flow over
disconnected advanced screens. - Use a modular monolith. - Do not add
microservices, queues or complex infrastructure without a demonstrated
need. - Implement Gemini analysis and honest attribute matching before
attempting image embeddings. - Do not claim a feature is implemented
until it has been tested.

------------------------------------------------------------------------

## 19. Architecture decisions and limitations

  -----------------------------------------------------------------------
  Decision                            Rationale
  ----------------------------------- -----------------------------------
  Modular monolith                    Fast to build and deploy; keeps
                                      domain responsibilities separated

  Supabase                            Provides managed auth, relational
                                      database, storage and realtime

  Gemini server-side integration      Protects API keys and centralizes
                                      prompt/output validation

  Deterministic matching module       Makes scores reproducible and
                                      explanations inspectable

  Optional pgvector                   Adds genuine vector search when an
                                      appropriate embedding model is
                                      available

  Protected verification service      Prevents disclosure of private
                                      ownership clues

  Human review                        Handles uncertain, conflicting or
                                      disputed cases safely

  Cloud Run                           Provides a public deployable
                                      backend with environment-based
                                      configuration
  -----------------------------------------------------------------------

### Known limitations

-   Gemini image understanding alone does not create image embeddings.
-   Text/location/time scoring can rank candidates but cannot guarantee
    item identity.
-   User-entered location text may not support reliable distance
    calculations without coordinates.
-   AI-generated verification questions can be ambiguous or misleading;
    human review remains necessary.
-   Realtime notifications do not replace persisted notification
    records.
-   This hackathon architecture is a starting point, not a complete
    production security or operational certification.

------------------------------------------------------------------------

## 20. Definition of architecture complete

-   [ ] Frontend and backend responsibilities are separated.
-   [ ] Supabase Auth and role checks work.
-   [ ] PostgreSQL schema and migrations are versioned.
-   [ ] RLS policies are enabled and tested.
-   [ ] Private image storage policies are tested.
-   [ ] Gemini calls occur only on the backend.
-   [ ] AI outputs are schema-validated.
-   [ ] Matching scores are reproducible and explainable.
-   [ ] Private clues and claimant answers are protected.
-   [ ] Recovery transitions are validated and audited.
-   [ ] Notifications are persisted.
-   [ ] Cloud Run deployment and health check work.
-   [ ] Environment secrets are not committed.
-   [ ] End-to-end lost-to-recovery workflow passes.

------------------------------------------------------------------------

**Architecture principle:** Keep the system simple to ship, strict about
access control, transparent about AI uncertainty and complete across the
lost-to-recovery workflow.
