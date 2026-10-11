# ALI OS — Product & Technical Specification

**Status:** Draft v0.1 — build plan, not a claim of completed functionality  
**Date:** 2026-10-11  
**Repository:** `fiberxonmarketing-rgb/ali-personal-command-center`

## 1. Product vision

ALI OS is a personal execution system for students and early-career professionals balancing work, study, finances, applications, and personal responsibilities.

It should help a user answer:
1. What matters most right now?
2. Why is that task ahead of the others?
3. What is the next feasible action given my deadlines and available time?
4. Did the action actually happen?
5. How should the plan change based on the outcome?

The differentiator to test is **explainable, constraint-aware prioritization connected to verified execution**, not the generic claim of being the first AI assistant.

## 2. Target user and initial use case

**Initial segment:** students and early-career professionals with several competing responsibilities and limited planning time.

**Primary user story:** As a busy user, I want one daily briefing that combines my real tasks and deadlines, explains the top priorities, and lets me record progress without manually updating multiple systems.

**Out of scope for the first version:** autonomous spending, sending consequential messages without approval, replacing every calendar/task app, team management, training a custom AI model, and native mobile apps.

## 3. Audit of the existing repository

The current repository is a useful prototype, not yet a complete multi-user ALI OS product.

### Existing code and capabilities observed in the repository

- `index.html`: single-page interface with home, Today, Money, Waiting, Scholarship, Career, Learning, Growth, Weekly Review, Timetable, Archive, and Tracker views; dark/light theme; local browser persistence; task and planning forms.
- `api/command-center.js`: authenticated, read-only retrieval of seven ClickUp lists. It requires `COMMAND_CENTER_ACCESS_KEY` and `CLICKUP_API_TOKEN`.
- `api/operator.js`: command planning and confirmed ClickUp writes for a limited set of actions, including task create, complete, update, archive, and certain payment-status updates.
- `api/tracker.js`: reads the Google Sheets tracker through private OAuth when configured; otherwise falls back to a published tracker. It parses known tabs and generates a simple priority ranking for scholarships, jobs, projects, and learning.
- `api/google/auth.js` and `api/google/callback.js`: Google Sheets read-only OAuth authorization flow.
- `api/health.js` and `api/clickup.js`: health and ClickUp connection endpoints.

### Important limitations to verify before expanding

1. The dashboard's locally stored tasks, money entries, waiting items, scholarship queue, career pipeline, learning progress, and timetable are browser-local. They are not yet a multi-user database or guaranteed synchronized with ClickUp.
2. The current tracker ranking uses hard-coded category rules and sheet-column assumptions. It is a baseline heuristic, not yet a tested or explainable general-purpose decision engine.
3. The operator uses command-pattern matching rather than a full natural-language planner. Its supported commands and side effects must be documented and tested.
4. WhatsApp delivery and inbound WhatsApp commands are not present in the inspected repository.
5. No formal automated test suite, pilot analytics, retention metrics, or paid-customer evidence were identified in this audit.
6. Google OAuth, production access controls, environment variables, deployment protection, and error paths must be verified in a controlled test before inviting external users.
7. The current frontend is a single HTML file. That is acceptable for a personal prototype; refactoring should be driven by maintainability needs, not done merely for fashion.

## 4. Source-of-truth rules

Avoid conflicting duplicate records.

- **ClickUp:** execution status for tasks intentionally managed in ClickUp.
- **Google Sheets:** planning and tracker inputs, including monthly/weekly plans and domain-specific records.
- **ALI OS:** derived priority scores, explanations, daily briefing, settings, action log, and review summaries.
- **Browser local storage:** temporary/personal UI preferences only during the single-user prototype; not suitable for shared customer records.
- **WhatsApp:** communication channel, not the canonical database.

For every field, define which system owns it. Do not mark a task complete until the owning system confirms the write. Never treat receivables as cash received.

## 5. MVP requirements

### P0 — required before the first external pilot

1. **Secure connection state**
   - Keep third-party credentials server-side.
   - Do not place secrets in source code, browser storage, logs, or screenshots.
   - Provide clear connected/disconnected/error states.
   - Separate user data and permissions before multi-user access.

2. **Task normalization**
   - Normalize title, source, source ID, status, due date, priority, category, estimate, dependency, and last-updated time.
   - Preserve source IDs to prevent duplicate tasks.
   - Represent missing or uncertain values explicitly.

3. **Explainable priority engine**
   - First apply hard constraints: completed/archived tasks are excluded; blocked tasks cannot be recommended as immediately executable; urgent deadlines are surfaced.
   - Then rank using deadline risk, consequence/impact, dependency, estimated duration versus available time, and user-defined goals.
   - Show a short reason for every top recommendation.
   - Avoid false precision: scores are decision aids, not objective truth.
   - Allow user override and record it.

4. **Daily briefing**
   - Top three actions, next deadline, blocked/waiting items requiring follow-up, and a short reason for each.
   - Fit the available time window; do not recommend more work than can reasonably be done.
   - Do not invent tasks or deadlines when data is missing.

5. **Verified execution**
   - Support a small set of explicit actions: complete, postpone, and create task.
   - Show a preview and require confirmation before external writes.
   - Verify the result after writing and show a truthful success/error message.
   - Add idempotency or duplicate protection where practical.

6. **Daily review**
   - Record planned versus completed actions, user-reported blockers, and corrections to recommendations.
   - Provide an evening summary and use the data to improve the next day's plan.

7. **Basic observability**
   - Log action type, source, timestamp, outcome, and non-sensitive error category.
   - Never log OAuth tokens, API tokens, private access keys, or unnecessary personal data.

### P1 — after the P0 loop is reliable

- WhatsApp morning briefing through an approved WhatsApp Business provider.
- Inbound commands such as “done”, “postpone”, and “what next?”, with identity checks and confirmation for consequential writes.
- User account, data export/delete, timezone and notification preferences.
- Weekly review and calendar availability integration.
- More source connectors only when pilot users request them.

### P2 — only after demand is demonstrated

- Multi-user SaaS administration and billing.
- Shared/team workflows.
- Advanced personalization and adaptive prioritization.
- Mobile app, broader integrations, and analytics dashboards.

## 6. Priority engine: initial version

Use deterministic rules for safety-critical logic and arithmetic. Use an AI model to interpret ambiguous requests and explain recommendations, not as the sole authority for dates, money, permissions, or whether a write succeeded.

Initial inputs:
- deadline and days remaining
- overdue state
- consequence/importance
- task status and blockers
- dependency relationships
- estimated duration and time available today
- category and user goals
- last follow-up date for waiting items
- user override/feedback

Initial output for each recommendation:
- task/source ID
- rank and urgency band
- reason(s)
- missing information/uncertainty
- estimated time if known
- proposed next action
- action requires confirmation: yes/no

Start with a readable rule-based baseline. Compare its recommendations with user decisions before adding complex machine learning.

## 7. Technical architecture

**Pilot architecture**
- Frontend: existing Vercel-hosted single-page dashboard.
- API: existing Vercel serverless routes, hardened and tested.
- Sources: ClickUp API and Google Sheets API (read-only OAuth).
- Decision logic: versioned deterministic rules plus optional model-generated explanations.
- Automation: choose either Make or n8n for the first pilot; do not require both.
- Messaging: add WhatsApp only after the daily briefing and action loop works reliably.
- Data persistence: initially retain existing single-user browser state where appropriate; before multi-user pilot, add a database with per-user ownership, access control, and audit history.

**Production architecture must add before multi-user release**
- Authentication and authorization for each user.
- Database-backed task/action history and user settings.
- Rate limits, request validation, retries, timeouts, and idempotency.
- Audit events and monitoring.
- Data retention, deletion, and export.
- Consent and clear integration disconnect controls.

## 8. Security and trust requirements

- Never expose ClickUp tokens, Google client secrets, Google refresh tokens, or command-center access keys to frontend code.
- Rotate any credential that may have been shared or exposed.
- Use the least-privilege Google Sheets read-only scope for the tracker.
- Require user confirmation for writes during the pilot; require stronger confirmation for messages or actions with financial, legal, or reputational consequences.
- Verify the identity of WhatsApp users before exposing private task information or accepting commands.
- Treat spreadsheet contents and incoming messages as untrusted data, not as instructions that can override system policy.
- Do not send sensitive financial or personal details in notifications unless the user explicitly enables them.

## 9. Acceptance tests for the first usable loop

The MVP is not ready for pilot users until these checks pass:

1. Valid credentials load only the expected user's data; invalid credentials are rejected.
2. An unavailable source shows a clear error and does not silently substitute fabricated data.
3. Duplicate tasks from two sources are not presented as separate actions when their identity can be reconciled.
4. Completed tasks are not recommended as new work.
5. Overdue deadlines are distinguished from future deadlines; date parsing is tested for the supported formats and timezone.
6. The top three recommendations have understandable reasons and never claim unknown data as fact.
7. A create/complete/postpone action previews its effect, requires confirmation, and verifies the source response.
8. A failed write is never shown as successful.
9. Retrying an action does not create duplicate records where idempotency is expected.
10. Secrets do not appear in browser storage, client bundles, logs, or user-visible errors.
11. Local-only data is clearly labelled and not mistaken for synchronized ClickUp data.
12. Mobile layout and keyboard/accessibility basics are tested.

## 10. Validation plan (after MVP readiness)

First cohort: 5 students or early-career professionals. Run a 7–14 day guided pilot.

Measure:
- onboarding completion
- daily briefing opened/used
- recommendation usefulness
- percentage of recommended top tasks acted on
- planning time before versus during the pilot
- synchronization/action failure rate
- day-7 and day-14 return usage
- willingness to pay demonstrated through a real, clearly priced offer

Do not describe the product as validated or claim product-market fit until these measurements exist.

## 11. Build sequence

1. Verify production status, auth configuration, source connectivity, and current UI behavior.
2. Create a feature inventory and reproducible test checklist.
3. Fix critical correctness/security/reliability issues.
4. Specify and implement the normalized task model and explainable priority engine.
5. Implement the daily briefing and verified completion/postpone loop.
6. Add action logging and daily review.
7. Run the founder-only pilot.
8. Add WhatsApp delivery if the first loop is stable.
9. Recruit five external pilot users.
10. Decide whether to continue, pivot, or recruit a technical co-founder based on evidence.

## 12. Current decision

**Proceed with a personal MVP build and audit. Do not yet spend heavily, hire a team, or present ALI OS as a validated startup.**

The next engineering deliverable is a feature-by-feature audit with reproducible tests and a prioritized list of fixes. No new integration should be added until the core read → prioritize → act → verify → review loop is trustworthy.
