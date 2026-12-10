# TRACEBACK AI --- Design System & UI Specification

**Version:** 1.0\
**Product:** AI-powered Lost & Found Recovery Platform\
**Design direction:** Purple + White · Premium minimal SaaS\
**Source:** TRACEBACK AI PRD v1.0

------------------------------------------------------------------------

## 1. Design vision

TRACEBACK AI should feel like a trustworthy, intelligent recovery
platform---not a generic admin template. The interface should make
reporting, matching, verification and recovery easy to understand.

### Core principles

-   **Clarity first:** users should immediately understand what action
    to take and what state their report is in.
-   **Trust through transparency:** show why a match was suggested and
    what remains uncertain.
-   **Privacy by design:** never reveal private ownership clues or
    expected verification answers.
-   **Consistent systems:** User and Admin Portals share the same design
    language and navigation patterns.
-   **Responsive by default:** layouts must work on desktop, tablet and
    mobile.
-   **Accessible interactions:** semantic HTML, keyboard support,
    visible focus, labels and adequate contrast.

## 2. Brand palette

  -----------------------------------------------------------------------
  Token                   Hex                     Usage
  ----------------------- ----------------------- -----------------------
  Primary Purple          `#6D3BE8`               Primary buttons, active
                                                  navigation, links, key
                                                  actions

  Pure White              `#FFFFFF`               Main canvas, cards,
                                                  modal surfaces

  Soft Lavender           `#F7F5FF`               AI insight panels,
                                                  subtle section
                                                  backgrounds

  Deep Purple             `#241A3A`               Headings and primary
                                                  text

  Light Purple            `#EAE4FA`               Borders, selected
                                                  states, secondary
                                                  highlights

  Secondary Text          `#64748B`               Supporting text,
                                                  metadata, helper copy
  -----------------------------------------------------------------------

### Colour usage rules

-   White is the dominant background.
-   Purple is the primary interaction and brand colour.
-   Lavender is a supporting surface colour, not a replacement for
    white.
-   Deep purple is used for strong text hierarchy.
-   Use semantic status colours only when communicating status: green
    for successful/verified, amber for pending/review, red for
    rejected/error. These are functional status colours, not additional
    brand accents.
-   Do not use gradients as a default. Prefer solid fills and subtle
    borders.
-   Check text and control contrast; never rely on colour alone to
    communicate status.

## 3. Typography

Use a clean sans-serif family such as **Inter** or **Aptos**.

Suggested hierarchy:

  Element           Suggested style
  ----------------- --------------------------
  Page title        24--30 px, semibold/bold
  Section title     16--20 px, semibold
  Card title        14--16 px, semibold
  Body              14--16 px, regular
  Supporting text   12--13 px
  Table content     13--14 px
  Button            14 px, medium/semibold

Keep line lengths readable. Avoid overly small text in tables, forms and
status labels.

## 4. Layout system

### Application shell

Both authenticated portals use a shared application shell:

1.  Persistent left sidebar on desktop.
2.  Top bar with page context, notifications and account menu.
3.  Main content area with consistent page padding.
4.  Responsive navigation drawer on narrow screens.

### Suggested desktop dimensions

-   Sidebar: approximately 240--260 px.
-   Top bar: approximately 64--72 px.
-   Main content: fluid width with a comfortable maximum content width.
-   Page padding: 24--32 px on desktop; 16 px on mobile.
-   Card radius: 12--16 px.
-   Input/button height: approximately 44--48 px.
-   Use a consistent spacing scale based on 4 or 8 px increments.

### Surface treatment

-   White cards with light lavender or neutral borders.
-   Minimal shadows; use elevation only to establish hierarchy.
-   Avoid excessive glassmorphism, decorative gradients and large
    animated elements.
-   Maintain consistent alignment across cards, forms and tables.

## 5. Shared components

Build reusable components before duplicating portal screens.

### Navigation

-   Brand mark and `TRACEBACK AI` wordmark.
-   Active navigation item: pale lavender background and primary purple
    icon/text.
-   Inactive items: deep/secondary text.
-   Admin and User portals must have distinct menu items while
    preserving the same visual pattern.

### Buttons

-   **Primary:** solid `#6D3BE8`, white label.
-   **Secondary:** white surface, purple border/text.
-   **Tertiary:** text-only action.
-   **Destructive:** semantic red treatment for reject/delete actions.
-   Provide hover, focus, disabled and loading states.
-   Avoid icon-only buttons without accessible labels or tooltips.

### Cards

-   White surface.
-   Subtle border.
-   12--16 px radius.
-   Clear title, supporting copy and content hierarchy.
-   Use lavender surfaces for AI explanations and highlighted insights.

### Forms

-   Always show visible labels.
-   Use helper text for private information and upload requirements.
-   Inline validation should explain how to fix the issue.
-   Distinguish required and optional fields.
-   Preserve entered values when a recoverable submission error occurs.

### Tables

-   Clear column headers.
-   Search and filters above the table.
-   Status displayed as text plus a badge.
-   Row actions must have clear labels.
-   Use pagination or incremental loading.
-   On mobile, use stacked cards or horizontally scrollable tables.

### Status badges

Use consistent labels: - Active - Match Found - Pending - In Review -
Verification Supported - Rejected - Recovery Arranged - Recovered -
Closed

Do not use a status badge as the only explanation of a case.

### Feedback states

Every data-driven screen must support: - Loading - Empty - Success -
Error - Permission denied - Offline or provider unavailable, where
applicable

## 6. Public website

### 6.1 Home

**Purpose:** explain TRACEBACK AI and guide visitors to sign in or
register.

Recommended structure: 1. Header with logo, How it works, Sign in and
Get started. 2. Hero headline focused on recovering lost belongings. 3.
Short explanation of AI-assisted matching. 4. Three-step "Report → Match
→ Recover" section. 5. Trust and privacy explanation. 6. Footer.

Avoid claiming guaranteed recovery or perfect AI identification.

### 6.2 How it works

Explain: 1. Report a lost or found item. 2. AI analyses item details and
identifies possible matches. 3. Claimant completes ownership questions.
4. Admin/human review handles uncertain cases. 5. Recovery is
coordinated and recorded.

### 6.3 Authentication

Use a simple, focused sign-in and registration experience.

-   Email and password.
-   Forgot password.
-   Clear error messages.
-   Password visibility control.
-   No public Admin registration.
-   After authentication, route users according to their
    server-controlled role.

## 7. User Portal

### User navigation

-   Dashboard
-   Report Lost Item
-   Report Found Item
-   My Reports
-   AI Matches
-   Verification Centre
-   My Recoveries
-   Notifications
-   Profile

### 7.1 User Dashboard

**Goal:** provide an at-a-glance view of the user's activity and next
steps.

Layout: - Page heading and short welcome line. - Four or five summary
cards: Lost Reports, Found Reports, Potential Matches, Pending
Verification, Recovered Items. - Primary action buttons: Report Lost and
Report Found. - Recent reports list. - Recent AI matches. - Recent
notifications/activity.

Do not display platform-wide statistics in a personal dashboard unless
clearly labelled as platform data.

### 7.2 Report Lost Item

Form sections:

**Item details** - Item name - Category - Brand (optional) - Colour -
Description - Distinctive visible characteristics

**Last seen** - Location - Date and time

**Photograph** - Image upload with preview - Accepted format/size
guidance - Replace/remove image action

**Private ownership clues** - Distinctive marks, stickers, contents or
other facts known to the owner. - Clearly label this information as
private. - Explain that it is used for verification and is not shown
publicly.

Submission states: - Uploading - Analysing image - Report created -
Analysis pending/retry needed - Validation error

### 7.3 Report Found Item

Fields: - Item name or best description - Category - Brand/colour if
known - Description - Found location - Date and time found -
Photograph - Custody/storage notes

Do not ask the finder to guess private owner information. Do not reveal
the lost reporter's private clues.

### 7.4 My Reports

Use tabs or filters for: - Lost reports - Found reports

Each report card/row should show: - Thumbnail - Item title/category -
Created date - Location summary - Current status - Available action
(view details)

### 7.5 AI Matches

This is a signature product screen.

Each match card should show: - Lost-item and found-item thumbnails. -
Item labels and non-sensitive details. - Match score with a clear label
such as "Potential match". - Matching attributes. - Conflicting
attributes. - Short AI explanation. - Next action: View match / Start
claim.

**Important:** a similarity score is not proof of identity. Do not
display a score as a guarantee or imply the AI has established
ownership.

If visual embeddings are not actually implemented, do not label
attribute-based comparison as image-embedding similarity.

### 7.6 Verification Centre

Use a focused, one-question-at-a-time conversation layout.

Show: - Item context without revealing expected answers. - Progress
indicator. - Current question. - Answer input. - Submit/continue
action. - Clear explanation that AI-assisted verification may require
human review.

Do not show: - Private clue values. - Expected answers. - Internal model
prompts. - Sensitive data from the other user's report.

Possible outcomes: - Verification supported - More information
required - Manual review required - Verification unsuccessful

### 7.7 My Recoveries

Show recovery cases as cards or a timeline.

Timeline states: 1. Potential match identified 2. Claim submitted 3.
Verification in progress 4. Review completed 5. Handover arranged 6.
Item returned 7. Case closed

Show only information the user is authorized to see.

### 7.8 Notifications

Notification categories: - Potential match - Claim/verification update -
Recovery update - Account/security event

Each notification should link to the relevant authorized record. Include
read/unread states and an empty state.

### 7.9 Profile

-   Name and email
-   Account details
-   Password recovery/change entry point
-   Sign out

Do not allow users to edit their own role.

## 8. Admin Portal

### Admin navigation

-   Dashboard
-   Lost Reports
-   Found Reports
-   AI Matches
-   Verifications
-   Recoveries
-   Users
-   Analytics
-   Audit Logs
-   Settings

### 8.1 Admin Dashboard

Purpose: operational overview.

Suggested metric cards: - Total Reports - Lost Reports - Found Reports -
Potential Matches - Pending Verifications - Recovered Items

Below the cards: - Reports trend - Recent activity - Pending review
queue - Recovery status summary

Clearly label the date range for charts and aggregate metrics.

### 8.2 Lost Reports

Table columns: - Report ID - Item - Reported by - Location - Date -
Status - Actions

Actions: - View details - Review image and AI analysis - Flag
suspicious/duplicate report - Apply permitted status transition

### 8.3 Found Reports

Table columns: - Report ID - Item - Found by - Location - Date -
Status - Actions

Protect reporter contact and custody details; expose them only to
authorized roles and when needed.

### 8.4 AI Matches

Display candidate pairs with: - Lost report summary - Found report
summary - Match score and score breakdown - Matching attributes -
Conflicting attributes - AI explanation - Review status

Actions: - Accept for claim workflow - Reject candidate - Flag for
further review

Acceptance means the pair can proceed in the workflow; it does not
establish ownership.

### 8.5 Verification Sessions

List: - Session ID - Item/match reference - Claimant - AI assessment -
Progress - Status - Review action

Detail view: - Questions asked - Claimant responses - Evaluation
evidence - Uncertainty/conflict flags - Admin notes and decision reason

Never expose private expected answers beyond the protected verification
service.

### 8.6 Recovery Management

Show: - Recovery ID - Item - Claimant - Finder - Current state -
Coordinator - Last updated

Actions: - Review case - Coordinate handover - Record handover event -
Confirm recovery - Close case

Require confirmation and audit logging for important transitions.

### 8.7 User Management

Show: - User name - Email - Role - Report count - Account status -
Actions

Admin provisioning must be controlled. Do not provide a public "make
admin" action or allow users to modify their own role.

### 8.8 Analytics

Suggested panels: - Reports by category - Lost vs found report trend -
Match volume and outcomes - Verification outcomes - Recovery trend

Use honest aggregate data and label the selected date range. Do not
fabricate metrics for a live product.

### 8.9 Audit Logs

Show: - Timestamp - Actor - Action - Entity - Details - Result

Provide search and filters. Audit entries should be append-only from the
application perspective; ordinary users must not edit or delete them.

### 8.10 Settings

Keep the hackathon settings minimal: - Platform display name - Basic
matching thresholds/configuration (admin-only) - Notification
preferences if implemented

Do not build a complex settings system unless required.

## 9. AI-specific UI patterns

### AI analysis state

When an image is submitted: 1. Show upload progress. 2. Show "Analysing
item" state. 3. Display extracted attributes only after backend
validation. 4. Let the user correct inaccurate user-editable fields. 5.
Preserve uncertainty instead of inventing missing attributes.

### Match explanation

Use a structured explanation: - Similarities - Differences - Missing
information - Why it was ranked - Recommended next step

### Verification trust language

Use "verification supported" or "requires review", not "ownership
proven". Keep AI confidence separate from a final human decision.

## 10. Responsive behaviour

### Desktop

-   Full sidebar.
-   Multi-column dashboards.
-   Tables with filters.
-   Side-by-side lost/found comparison.

### Tablet

-   Collapsible sidebar.
-   Two-column cards where space permits.
-   Tables may scroll horizontally.

### Mobile

-   Drawer or compact navigation.
-   Single-column dashboard cards.
-   Full-width forms and buttons.
-   Stacked match comparison.
-   Verification chat optimized for narrow screens.
-   Avoid tiny table text and dense multi-column layouts.

## 11. Accessibility checklist

-   Use semantic headings in correct order.
-   Every form input has a visible label.
-   All actions are keyboard accessible.
-   Focus state is clearly visible.
-   Buttons have descriptive accessible names.
-   Images have meaningful alt text when informative.
-   Status is conveyed through text, not colour alone.
-   Error messages are associated with the relevant field.
-   Modals manage focus and can be closed accessibly.
-   Respect reduced-motion preferences.

## 12. Motion and interaction

Use restrained motion only to communicate state: - Short hover
transitions. - Subtle drawer/modal transitions. - Loading indicators for
network and AI tasks. - Progress transitions for recovery timeline.

Avoid: - Constant animated backgrounds. - Large parallax effects. -
Decorative loading animations that delay access. - Motion that obscures
important status information.

## 13. Content and microcopy

Prefer clear, calm and trustworthy language.

Examples: - "Report a lost item" - "Report an item you found" - "We
found a possible match" - "Review why this item was matched" - "Answer a
few questions to support your claim" - "This claim needs a human
review" - "Recovery handover arranged" - "Item marked as recovered"

Avoid absolute promises such as: - "We found your exact item" - "100%
ownership verified" - "Guaranteed recovery"

## 14. Design implementation checklist

-   [ ] Implement shared colour and typography tokens.
-   [ ] Build reusable app shell and role-specific sidebars.
-   [ ] Build buttons, cards, inputs, badges, tables and dialogs.
-   [ ] Build public landing and authentication screens.
-   [ ] Build all User Portal screens.
-   [ ] Build all Admin Portal screens.
-   [ ] Implement loading, empty, error and success states.
-   [ ] Add responsive layouts.
-   [ ] Add keyboard and accessibility support.
-   [ ] Ensure private information is never rendered to unauthorized
    users.
-   [ ] Ensure all metrics and match explanations are backed by actual
    application data.

------------------------------------------------------------------------

**Design principle:** White is the canvas. Purple is the identity. Trust
and clarity guide every interaction.
