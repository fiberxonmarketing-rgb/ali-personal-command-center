# Northstar Personal Command Center — Audit and Runbook

## Current architecture

- Static single-page frontend in `next-gen-command-center/index.html`.
- Gemini API handler in `next-gen-command-center/api/gemini-analyze.js`.
- User records in browser localStorage; document binary files in browser IndexedDB.
- Complete ZIP backup contains workspace JSON plus document blobs. JSON-only backup cannot preserve document binaries.
- No user authentication, shared database, or cross-device synchronization is implemented.
- The AI endpoint uses an in-memory per-instance rate limiter. It is best-effort, not a global quota system.
- Spreadsheet XLS/XLSX import depends on a public CDN library; CSV import is the fallback.

## Recent hardening

- Career Pipeline links are only rendered when they are absolute HTTP(S) URLs.
- Imported record IDs are normalized and duplicate/unsafe IDs are regenerated.
- Imported job and scholarship links are normalized to absolute HTTP(S) URLs or discarded.
- Email helper prepares separate per-job mailto drafts rather than exposing multiple employers in a BCC group draft.
- AI endpoint sets no-store and nosniff response headers, prefers the platform-provided real-IP header, and validates result shape.
- Fenced JSON response parsing uses a whitespace-aware parser.
- Scholarship records now support application/submission date, follow-up date, confirmation/application ID, a user-defined required-document checklist, attached-document matching, and filters for applied/waiting and follow-ups due.
- The legacy Google OAuth entrypoint and callback are disabled with HTTP 410 until a secure server-side token store and one-time state validation exist. The former callback rendered a refresh token into the browser; do not re-enable it as-is.
- A dependency-free Node smoke test is available at `next-gen-command-center/scripts/smoke-test.mjs`, and GitHub Actions runs it on relevant changes.

## Known limitations / follow-up

1. Browser-local data can be lost if browser site data is cleared, storage is corrupted, or the user changes browser/device. Keep a tested ZIP backup outside the browser.
2. In-memory AI rate limiting is not durable/distributed. Add persistent/platform-level rate limiting and provider spend limits before public sharing.
3. No live end-to-end browser test has been run as part of this audit. Smoke checks validate syntax and key source invariants, not every user interaction.
4. The legacy Google OAuth routes are currently disabled. Do not re-enable them until OAuth state is one-time validated and tokens are stored server-side without displaying them to the browser.
5. The email assistant cannot detect sent messages. It must never imply that a draft was sent or automatically delete records without explicit confirmation.
6. AI job-search results may be stale or inaccurate. Verify every listing, eligibility condition, contact and deadline at the original source.
7. No authentication or per-user authorization exists. Do not treat the current app as a shared multi-user workspace or store sensitive identity documents without a secure access model.
8. Monitor provider quota and error rates. Runtime log retention varies by Vercel plan; absence of aggregated errors is not proof that every endpoint is healthy.

## Release checklist

1. Run `node next-gen-command-center/scripts/smoke-test.mjs`.
2. Confirm the Vercel build finishes successfully and the production alias points to the intended commit.
3. Open the production app in a browser and check: task add/edit/complete/delete; money totals; job link rendering; AI pasted-ad analysis; online job search; document upload/download; complete ZIP backup; and spreadsheet preview/import.
4. Test restore only in a separate browser profile or after exporting a current backup. Confirm document binaries and scholarship-document links survive restore.
5. Test malformed JSON, invalid ZIP, unsafe URLs, duplicate IDs and storage failures using disposable test data.
6. Confirm the API secret is configured in Vercel server-side only. Never place it in HTML, client JavaScript, Git commits, screenshots or support messages.
7. If a release breaks production, promote/restore a known-good deployment after checking the exact deployment and target.

## Manual backup procedure

1. Open Import / Export.
2. Download **COMPLETE backup (.zip)**.
3. Save one copy outside the browser and another in a separate safe location.
4. Periodically test restoration using a disposable browser profile.
5. Do not clear browser site data until a complete ZIP has been created and checked.
