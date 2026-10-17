import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const migrations = [
  readFileSync(new URL("../../supabase/migrations/20261017142918_northstar_workspaces_baseline_20261017.sql", import.meta.url), "utf8"),
  readFileSync(new URL("../../supabase/migrations/20261017143005_northstar_workspace_cloud_sync.sql", import.meta.url), "utf8"),
  readFileSync(new URL("../../supabase/migrations/20261017144124_northstar_deduplicate_workspace_updated_at_trigger.sql", import.meta.url), "utf8"),
].join("\n");
const scriptStart = html.lastIndexOf("<script>");
const scriptEnd = html.lastIndexOf("</script>");
assert.ok(scriptStart >= 0 && scriptEnd > scriptStart, "main inline script exists");
const clientScript = html.slice(scriptStart + "<script>".length, scriptEnd);
new Function(clientScript);

const defaultsMatch = html.match(/const defaults=(\{[\s\S]*?\});\nlet storageLoadError/);
assert.ok(defaultsMatch, "workspace defaults can be isolated for regression tests");
const workspaceDefaults = new Function("return (" + defaultsMatch[1] + ")")();
const hasDataMatch = clientScript.match(/function workspaceHasData\(w\)\{([\s\S]*?)\}\nfunction localWorkspaceHasData/);
assert.ok(hasDataMatch, "workspaceHasData function exists");
const workspaceHasData = new Function("defaults", "return function workspaceHasData(w){" + hasDataMatch[1] + "}") (workspaceDefaults);
const emptyCollections = { tasks: [], transactions: [], jobs: [], scholarships: [], courses: [], projects: [], documents: [], reviews: {} };
const localProfileOnly = { ...structuredClone(workspaceDefaults), ...emptyCollections, profile: { ...workspaceDefaults.profile, location: "Test-only changed local profile" } };
const cloudWorkspaceWithTask = { ...structuredClone(workspaceDefaults), tasks: [{ id: "cloud-task", title: "Cloud-only test task" }] };
const cloudProfileOnly = { ...structuredClone(workspaceDefaults), ...emptyCollections, profile: { ...workspaceDefaults.profile, skills: "Test-only changed cloud profile" } };
const localWorkspaceWithTask = { ...structuredClone(workspaceDefaults), tasks: [{ id: "local-task", title: "Local-only test task" }] };
assert.equal(workspaceHasData(localProfileOnly), true, "local profile-only changes count as workspace data");
assert.equal(workspaceHasData(cloudWorkspaceWithTask), true, "cloud task data counts as workspace data");
assert.equal(workspaceHasData(cloudProfileOnly), true, "cloud profile-only changes count as workspace data");
assert.equal(workspaceHasData(localWorkspaceWithTask), true, "local task data counts as workspace data");
assert.equal(workspaceHasData({ ...structuredClone(workspaceDefaults), ...emptyCollections }), false, "default profile plus empty collections is not mistaken for user data");
console.log("PASS local profile-only vs cloud data is detected as a conflict");
console.log("PASS cloud profile-only vs local data is detected as a conflict");
console.log("PASS unchanged default profile with empty collections is not treated as data");

const checks = [
  ["uses the dedicated Northstar Supabase project", html.includes("https://vzjwhjdjglbariymurjp.supabase.co")],
  ["client configuration contains a publishable key, not a privileged key", /NORTHSTAR_SUPABASE_PUBLISHABLE_KEY='sb_publishable_/.test(html) && !/service_role|sb_secret_|SUPABASE_SERVICE_ROLE_KEY/i.test(html)],
  ["has explicit sign-in, account creation and sign-out", clientScript.includes("signInWithPassword") && clientScript.includes("auth.signUp") && clientScript.includes("auth.signOut")],
  ["cloud sync is opt-in and defaults off", clientScript.includes("localStorage.getItem('northstar-cloud-sync-opt-in')==='true'") && html.includes("Enable cloud sync")],
  ["initial upload and download require a confirmed complete backup", clientScript.includes("if(!document.getElementById('cloudBackupConfirmed').checked)") && html.includes("COMPLETE backup (.zip)")],
  ["simultaneous local and cloud data are surfaced as a conflict", clientScript.includes("if(local&&remote)") && clientScript.includes("Neither copy has been changed")],
  ["workspace writes use optimistic concurrency with updated_at", clientScript.includes(".eq('updated_at',cloudBaseUpdatedAt)") && clientScript.includes("Cloud workspace changed in another session")],
  ["automatic writes only run after explicit sync resolution", clientScript.includes("if(!cloudReady||!cloudSession||!cloudOptIn||storageLoadError)return")],
  ["workspace shape is validated before cloud restore", clientScript.includes("function normalizeCloudWorkspace") && clientScript.includes("Cloud workspace collection")],
  ["document binaries upload and download through private Storage", clientScript.includes(".storage.from(NORTHSTAR_DOCUMENT_BUCKET).upload") && clientScript.includes(".storage.from(NORTHSTAR_DOCUMENT_BUCKET).download")],
  ["document files are restored separately from workspace JSON", clientScript.includes("storeDocumentBlob(item.id,new File") && clientScript.includes("Document binaries will be downloaded separately")],
  ["browser-only mode remains available if Supabase fails", clientScript.includes("Browser-only mode remains available")],
  ["hidden authentication states cannot be exposed by inline display styles", html.includes("[hidden]{display:none!important}")],
  ["migration does not destructively recreate or reset the database", !/drop\s+table|truncate\s+table|drop\s+schema|delete\s+from\s+public\.northstar_workspaces/i.test(migrations)],
  ["workspace RLS restricts all four operations to auth.uid()", migrations.includes("for select to authenticated using ((select auth.uid()) = user_id)") && migrations.includes("for insert to authenticated with check ((select auth.uid()) = user_id)") && migrations.includes("for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id)") && migrations.includes("for delete to authenticated using ((select auth.uid()) = user_id)")],
  ["Storage bucket is private and all operations are owner-scoped", migrations.includes("'northstar-documents', 'northstar-documents', false") && (migrations.match(/storage\.foldername\(name\)\)\[1\] = \(select auth\.uid\(\)\)::text/g)||[]).length >= 5],
  ["anonymous table access is revoked and authenticated access is CRUD-only", migrations.includes("revoke all on table public.northstar_workspaces from anon, authenticated") && migrations.includes("grant select, insert, update, delete on table public.northstar_workspaces to authenticated")],
  ["updated_at is maintained by one canonical trigger after safe duplicate cleanup", migrations.includes("create trigger northstar_workspaces_set_updated_at") && migrations.includes("drop trigger if exists set_northstar_workspace_updated_at") && migrations.includes("new.updated_at := now()")],
  ["narrow mobile topbar has a <=420px layout rule", /@media\s*\(max-width\s*:\s*420px\)/.test(html)],
  ["narrow mobile layout preserves Quick Add while hiding topbar search and Export", /@media\s*\(max-width\s*:\s*420px\)\s*\{[^}]*\.search-wrap\s*,\s*\.top-actions\s+#exportTop\s*\{\s*display\s*:\s*none\s*;[^}]*\}\s*\.top-actions\s*\{[^}]*\}\s*\.top-actions\s+\.quick-wrap\s*\{[^}]*\}\s*\.top-actions\s+#quickAdd\s*\{[^}]*\}/.test(html)],
];
let failed = 0;
for (const [name, passed] of checks) {
  console.log(`${passed ? "PASS" : "FAIL"} ${name}`);
  if (!passed) failed++;
}
console.log(`\n${checks.length - failed}/${checks.length} cloud-sync invariants passed.`);
if (failed) process.exitCode = 1;
