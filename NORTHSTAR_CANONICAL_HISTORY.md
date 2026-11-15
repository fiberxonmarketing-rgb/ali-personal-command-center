# Northstar canonical history and deprecation register

**Last checked:** 2026-11-09 UTC — updated after latest regression run  
**Repository:** `fiberxonmarketing-rgb/ali-personal-command-center`  
**Canonical integration candidate:** `integration/northstar-unified-command-center`  
**Canonical PR:** [#35 — Northstar unified integration](https://github.com/fiberxonmarketing-rgb/ali-personal-command-center/pull/35)  
**Canonical app entry:** `next-gen-command-center/index.html`

## Source-of-truth decision

- PR #35 is the single integration candidate for the unified Northstar control panel. It targets `main`, remains DRAFT / OPEN / UNMERGED, and must not be described as production.
- `main` remains the current production code line until an explicitly approved release.
- The latest tested source must always be identified by full commit SHA, not by a mutable branch name or by a Vercel URL alone.
- The live ALI app at `https://ali-personal-command-center-seven.vercel.app/` is a separate project and is not the Northstar canonical app.
- The existing Northstar production alias remains separate from PR #35 previews.

## Integrated feature PRs — superseded as standalone candidates

The following standalone PRs have been closed as superseded by PR #35 after source-history and integration checks. Their branches and commits are retained as historical evidence; do not delete them.

| PR | Feature area | Status in canonical candidate |
|---|---|---|
| [#31](https://github.com/fiberxonmarketing-rgb/ali-personal-command-center/pull/31) | Redesign, accessibility, audit and regression workflow | CLOSED / UNMERGED; source ancestry retained in PR #35 |
| [#32](https://github.com/fiberxonmarketing-rgb/ali-personal-command-center/pull/32) | Learning & Courses 2.0 | CLOSED / UNMERGED; source ancestry retained in PR #35 |
| [#33](https://github.com/fiberxonmarketing-rgb/ali-personal-command-center/pull/33) | Projects & Assets 2.0 | CLOSED / UNMERGED; feature code and relevant tests represented in PR #35; original branch retained |
| [#34](https://github.com/fiberxonmarketing-rgb/ali-personal-command-center/pull/34) | Money Control 2.0, PF and investments | CLOSED / UNMERGED; source ancestry retained in PR #35 |

These PRs are not separate release candidates. Their closure did not merge or delete code; historical branches and deployment records remain available. PR #33 had four branch-unique commits; source review confirmed the project workspace, notes, linked tasks, assets and contact-filter features are represented in the integration candidate. No historical branch was deleted.

## Independent open work — retain, do not fold blindly

| PR | Area | Disposition |
|---|---|---|
| [#21](https://github.com/fiberxonmarketing-rgb/ali-personal-command-center/pull/21) | Optional auth and cloud sync | Separate release gate; hosted email and exact-deployment verification were previously unresolved |
| [#30](https://github.com/fiberxonmarketing-rgb/ali-personal-command-center/pull/30) | Tracker API server-side authorization | Independent security work; preserve fail-closed behavior |
| [#23](https://github.com/fiberxonmarketing-rgb/ali-personal-command-center/pull/23) | AI API runtime tests | Retain pending comparison |
| [#24](https://github.com/fiberxonmarketing-rgb/ali-personal-command-center/pull/24) | Disabled legacy OAuth endpoint tests | Retain pending comparison |
| [#25](https://github.com/fiberxonmarketing-rgb/ali-personal-command-center/pull/25) | ClickUp API error safety | Retain; ClickUp integration must not be broken |
| [#26](https://github.com/fiberxonmarketing-rgb/ali-personal-command-center/pull/26) | Gemini API error safety | Retain pending comparison |
| [#27](https://github.com/fiberxonmarketing-rgb/ali-personal-command-center/pull/27) | Operator API error safety | Retain pending comparison |

Closed PRs #1–20 and #29 are historical records. Merged fixes are part of the baseline; closed/unmerged work is not automatically considered integrated without a source comparison.

## Preview URL deprecation register

**Rule:** preview URLs are evidence snapshots, not canonical entry points. Do not share old preview URLs as the current app. Keep their deployment records and commits for rollback/audit evidence; no bulk deployment deletion is authorized.

| Preview / deployment | Commit or feature | Disposition |
|---|---|---|
| `https://northstar-personal-command-center-f6g0ksj1d.vercel.app/` | `673d00920c2991d7921834c1dbf09df9695b5f0c`, modal motion | Historical preview; preserve compositor-friendly transition pattern if still applicable |
| `https://northstar-personal-command-center-1rivgtu33.vercel.app/` | Learning & Courses 2.0 | Feature preview; superseded by PR #35 integration |
| `https://northstar-personal-command-center-2l789me4n.vercel.app/` | Projects & Assets 2.0 | Feature preview; superseded by PR #35 integration |
| `https://northstar-personal-command-center-lj8ir1gkf.vercel.app/` | Money Control 2.0 | Feature preview; superseded by PR #35 integration |
| `https://northstar-personal-command-center-m7aufqo8a.vercel.app/` | PDF/XLSX E2E fixtures | Historical test preview |
| `https://northstar-personal-command-center-6b7i6aau9.vercel.app/` | Commit `3671ca03...` | Previous preview; mobile overflow test failed at 390px; superseded by compact-header fix |
| `https://northstar-personal-command-center-j90jnsrui.vercel.app/` | Commit `91c40042...` | Previous exact-SHA preview; superseded by latest regression-tested build |

**Current PR #35 preview:** `https://northstar-personal-command-center-pq25tllud.vercel.app/` — Vercel READY, exact Git SHA `a678d85532f877078506b3efb1ee122237d1c754`. This is a preview, not production.

## Verified current code changes on PR #35

- Added Admin / Supervisor dashboard with live local-workspace counts.
- Added deterministic, explainable task priority scoring and user manual override.
- Added optional task-to-course and task-to-project relationships plus due date.
- Applied Pearl Ivory (#F9F6EE), black and muted champagne-gold (#C8A96A) palette tokens.
- Added navigation regression coverage for the Admin / Supervisor page.
- Added optional Personal Discipline check-ins (0–100 self-rating, date, metric and note) with optional task/course/project references; records support create, edit and delete.
- Added a capped 500-event local System Log for task, transaction, job, scholarship, course, project, course-resource and discipline changes; task completion/reopening is logged.
- Added reverse indicators so linked discipline check-ins and activity counts appear on task, course and project views. These references are local IDs, not cross-device sync.
- Added Course Resource Hub CRUD for course-linked direct URLs, Markdown notes, attached files (including PDF/syllabus), and resource edit/delete; attached files are also recorded in the shared Document Library and complete backup path.
- Mobile header compact-control fix passed the 390px no-horizontal-overflow Playwright assertion.
- Admin navigation, task/course linkage, persisted manual priority override, modal initial focus, Shift+Tab/Tab wrapping, Escape dismissal and trigger focus restoration passed the latest Playwright run.
- Last verified passing smoke/regression workflow on the prior application commit `35f5060d16f496de90959ba2cdea352e0b2102cc`: smoke `42700640890`, regression `42700641146`.
- New discipline/system-log browser tests were added on commit `a678d85532f877078506b3efb1ee122237d1c754`; no Actions run has been returned for that head yet. Do not claim the new tests passed until a run is recorded.
- Latest app preview for `a678d855...`: Vercel READY at `https://northstar-personal-command-center-pq25tllud.vercel.app/`.

## Explicitly incomplete acceptance criteria

- Full two-way synchronization among tasks, courses, projects, discipline metrics and system logs remains incomplete; current links are optional local references with reverse counts.
- Advanced course video embedding inside the resource hub and a syllabus-specific module checklist still need verification; the current course YouTube player and lesson-count progress remain available.
- Project-type-specific tender, bidding and agency command views.
- Full WAI-ARIA modal conformance across every modal, including focus trap, initial focus, Escape and focus restoration.
- System log is now centralized within the browser workspace, but it is not cloud-durable, does not yet capture every possible module action, and manual priority override changes are not yet separately audited.
- Cloud database synchronization and ClickUp task reconciliation; localStorage/IndexedDB is not cloud sync.
- Layout execution <=13ms and zero layout thrashing measurement; repository search found no recorded benchmark or test proving this threshold. Preserve the compositor-only opacity/transform modal transitions introduced by commit `673d00920c2991d7921834c1dbf09df9695b5f0c` until a measured replacement is validated.
- Full CRUD and persistence regression across all modules and data restore paths.

## Cleanup safety rules

1. Do not delete historical branches, commits, Vercel deployments, aliases, or audit documents.
2. Deprecate by removing old URLs from user-facing "current links", documenting status, and closing superseded PRs only after verification.
3. Never modify production data, Supabase schema/data, production aliases, environment variables, or trackers during this cleanup.
4. Keep user data and browser-origin-specific storage intact. A preview hostname has separate localStorage/IndexedDB; do not imply data moves between hosts.
5. Keep all release work on the canonical integration branch until explicitly approved.
