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


## Supabase authentication and cloud sync (opt-in)

The browser client uses the Northstar project's **publishable** API key only. Publishable keys are public identifiers, not secrets; row-level security is the authorization boundary. Never place a Supabase secret/service-role key or database password in HTML, JavaScript, GitHub, Vercel public variables, logs, or screenshots. The paused `Fiberxon Project` is not used by this feature.

- Project URL: `https://vzjwhjdjglbariymurjp.supabase.co`
- Client configuration: `NORTHSTAR_SUPABASE_URL` and `NORTHSTAR_SUPABASE_PUBLISHABLE_KEY` constants in `next-gen-command-center/index.html` (the latter is public by design).
- No server-side Supabase secret is required for this static client flow.
- Existing server-side environment variable names remain separate and unchanged: `GEMINI_API_KEY` (AI endpoint, server-side only), and `COMMAND_CENTER_ACCESS_KEY` / `CLICKUP_API_TOKEN` for the existing operator endpoints. Do not change ClickUp configuration as part of cloud sync.

### Auth and first-sync setup

1. In the Northstar Supabase dashboard, confirm Auth email/password sign-in is enabled and set the Site URL plus allowed redirect URLs to the deployed Northstar origin (and any local test origin). Email confirmation may be required for new accounts; create/sign in using an account you control.
2. Deploy the branch only through the normal reviewed PR workflow. Do not add privileged credentials to Vercel client variables.
3. In Northstar, create/sign in to your account. Sync remains off until you click **Enable cloud sync**.
4. Open Import / Export and download **COMPLETE backup (.zip)**. Verify the ZIP opens and includes each expected document binary. JSON export alone is not complete.
5. Tick the backup confirmation and explicitly choose **Upload browser workspace** or **Use cloud workspace**. If both copies contain data, the app shows a conflict and performs no initial write until you choose. Never choose blindly.
6. After that first choice, browser saves use a version-checked cloud write. If another session changes the cloud row, writes pause and the app reports a conflict. Click **Check again** and choose a copy deliberately.
7. Cloud document binaries use the private `northstar-documents` bucket and user-prefixed object paths. A missing local binary blocks upload. A missing/unreadable cloud binary blocks workspace replacement.

### Migration history and schema

- Remote migration history was inspected before adding files. The remote versions are `20261017142918_northstar_workspaces_baseline_20261017`, `20261017143005_northstar_workspace_cloud_sync`, and `20261017144124_northstar_deduplicate_workspace_updated_at_trigger`.
- Corresponding files live in `supabase/migrations/`. The baseline is retained as a historical, non-destructive `CREATE TABLE IF NOT EXISTS` migration. The cloud-sync migration is idempotent, reconciles policies/grants, adds the `updated_at` trigger and private Storage bucket/policies, and never drops/recreates the workspace table. A follow-up migration removes a duplicate timestamp trigger while preserving the original canonical trigger.
- Use a disposable local Supabase stack to validate future DDL where possible. Do not run `supabase db reset`, destructive schema resets, or ad-hoc table recreation against the live project.
- For a fresh local environment: install the Supabase CLI, start the local stack, and apply the checked-in migrations in timestamp order. For the existing remote project, first inspect `supabase migration list`; never blindly push if remote/local versions differ. The live versions were already applied through the Supabase migration tool during this implementation.
- Verify after DDL with `supabase migration list`, `supabase db diff`, table/policy queries, and Supabase security/performance advisors. Current RLS policies use `auth.uid() = user_id` for SELECT/INSERT/UPDATE/DELETE; UPDATE has both `USING` and `WITH CHECK`. Authenticated table grants are CRUD-only; anonymous grants are revoked.

### Recovery and rollback

1. Before any first sync or cloud replacement, download and verify a complete ZIP backup outside the browser.
2. If a cloud write fails or concurrency check fails, do not repeatedly retry blindly. Keep the browser copy, export another ZIP, inspect the cloud row, and make an explicit choice.
3. To disable sync, sign out and leave cloud sync unused; local storage continues to work. This does not delete cloud data. Cloud records and Storage objects are intentionally not auto-deleted on sign-out.
4. If a release causes problems, revert the application code through a reviewed Git revert or promote a known-good Vercel deployment after verifying the target. Do not roll back by dropping tables or deleting storage objects.
5. A schema rollback must be a new forward migration that preserves existing rows and private document objects. Never use destructive reset commands against the live Northstar project.

### Automated coverage and known limits

Run:
```sh
node next-gen-command-center/scripts/smoke-test.mjs
node next-gen-command-center/scripts/cloud-sync-test.mjs
```

The cloud-sync test validates source/security invariants, optimistic concurrency guards, opt-in/conflict handling, migration policies, and private Storage policy definitions. It is **not** a substitute for browser-driven tests using two real test accounts. Before enabling real personal data sync, manually verify sign-in/confirmation, two-account RLS isolation, offline failure, conflicting sessions, first upload/download, ZIP recovery, and document upload/download/delete. No real user workspace is migrated automatically by this code.
