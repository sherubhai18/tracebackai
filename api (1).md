# TRACEBACK AI --- API Specification

**Version:** 1.0\
**API style:** REST\
**Base path:** `/api/v1`\
**Backend deployment:** Google Cloud Run\
**Authentication:** Supabase Auth access tokens\
**Database:** Supabase PostgreSQL\
**AI provider:** Google Gemini\
**Related documents:** PRD, `design.md`, `architecture.md`,
`database.md`

------------------------------------------------------------------------

## 1. Purpose

This document defines the backend API contract for TRACEBACK AI, an
AI-powered Lost & Found Recovery Platform.

The API supports: - Supabase-authenticated user and administrator
access. - Lost and found item reports. - Secure photograph upload. -
Gemini image and description analysis. - Candidate match discovery and
review. - Ownership claims and verification sessions. - Recovery
coordination. - Notifications. - Administrative operations and audit
history.

The API is designed for a hackathon MVP using a **modular monolith**
deployed on Google Cloud Run. Routes may be implemented in one backend
service, organized by domain modules.

> This is a proposed API contract. Antigravity should implement and test
> the endpoints, request schemas, response schemas and authorization
> rules. Do not treat an endpoint as implemented merely because it
> appears in this document.

## 2. API conventions

### Base URL

``` text
https://<cloud-run-service-domain>/api/v1
```

Health endpoint:

``` text
GET /health
```

### Content type

JSON endpoints use:

``` http
Content-Type: application/json
Accept: application/json
```

Image upload may use a direct authorized Supabase Storage upload or a
backend-mediated multipart upload, depending on the implemented upload
flow.

### Authentication header

All protected routes require a valid Supabase access token:

``` http
Authorization: Bearer <supabase_access_token>
```

The backend must validate the token and load the current profile and
role. Never trust a user ID or role supplied in the request body as
proof of identity.

### Roles

  -----------------------------------------------------------------------
  Role                                Description
  ----------------------------------- -----------------------------------
  `USER`                              Can manage own reports, view
                                      permitted matches, submit claims
                                      and participate in own recovery
                                      workflows.

  `ADMIN`                             Can access authorized
                                      administrative review and
                                      management operations.
  -----------------------------------------------------------------------

Public registration may create only `USER` accounts. Admin provisioning
must be performed through a trusted process.

### Response envelope

Successful responses should use a consistent structure:

``` json
{
  "success": true,
  "data": {},
  "meta": {
    "request_id": "req_example"
  }
}
```

Error responses:

``` json
{
  "success": false,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Please check the submitted fields.",
    "details": []
  },
  "meta": {
    "request_id": "req_example"
  }
}
```

Do not include stack traces, database credentials, provider secrets,
private ownership clues or internal prompts in API responses.

## 3. HTTP status codes

  Status   Meaning
  -------- ---------------------------------------------------
  `200`    Request completed
  `201`    Resource created
  `202`    Processing accepted and continuing asynchronously
  `204`    Request completed with no response body
  `400`    Invalid request or invalid workflow transition
  `401`    Missing, expired or invalid authentication
  `403`    Authenticated but not authorized
  `404`    Resource not found or not visible to this user
  `409`    Duplicate or conflicting operation
  `413`    Upload too large
  `415`    Unsupported media type
  `422`    Valid request structure but semantically invalid
  `429`    Rate limit exceeded
  `500`    Unexpected server error
  `502`    Upstream provider failure
  `503`    Temporarily unavailable

For private resources, avoid revealing whether another user's record
exists. A `404` may be preferable to disclosing its existence.

## 4. Common data models

These are representative response shapes. Return only fields the current
caller is authorized to see.

### 4.1 Current user

``` json
{
  "id": "uuid",
  "full_name": "Javid",
  "email": "user@example.com",
  "role": "USER",
  "account_status": "active"
}
```

### 4.2 Lost report

``` json
{
  "id": "uuid",
  "item_name": "Silver laptop",
  "category": "laptop",
  "brand": "HP",
  "colour": "silver",
  "description": "Silver laptop with a small blue sticker.",
  "last_seen_location": "College library",
  "last_seen_at": "2026-12-10T09:30:00Z",
  "image_url": "short-lived-authorized-url",
  "status": "active",
  "analysis_status": "completed",
  "created_at": "2026-12-10T10:00:00Z"
}
```

### 4.3 Found report

``` json
{
  "id": "uuid",
  "item_name": "Laptop",
  "category": "laptop",
  "brand": "HP",
  "colour": "silver",
  "description": "Silver laptop found near the library.",
  "found_location": "Near college library",
  "found_at": "2026-12-10T10:15:00Z",
  "image_url": "short-lived-authorized-url",
  "status": "active",
  "analysis_status": "completed",
  "created_at": "2026-12-10T10:20:00Z"
}
```

### 4.4 Match

``` json
{
  "id": "uuid",
  "score": 86.5,
  "score_breakdown": {
    "visual_similarity": {
      "available": false,
      "score": null
    },
    "description_similarity": {
      "available": true,
      "score": 88
    },
    "item_characteristics": {
      "available": true,
      "score": 92
    },
    "location_proximity": {
      "available": true,
      "score": 70
    },
    "time_proximity": {
      "available": true,
      "score": 85
    }
  },
  "matching_attributes": [
    "silver colour",
    "laptop category",
    "similar location"
  ],
  "conflicting_attributes": [],
  "explanation": "The reports share several item and context attributes.",
  "status": "detected",
  "created_at": "2026-12-10T10:30:00Z"
}
```

Only include signal scores that were actually calculated. Do not claim
image-embedding similarity unless an image embedding model and vector
search are implemented.

### 4.5 Pagination

List endpoints should support:

``` text
?page=1&limit=20&sort_by=created_at&sort_order=desc
```

Suggested response metadata:

``` json
{
  "page": 1,
  "limit": 20,
  "total": 45,
  "total_pages": 3
}
```

Enforce a reasonable maximum page size, for example 100.

------------------------------------------------------------------------

## 5. Endpoint catalogue

### 5.1 System and identity

  Method    Endpoint       Auth     Purpose
  --------- -------------- -------- ---------------------------------
  `GET`     `/health`      Public   Service health
  `GET`     `/api/v1/me`   User     Current profile and role
  `PATCH`   `/api/v1/me`   User     Update permitted profile fields

### 5.2 Lost reports

  ------------------------------------------------------------------------------------------
  Method            Endpoint                             Auth              Purpose
  ----------------- ------------------------------------ ----------------- -----------------
  `POST`            `/api/v1/reports/lost`               User              Create lost
                                                                           report

  `GET`             `/api/v1/reports/lost`               User              List reports
                                                                           visible to caller

  `GET`             `/api/v1/reports/lost/:id`           User/Admin        Read authorized
                                                                           report

  `PATCH`           `/api/v1/reports/lost/:id`           Owner/Admin       Update permitted
                                                                           fields

  `POST`            `/api/v1/reports/lost/:id/analyze`   Owner/Admin       Start or retry
                                                                           analysis

  `POST`            `/api/v1/reports/lost/:id/close`     Owner/Admin       Close report
                                                                           through validated
                                                                           workflow
  ------------------------------------------------------------------------------------------

### 5.3 Found reports

  -------------------------------------------------------------------------------------------
  Method            Endpoint                              Auth              Purpose
  ----------------- ------------------------------------- ----------------- -----------------
  `POST`            `/api/v1/reports/found`               User              Create found
                                                                            report

  `GET`             `/api/v1/reports/found`               User              List reports
                                                                            visible to caller

  `GET`             `/api/v1/reports/found/:id`           User/Admin        Read authorized
                                                                            report

  `PATCH`           `/api/v1/reports/found/:id`           Owner/Admin       Update permitted
                                                                            fields

  `POST`            `/api/v1/reports/found/:id/analyze`   Owner/Admin       Start or retry
                                                                            analysis

  `POST`            `/api/v1/reports/found/:id/close`     Owner/Admin       Close report
                                                                            through validated
                                                                            workflow
  -------------------------------------------------------------------------------------------

### 5.4 Media

  ---------------------------------------------------------------------------------------------
  Method            Endpoint                                Auth              Purpose
  ----------------- --------------------------------------- ----------------- -----------------
  `POST`            `/api/v1/media/upload-authorizations`   User              Request
                                                                              authorized upload
                                                                              instructions

  `POST`            `/api/v1/media/confirm-upload`          User              Confirm object
                                                                              upload and
                                                                              ownership

  `GET`             `/api/v1/media/:id/access`              Authorized user   Obtain
                                                                              short-lived
                                                                              access URL
  ---------------------------------------------------------------------------------------------

### 5.5 Matches

  ---------------------------------------------------------------------------------------
  Method            Endpoint                        Auth                Purpose
  ----------------- ------------------------------- ------------------- -----------------
  `GET`             `/api/v1/matches`               User                List matches
                                                                        involving
                                                                        caller's reports

  `GET`             `/api/v1/matches/:id`           Participant/Admin   View authorized
                                                                        match details

  `POST`            `/api/v1/matches/:id/recheck`   Owner/Admin         Request matching
                                                                        refresh where
                                                                        permitted
  ---------------------------------------------------------------------------------------

### 5.6 Claims and verification

  --------------------------------------------------------------------------------------------------
  Method            Endpoint                                     Auth              Purpose
  ----------------- -------------------------------------------- ----------------- -----------------
  `POST`            `/api/v1/matches/:id/claims`                 Eligible User     Submit ownership
                                                                                   claim

  `GET`             `/api/v1/claims`                             User/Admin        List own claims
                                                                                   or admin queue

  `GET`             `/api/v1/claims/:id`                         Claimant/Admin    View permitted
                                                                                   claim details

  `POST`            `/api/v1/claims/:id/verification-sessions`   Claimant          Start
                                                                                   verification

  `GET`             `/api/v1/verification/:sessionId`            Claimant/Admin    Read permitted
                                                                                   session state

  `POST`            `/api/v1/verification/:sessionId/answers`    Claimant          Submit answer

  `POST`            `/api/v1/verification/:sessionId/complete`   Claimant          Submit session
                                                                                   for evaluation
  --------------------------------------------------------------------------------------------------

### 5.7 Recoveries

  ---------------------------------------------------------------------------------------------------
  Method            Endpoint                                    Auth                Purpose
  ----------------- ------------------------------------------- ------------------- -----------------
  `GET`             `/api/v1/recoveries`                        Participant/Admin   List permitted
                                                                                    recovery cases

  `GET`             `/api/v1/recoveries/:id`                    Participant/Admin   Read recovery
                                                                                    details

  `POST`            `/api/v1/recoveries/:id/transitions`        Authorized          Request valid
                                                                participant/Admin   state transition

  `POST`            `/api/v1/recoveries/:id/confirm-handover`   Authorized          Record handover
                                                                participant/Admin   confirmation
  ---------------------------------------------------------------------------------------------------

### 5.8 Notifications

  ----------------------------------------------------------------------------------------
  Method            Endpoint                           Auth              Purpose
  ----------------- ---------------------------------- ----------------- -----------------
  `GET`             `/api/v1/notifications`            User              List own
                                                                         notifications

  `PATCH`           `/api/v1/notifications/:id/read`   Owner             Mark notification
                                                                         read

  `POST`            `/api/v1/notifications/read-all`   User              Mark all own
                                                                         notifications
                                                                         read
  ----------------------------------------------------------------------------------------

### 5.9 Admin operations

  --------------------------------------------------------------------------------------------
  Method            Endpoint                               Auth              Purpose
  ----------------- -------------------------------------- ----------------- -----------------
  `GET`             `/api/v1/admin/dashboard`              Admin             Platform summary

  `GET`             `/api/v1/admin/reports/lost`           Admin             Search lost
                                                                             reports

  `GET`             `/api/v1/admin/reports/found`          Admin             Search found
                                                                             reports

  `GET`             `/api/v1/admin/matches`                Admin             Review candidate
                                                                             matches

  `POST`            `/api/v1/admin/matches/:id/decision`   Admin             Accept, reject or
                                                                             flag candidate

  `GET`             `/api/v1/admin/verifications`          Admin             Review
                                                                             verification
                                                                             queue

  `POST`            `/api/v1/admin/claims/:id/decision`    Admin             Record claim
                                                                             review decision

  `GET`             `/api/v1/admin/recoveries`             Admin             Manage recovery
                                                                             cases

  `GET`             `/api/v1/admin/users`                  Admin             Search users

  `GET`             `/api/v1/admin/analytics`              Admin             Aggregate
                                                                             platform metrics

  `GET`             `/api/v1/admin/audit-logs`             Admin             Search audit
                                                                             history
  --------------------------------------------------------------------------------------------

The admin API must not expose private clues or claimant answers by
default. Provide only the protected evidence needed for a specific
authorized review.

------------------------------------------------------------------------

## 6. Detailed request and response contracts

### 6.1 Get current user

``` http
GET /api/v1/me
Authorization: Bearer <token>
```

Response `200`:

``` json
{
  "success": true,
  "data": {
    "id": "uuid",
    "full_name": "Javid",
    "email": "user@example.com",
    "role": "USER",
    "account_status": "active"
  }
}
```

The role is loaded from the trusted profile record, not from request
parameters or editable user metadata.

### 6.2 Create lost report

``` http
POST /api/v1/reports/lost
Authorization: Bearer <token>
Content-Type: application/json
```

Request:

``` json
{
  "item_name": "Silver laptop",
  "category": "laptop",
  "brand": "HP",
  "colour": "silver",
  "description": "Silver laptop with a small blue sticker.",
  "last_seen_location": "College library",
  "last_seen_at": "2026-12-10T09:30:00Z",
  "image_path": "user-uuid/lost/report-uuid/image.webp",
  "location": {
    "latitude": 17.0,
    "longitude": 78.0
  },
  "private_clues": {
    "distinctive_marks": "Private owner-only description",
    "stickers": ["blue sticker near corner"]
  }
}
```

The coordinates and clue values above are illustrative. The backend must
validate the image path belongs to the authenticated user and move
private clues into the protected table. It must not persist
`private_clues` in the general report record.

Response `201`:

``` json
{
  "success": true,
  "data": {
    "id": "report-uuid",
    "status": "active",
    "analysis_status": "pending"
  }
}
```

Processing may continue asynchronously. Return `202` if the
implementation queues analysis rather than completing it during the
request.

### 6.3 Create found report

``` http
POST /api/v1/reports/found
Authorization: Bearer <token>
```

Request:

``` json
{
  "item_name": "Laptop",
  "category": "laptop",
  "brand": "HP",
  "colour": "silver",
  "description": "Silver laptop found near the library.",
  "found_location": "Near college library",
  "found_at": "2026-12-10T10:15:00Z",
  "image_path": "user-uuid/found/report-uuid/image.webp",
  "location": {
    "latitude": 17.0,
    "longitude": 78.0
  },
  "custody_notes": "Stored with the campus help desk."
}
```

Response `201`:

``` json
{
  "success": true,
  "data": {
    "id": "report-uuid",
    "status": "active",
    "analysis_status": "pending"
  }
}
```

Do not collect or expose guessed owner details from the finder.

### 6.4 List reports

Example:

``` http
GET /api/v1/reports/lost?page=1&limit=20&status=active&category=laptop
Authorization: Bearer <token>
```

Supported filters should be explicitly allow-listed: - `status` -
`category` - `created_from` - `created_to` - `page` - `limit` -
`sort_by` - `sort_order`

Users receive their own records unless the product explicitly defines a
safe public or match-candidate view. Admin access is separately
authorized.

### 6.5 Start or retry AI analysis

``` http
POST /api/v1/reports/lost/:id/analyze
Authorization: Bearer <token>
```

Response `202`:

``` json
{
  "success": true,
  "data": {
    "report_id": "report-uuid",
    "analysis_status": "processing",
    "message": "Image analysis has started."
  }
}
```

The backend: 1. Confirms report access. 2. Loads the image from private
storage. 3. Calls Gemini from server-side code. 4. Validates structured
output. 5. Saves analysis metadata and attributes. 6. Triggers candidate
matching. 7. Updates report processing status.

Provider errors must not delete or invalidate the original report.

### 6.6 List matches

``` http
GET /api/v1/matches?page=1&limit=20
Authorization: Bearer <token>
```

Response:

``` json
{
  "success": true,
  "data": [
    {
      "id": "match-uuid",
      "score": 86.5,
      "status": "detected",
      "matching_attributes": [
        "silver colour",
        "laptop category"
      ],
      "conflicting_attributes": [],
      "explanation": "Several item attributes and contextual details are similar."
    }
  ],
  "meta": {
    "page": 1,
    "limit": 20,
    "total": 1
  }
}
```

The caller may see only safe details for reports participating in their
own match. Do not expose private ownership clues, another user's private
contact information or protected custody information.

### 6.7 Create claim

``` http
POST /api/v1/matches/:id/claims
Authorization: Bearer <token>
```

Request:

``` json
{
  "submitted_note": "I believe this may be my item."
}
```

Response `201`:

``` json
{
  "success": true,
  "data": {
    "id": "claim-uuid",
    "match_id": "match-uuid",
    "status": "submitted"
  }
}
```

Backend checks: - Caller is authenticated. - Match is eligible for a
claim. - Caller is authorized to claim against the lost report. -
Duplicate active claims are handled. - Rate limits and abuse checks
pass.

### 6.8 Start verification session

``` http
POST /api/v1/claims/:id/verification-sessions
Authorization: Bearer <token>
```

Response `201`:

``` json
{
  "success": true,
  "data": {
    "session_id": "session-uuid",
    "status": "in_progress",
    "question": {
      "question_id": "question-1",
      "text": "Describe a distinctive mark on the item."
    },
    "current_question": 1,
    "total_questions": 3
  }
}
```

The backend retrieves protected clues and generates questions. The
response must not contain expected answers, private clue payloads or
internal evaluation instructions.

### 6.9 Submit verification answer

``` http
POST /api/v1/verification/:sessionId/answers
Authorization: Bearer <token>
```

Request:

``` json
{
  "question_id": "question-1",
  "answer": "There is a small blue sticker near the upper corner."
}
```

Response:

``` json
{
  "success": true,
  "data": {
    "session_id": "session-uuid",
    "answer_received": true,
    "next_question_available": true,
    "status": "in_progress"
  }
}
```

Do not return a direct correctness hint that exposes the expected
answer. Store the answer and evaluation securely.

### 6.10 Complete verification

``` http
POST /api/v1/verification/:sessionId/complete
Authorization: Bearer <token>
```

Response:

``` json
{
  "success": true,
  "data": {
    "session_id": "session-uuid",
    "status": "review_required",
    "message": "Your responses have been submitted for review."
  }
}
```

Possible user-facing outcomes: - `more_information_required` -
`review_required` - `supported` - `unsuccessful`

A supported AI result is not legal proof of ownership. Uncertain or
conflicting cases must be routed to human review.

### 6.11 Admin match decision

``` http
POST /api/v1/admin/matches/:id/decision
Authorization: Bearer <admin_token>
```

Request:

``` json
{
  "decision": "accept_for_claim",
  "reason": "The candidate reports have sufficient matching evidence for the claim workflow."
}
```

Allowed decisions should be an explicit enum such as: -
`accept_for_claim` - `reject_candidate` - `flag_for_review`

Response:

``` json
{
  "success": true,
  "data": {
    "match_id": "match-uuid",
    "status": "accepted"
  }
}
```

Acceptance means the candidate can proceed; it does not establish
ownership.

### 6.12 Admin claim decision

``` http
POST /api/v1/admin/claims/:id/decision
Authorization: Bearer <admin_token>
```

Request:

``` json
{
  "decision": "approve_for_recovery",
  "reason": "Verification evidence reviewed and accepted."
}
```

Possible decisions: - `approve_for_recovery` -
`request_more_information` - `reject_claim`

Require a reason for rejection and record reviewer identity and
timestamp.

### 6.13 Recovery transition

``` http
POST /api/v1/recoveries/:id/transitions
Authorization: Bearer <token>
```

Request:

``` json
{
  "next_status": "arranged",
  "reason": "Handover time coordinated with the relevant participants."
}
```

The backend validates: - Current state. - Requested next state. - Caller
role and relationship to the recovery. - Required evidence or
confirmations. - Whether the action is idempotent.

Response:

``` json
{
  "success": true,
  "data": {
    "recovery_id": "recovery-uuid",
    "status": "arranged"
  }
}
```

Do not allow the frontend to directly write arbitrary status values.

### 6.14 Notifications

``` http
GET /api/v1/notifications?page=1&limit=20
Authorization: Bearer <token>
```

Mark one read:

``` http
PATCH /api/v1/notifications/:id/read
Authorization: Bearer <token>
```

Mark all read:

``` http
POST /api/v1/notifications/read-all
Authorization: Bearer <token>
```

Only the notification owner may read or update their notification state.

------------------------------------------------------------------------

## 7. Admin dashboard API

### Dashboard summary

``` http
GET /api/v1/admin/dashboard
Authorization: Bearer <admin_token>
```

Example response:

``` json
{
  "success": true,
  "data": {
    "total_lost_reports": 120,
    "total_found_reports": 95,
    "potential_matches": 34,
    "pending_verifications": 8,
    "active_recoveries": 5,
    "recovered_items": 21
  }
}
```

All values must come from actual database queries. Do not hardcode
sample metrics in the deployed admin dashboard.

### Analytics

``` http
GET /api/v1/admin/analytics?from=2026-12-01&to=2026-12-31
Authorization: Bearer <admin_token>
```

Return only aggregated metrics required by the dashboard. Avoid
unnecessary personal information in analytics responses.

### Audit logs

``` http
GET /api/v1/admin/audit-logs?page=1&limit=50&action=claim_reviewed
Authorization: Bearer <admin_token>
```

Audit log search should be read-only. The API must not provide ordinary
update or delete endpoints for audit entries.

------------------------------------------------------------------------

## 8. AI service contracts

AI provider calls must happen in the backend, never directly from
browser code.

### 8.1 Image analysis service

Logical internal operation:

``` text
analyzeItemImage(reportType, reportId)
```

Input: - Report type. - Report ID. - Authorized image object path. -
User-provided description.

Output:

``` json
{
  "category": "laptop",
  "brand": "HP",
  "colour": "silver",
  "visible_features": [
    "small blue sticker near corner"
  ],
  "uncertain_attributes": [
    "exact model"
  ]
}
```

Requirements: - Validate output against a schema. - Preserve
uncertainty. - Do not infer hidden serial numbers or unseen details. -
Save model/provider metadata. - Make failures retryable. - Do not expose
internal prompts.

### 8.2 Matching service

Logical internal operation:

``` text
findCandidateMatches(reportType, reportId)
```

Responsibilities: 1. Load validated attributes. 2. Retrieve eligible
opposite-type reports. 3. Compare descriptions and item characteristics.
4. Compare location and timestamps where data exists. 5. Add
image-vector similarity only if a compatible embedding model is
implemented. 6. Calculate a reproducible score. 7. Store score
components, conflicts and explanation. 8. Notify authorized report
participants.

Proposed initial scoring weights:

  Signal                     Weight
  ------------------------ --------
  Visual similarity             40%
  Description similarity        25%
  Item characteristics          15%
  Location proximity            10%
  Time proximity                10%

These are initial product assumptions, not validated accuracy claims.
Missing signals must be marked unavailable and handled through a
documented normalization rule.

### 8.3 Verification service

Logical internal operations:

``` text
createVerificationSession(claimId)
submitVerificationAnswer(sessionId, questionId, answer)
evaluateVerificationSession(sessionId)
```

Requirements: - Retrieve private clues only in trusted backend code. -
Generate questions without revealing expected answers. - Store claimant
answers securely. - Evaluate responses against protected evidence. -
Rate-limit attempts. - Route ambiguous or conflicting outcomes to admin
review. - Return only safe user-facing status.

The model must not directly approve claims, change recovery states or
execute arbitrary database writes.

------------------------------------------------------------------------

## 9. Authorization matrix

  -----------------------------------------------------------------------
  Resource                USER                    ADMIN
  ----------------------- ----------------------- -----------------------
  Own profile             Read/update allowed     Read as operationally
                          fields                  needed

  Own lost reports        Read/create/update      Review/manage
                          permitted fields        

  Own found reports       Read/create/update      Review/manage
                          permitted fields        

  Other users' private    No                      Protected review
  clues                                           operation only when
                                                  necessary

  Own match summaries     Read                    Read/review

  Other users' private    No                      Only fields needed for
  match data                                      review

  Own claims              Read/create             Review

  Verification answers    Submit and view safe    Protected review
                          session state           operation

  Recoveries user         Read and permitted      Manage
  participates in         actions                 

  Own notifications       Read/update read state  No blanket access
                                                  required

  Audit logs              No                      Read-only
  -----------------------------------------------------------------------

Authorization must be enforced in backend middleware and database RLS.
The frontend's route guards are only a usability feature.

------------------------------------------------------------------------

## 10. Validation and rate limiting

### Request validation

Validate: - Required fields. - String length and allowed formats. -
Timestamp format and reasonable ranges. - Coordinate ranges. - UUID path
parameters. - Enum values. - File MIME type and size. - Ownership of
uploaded object paths. - Pagination limits and filter allow-lists.

### Suggested initial rate limits

These are configurable starting values, not security guarantees:

  Operation              Example limit
  ---------------------- ----------------------------------------------
  Sign-in attempts       Supabase Auth controls plus abuse protection
  Report creation        10 per user per hour
  AI analysis retry      5 per report per hour
  Claim creation         5 per user per hour
  Verification answers   10 per session per hour
  Admin decisions        Role-gated; audit every action

Use a shared rate-limit store or provider-level controls if the Cloud
Run service can scale to multiple instances. In-memory counters are not
reliable across instances or restarts.

------------------------------------------------------------------------

## 11. Idempotency and concurrency

For operations that may be retried: - Accept an `Idempotency-Key` header
for report creation, claim creation and recovery transitions where
appropriate. - Store and enforce idempotency keys server-side. - Add
database unique constraints for duplicate match pairs. - Use
transactions for related database writes. - Prevent two concurrent
verification completions from creating duplicate recoveries. - Re-check
current status inside the transaction before applying a state
transition. - Do not assume a disabled frontend button prevents
duplicate requests.

Example:

``` http
Idempotency-Key: 8f6d-example-client-generated-key
```

The key must be scoped to the authenticated user and operation.

------------------------------------------------------------------------

## 12. Error catalogue

  -------------------------------------------------------------------------------
  Error code                                           HTTP Meaning
  ---------------------------- ---------------------------- ---------------------
  `AUTH_REQUIRED`                                       401 Missing or invalid
                                                            session

  `FORBIDDEN`                                           403 Insufficient
                                                            permissions

  `RESOURCE_NOT_FOUND`                                  404 Resource missing or
                                                            not visible

  `VALIDATION_ERROR`                                    400 Invalid input

  `DUPLICATE_CLAIM`                                     409 Active claim already
                                                            exists

  `DUPLICATE_MATCH`                                     409 Candidate pair
                                                            already exists

  `INVALID_STATE_TRANSITION`                            409 Requested workflow
                                                            transition is not
                                                            allowed

  `FILE_TOO_LARGE`                                      413 Upload exceeds
                                                            configured size

  `UNSUPPORTED_FILE_TYPE`                               415 File type is not
                                                            accepted

  `RATE_LIMITED`                                        429 Too many requests

  `AI_PROVIDER_UNAVAILABLE`                             502 Gemini unavailable or
                                                            timed out

  `AI_OUTPUT_INVALID`                                   502 Provider output
                                                            failed validation

  `STORAGE_UNAVAILABLE`                                 503 Storage service
                                                            unavailable

  `INTERNAL_ERROR`                                      500 Unexpected server
                                                            failure
  -------------------------------------------------------------------------------

Error messages must be actionable without exposing private system
details.

------------------------------------------------------------------------

## 13. Security requirements

-   Verify Supabase JWTs on every protected backend request.
-   Load role from trusted server-side profile data.
-   Never trust client-supplied `user_id`, `role`, `reviewed_by` or
    `coordinator_user_id` without authorization checks.
-   Never expose Supabase service-role keys or Gemini API keys to the
    frontend.
-   Keep private Storage buckets and issue short-lived signed URLs.
-   Apply RLS to all client-accessible tables.
-   Keep private clues and verification evaluation server-only.
-   Validate and sanitize Gemini output.
-   Rate-limit sensitive actions.
-   Audit admin decisions and recovery transitions.
-   Avoid logging passwords, tokens, private clues, raw verification
    answers or secrets.
-   Use HTTPS for deployed traffic.
-   Configure CORS to allow only the deployed frontend origins.
-   Use safe error responses and request IDs.

------------------------------------------------------------------------

## 14. Suggested backend folder structure

``` text
backend/
└── src/
    ├── app.ts
    ├── server.ts
    ├── config/
    │   ├── env.ts
    │   └── cors.ts
    ├── middleware/
    │   ├── authenticate.ts
    │   ├── authorizeRole.ts
    │   ├── validateRequest.ts
    │   ├── rateLimit.ts
    │   └── errorHandler.ts
    ├── routes/
    │   ├── health.routes.ts
    │   ├── me.routes.ts
    │   ├── reports.routes.ts
    │   ├── media.routes.ts
    │   ├── matches.routes.ts
    │   ├── claims.routes.ts
    │   ├── verification.routes.ts
    │   ├── recoveries.routes.ts
    │   ├── notifications.routes.ts
    │   └── admin.routes.ts
    ├── modules/
    │   ├── reports/
    │   ├── media/
    │   ├── ai-analysis/
    │   ├── matching/
    │   ├── claims/
    │   ├── verification/
    │   ├── recoveries/
    │   ├── notifications/
    │   └── audit/
    ├── integrations/
    │   ├── supabase/
    │   └── gemini/
    ├── validators/
    └── utils/
```

Adapt this to the actual starter repository rather than restructuring
needlessly.

------------------------------------------------------------------------

## 15. Environment variables

Example only; never commit actual values.

``` env
# Frontend
VITE_SUPABASE_URL=
VITE_SUPABASE_ANON_KEY=
VITE_API_BASE_URL=

# Backend only
SUPABASE_URL=
SUPABASE_SERVICE_ROLE_KEY=
GEMINI_API_KEY=
FRONTEND_ORIGIN=
PORT=
```

Use the current Supabase publishable/anon key appropriate to the
project. The service-role key is backend-only and must never be prefixed
with `VITE_`.

Store deployed secrets using Cloud Run environment configuration or a
secret manager. Keep `.env.example` blank or populated only with
placeholders.

------------------------------------------------------------------------

## 16. Testing checklist

### Authentication and authorization

-   [ ] Missing token returns 401.
-   [ ] Expired/invalid token returns 401.
-   [ ] USER cannot call ADMIN routes.
-   [ ] User cannot set their own role.
-   [ ] User cannot access another user's private report.

### Reports and media

-   [ ] Valid lost report creates a database record.
-   [ ] Valid found report creates a database record.
-   [ ] Invalid fields are rejected.
-   [ ] Unsupported and oversized images are rejected.
-   [ ] User cannot attach another user's storage object.
-   [ ] Failed image upload does not create a broken report.

### AI and matching

-   [ ] Gemini is called only from backend.
-   [ ] Valid output is schema-validated and stored.
-   [ ] Invalid provider output is rejected safely.
-   [ ] Provider timeout preserves the original report.
-   [ ] Candidate matches have reproducible score breakdowns.
-   [ ] Missing visual embeddings are reported as unavailable.

### Claims and verification

-   [ ] Only eligible users can create claims.
-   [ ] Duplicate active claims are handled.
-   [ ] Expected answers never reach the browser.
-   [ ] Verification attempts are rate-limited.
-   [ ] Ambiguous answers route to review.
-   [ ] User cannot access another claimant's session.

### Recovery and admin

-   [ ] Non-admin cannot make admin decisions.
-   [ ] Invalid state transitions are rejected.
-   [ ] Recovery transitions record actor and timestamp.
-   [ ] Audit events are created for sensitive decisions.
-   [ ] Notifications go only to authorized recipients.

### Deployment

-   [ ] `/health` responds.
-   [ ] Cloud Run binds to the configured `PORT`.
-   [ ] CORS is restricted to expected origins.
-   [ ] Secrets are configured server-side.
-   [ ] Public demo works from a clean browser session.

------------------------------------------------------------------------

## 17. Hackathon implementation priority

With the stated 1--2 hour build window, implement in this order:

**P0 --- Core vertical slice** 1. Health and authentication middleware.
2. `GET /me`. 3. Create/list lost reports. 4. Create/list found reports.
5. Secure image upload. 6. Gemini analysis. 7. Candidate matching and
match listing. 8. Claim creation. 9. Basic verification session and
answer submission. 10. Admin review and recovery transition.

**P1 --- Important** - Notifications. - Audit logging. - Search and
filters. - Better validation and rate limits. - Full RLS integration
tests.

**P2 --- Stretch** - True image embeddings and pgvector search. -
Realtime subscriptions. - Email/SMS notifications. - Advanced analytics
and geospatial search.

Build and test the complete report → match → claim → verification →
recovery flow before implementing every optional endpoint.

------------------------------------------------------------------------

## 18. Definition of done

-   [ ] API routes follow the documented conventions.
-   [ ] Request and response schemas are implemented and validated.
-   [ ] Supabase access tokens are verified server-side.
-   [ ] Role and resource authorization work.
-   [ ] Lost/found reports persist correctly.
-   [ ] Image upload uses private storage.
-   [ ] Gemini calls remain server-side.
-   [ ] Match results are explainable and honest about unavailable
    signals.
-   [ ] Private verification data never reaches unauthorized clients.
-   [ ] Admin decisions are protected and audited.
-   [ ] Recovery state transitions are validated.
-   [ ] Errors are consistent and safe.
-   [ ] API integration tests pass.
-   [ ] Cloud Run health check and deployed smoke tests pass.

------------------------------------------------------------------------

**API principle:** Every endpoint must have a clear owner, explicit
request and response contracts, server-side authorization, safe error
handling and a testable outcome.
