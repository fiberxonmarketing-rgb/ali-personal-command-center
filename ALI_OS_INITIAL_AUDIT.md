# ALI OS — Initial Security & Readiness Findings

**Date:** 2026-10-11  
**Scope:** Static review of the current `main` branch. This is not a penetration test or a live end-to-end test.

## Priority findings

### P0 — OAuth callback displays a refresh token in the response page

The current `api/google/callback.js` renders the Google refresh token into HTML so the user can copy it into Vercel environment variables. This exposes a long-lived credential to the browser page and any screen capture, shared browser session, or accidental forwarding of that page.

**Required action before external users:** replace this flow with a safer credential provisioning approach; never include refresh tokens in rendered HTML, client logs, or analytics. If the token has already been exposed beyond the intended user, revoke it in Google Account security and re-authorize after the flow is corrected.

### P0 — Access key is stored in browser local storage

The current dashboard saves the Command Center access key in `localStorage`. This is convenient for a personal prototype, but any successful same-origin script injection can read it. Keep this single-user prototype private; before a public pilot, implement proper user authentication and server-side authorization rather than treating a shared static key as multi-user security.

### P1 — Some dashboard state is browser-local, not synchronized

The UI stores personal tasks, money entries, waiting items, scholarship queue, career pipeline, learning progress, timetable, and review logs in browser local storage. Clearing browser data or switching browsers can lose that state; it should not be described as cloud-synchronized or authoritative ClickUp data.

### P1 — Tracker fallback can be surprising

The tracker uses private Google Sheets OAuth when credentials are configured, otherwise it falls back to a published spreadsheet. The UI should make the active source unmistakable and should not silently use a public feed where the user expects private data. For sensitive data, fail closed or require explicit selection of the published fallback.

### P1 — Deployment access needs explicit verification

Vercel project metadata reports SSO protection enabled for non-custom domains. Verify that the intended production hostname and OAuth redirect are reachable in the exact way expected. Do not invite pilot users until authentication, callback reachability, and data access are tested end to end.

### P1 — No automated test suite was found in the inspected root and API files

Create repeatable tests for unauthorized access, source failures, task creation/completion, duplicate prevention, date parsing, and confirmation flows. A successful deployment state alone does not establish that these behaviors work.

## Recommended next engineering order

1. Fix the OAuth refresh-token display.
2. Confirm and document which production routes are protected and which are intentionally public.
3. Verify the Google tracker is reading the expected private spreadsheet; avoid silently falling back to published data.
4. Label browser-local information clearly and decide what must be persisted server-side.
5. Add tests around read-only access and confirmed ClickUp writes.
6. Only then add WhatsApp and external pilot users.

## Scope note

These findings come from reviewing the repository code and Vercel project metadata. The dashboard's current production behavior, environment-variable values, and live OAuth configuration were not fully tested in a browser during this review. Never include secret values in an audit report.
