# Northstar Supabase Bootstrap and AI Handoff

**Status date:** 2026-10-17  
**Repository:** `fiberxonmarketing-rgb/ali-personal-command-center`

## Confirmed infrastructure

A separate Supabase project was created for Northstar. The existing paused `Fiberxon Project` was not resumed, modified, or reused.

- Project name: `northstar-personal-command-center`
- Project ref: `vzjwhjdjglbariymurjp`
- Region: `ap-south-1` (Mumbai)
- Reported status: `ACTIVE_HEALTHY`
- PostgreSQL: 17.11
- Project creation quote: $0/month; this is not a guarantee that all future usage is free.
- Project API URL: `https://vzjwhjdjglbariymurjp.supabase.co`

## Existing Northstar storage model

The current frontend is a single-page app at `next-gen-command-center/index.html`. Its `KEY` is `northstar-command-center-v1`; it currently stores a JSON workspace in browser `localStorage` and document binary files in IndexedDB.

Top-level workspace keys currently include:
- `profile`
- `tasks`
- `transactions`
- `jobs`
- `scholarships`
- `courses`
- `projects`
- `documents`
- `reviews`

The current app has no Supabase authentication or cloud sync. Do not remove, overwrite, or silently migrate local browser data. A complete ZIP backup is needed to preserve document binaries.

## Initial database table created and verified

The new project contains `public.northstar_workspaces`:

| Column | Type | Purpose |
|---|---|---|
| `user_id` | UUID, primary key, FK to `auth.users(id)` with cascade delete | One workspace per authenticated user |
| `workspace` | JSONB, non-null, default `{}` | Preserve current app workspace shape while cloud sync is introduced |
| `schema_version` | Integer, non-null, default 1, check >= 1 | Payload evolution |
| `created_at` | timestamptz, non-null | Creation time |
| `updated_at` | timestamptz, non-null | Intended update timestamp; add/verify trigger or set it explicitly in the app |

A database check requires `workspace` to be a JSON object. RLS is enabled with separate SELECT, INSERT, UPDATE, and DELETE policies restricted to `auth.uid() = user_id`. The UPDATE policy has both `USING` and `WITH CHECK`. Table privileges are granted to `authenticated`; all table privileges are revoked from `anon`.

Verification performed:
- Table metadata confirmed the expected columns, primary key, foreign key, and RLS enabled.
- Exactly four policies were reported for the table.
- SQL privilege check reported `anon_can_select = false` and `authenticated_can_select = true`.
- The baseline migration version is `20261017142918`.
- A second live migration named `northstar_workspace_cloud_sync` is recorded as version `20261017143005`; it created a private `northstar-documents` Storage bucket (25 MiB limit) and four authenticated-user path ownership policies.
- Security and performance advisors returned no lints after these changes.
- The workspace table still has zero rows; no workspace data was inserted.
- **Drift to reconcile before any CLI push:** the second migration's source file is currently on the in-progress `feat/northstar-auth-cloud-sync` branch with filename `20261017130000_northstar_workspace_cloud_sync.sql`, which does not match the live recorded version `20261017143005` and is not yet present on `main`.
- **Duplicate trigger to clean up:** the live table currently has two BEFORE UPDATE triggers (`northstar_workspaces_set_updated_at` and `set_northstar_workspace_updated_at`) calling the same function. They are redundant. Keep one trigger and align the tracked migration with the live schema before considering the database baseline fully reconciled.

**Migration bookkeeping:** The baseline migration is recorded in the live project's migration history as version `20261017142918` and tracked in the repository as `supabase/migrations/20261017142918_northstar_workspaces_baseline.sql`. Those versions are aligned. The later cloud-sync migration has a remote/local version mismatch described above. Reconcile that file and the duplicate trigger before using Supabase CLI against production. Never run destructive resets against the live project.

## Required next implementation steps

1. Inspect the live schema and current branch before changing anything.
2. Reconcile the cloud-sync migration version mismatch and remove the redundant `updated_at` trigger through a reviewed, tracked migration. Validate the migration history against the live schema before using Supabase CLI. Do not run destructive reset commands against the live project.
3. Implement authentication before sync. Never put a service-role/secret key in browser code or any `NEXT_PUBLIC_*` variable. A publishable/anon key may be used in the browser only with correct RLS.
4. Add explicit sign-in/sign-out and truthful states: signed out, loading, synced, offline/local-only, and error.
5. Implement an opt-in initial sync. First require the user to download and verify a complete ZIP backup. Do not automatically overwrite cloud or local state if both contain data.
6. Define conflict handling and last-write behavior. A single JSONB row is a practical compatibility bridge, not a final relational analytics schema. Use versioning and prevent silent last-write-wins loss.
7. Handle IndexedDB document binaries separately. Do not assume JSONB or a JSON-only export preserves files. If Supabase Storage is introduced, define private bucket policies tied to authenticated ownership and test upload/download/delete.
8. Add tests for RLS ownership, cross-user denial, first sync, empty cloud vs non-empty local, empty local vs non-empty cloud, conflict, network failure, storage quota, and document restore.
9. Never claim cloud sync is enabled until auth, persistence, error recovery, and tests pass.

## Boundaries

- Do not resume or change `Fiberxon Project` (`buvforjlrwtmxqzmmxmu`).
- Do not touch ClickUp integration in this task.
- Do not delete or overwrite existing local data.
- Do not expose credentials in code, logs, prompts, screenshots, or commits.
- Keep changes focused; do not refactor the single-file frontend merely for style.
