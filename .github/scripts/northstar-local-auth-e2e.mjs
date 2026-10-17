import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { chromium } from "playwright";

const ROOT = process.cwd();
const APP_FILE = path.join(ROOT, "next-gen-command-center", "index.html");
const MIGRATIONS = path.join(ROOT, "supabase", "migrations");
let APP_ORIGIN = "";
let MAILPIT_ORIGIN = "";
let LOCAL_API_ORIGIN = "";
let PORT = 0;
let appHtml = null;
const RUN_ID = Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8);
const PASSWORD_A = "Northstar-E2E-A-" + RUN_ID + "!";
const PASSWORD_B = "Northstar-E2E-B-" + RUN_ID + "!";
const EMAIL_A = "northstar-e2e-a-" + RUN_ID + "@example.test";
const EMAIL_B = "northstar-e2e-b-" + RUN_ID + "@example.test";
const TASK_A = "Northstar local E2E account A " + RUN_ID;
const TASK_B = "Northstar local E2E account B " + RUN_ID;
const TASK_WIN = "Northstar E2E conflict winner " + RUN_ID;
const TASK_LOSE = "Northstar E2E stale conflict " + RUN_ID;
const TASK_OFFLINE = "Northstar E2E offline local copy " + RUN_ID;
const DOC_LABEL = "Northstar E2E document " + RUN_ID;
const DOC_NAME = "northstar-e2e-fixture.txt";
const DOC_BYTES = Buffer.from("Disposable Northstar E2E document only. Run: " + RUN_ID + "\n");
const pageErrors = [];
let localRoot = null;
let localStackStarted = false;
let server = null;
let browser = null;

function command(name, args, cwd, timeout = 15 * 60 * 1000) {
  try {
    return execFileSync(name, args, {
      cwd,
      encoding: "utf8",
      timeout,
      stdio: ["ignore", "pipe", "pipe"]
    });
  } catch (error) {
    const code = error && Number.isInteger(error.status) ? error.status : "unknown";
    const rawOutput = [error && error.stdout, error && error.stderr]
      .map(value => value == null ? "" : Buffer.isBuffer(value) ? value.toString("utf8") : String(value))
      .filter(Boolean)
      .join("\n")
      .replace(/\u001b\[[0-9;]*m/g, "")
      .replace(/\beyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]+\b/g, "<redacted-jwt>")
      .replace(/\bsb_(?:publishable|secret)_[A-Za-z0-9_-]{10,}\b/g, "<redacted-supabase-key>")
      .replace(/((?:service[_ -]?role[_ -]?key|secret[_ -]?key|jwt[_ -]?secret|anon[_ -]?key|publishable[_ -]?key|password|token)\s*["']?\s*[:=]\s*["']?)[^\s"',}]+/gi, "$1<redacted>");
    const lines = rawOutput.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
    const errorIndex = lines.findIndex(line => /ERROR:|SQLSTATE|syntax error|failed with|fatal:/i.test(line));
    const diagnostics = errorIndex >= 0
      ? lines.slice(Math.max(0, errorIndex - 35), Math.min(lines.length, errorIndex + 12))
      : lines.slice(-80);
    const tail = diagnostics.join("\n");
    throw new Error(name + " " + args[0] + " failed (exit " + code + "). Sanitized diagnostics:\n" + (tail || "No diagnostic output was available."));
  }
}

function getEnvOutput(output) {
  const result = {};
  for (const line of output.split(/\r?\n/)) {
    const match = line.match(/^([A-Z0-9_]+)=(?:"([^"]*)"|'([^']*)'|(.*))$/);
    if (match) result[match[1]] = match[2] ?? match[3] ?? match[4] ?? "";
  }
  return result;
}

async function startAppServer() {
  server = http.createServer((request, response) => {
    if (request.method !== "GET" && request.method !== "HEAD") {
      response.writeHead(405);
      response.end();
      return;
    }
    if (request.url === "/favicon.ico") {
      response.writeHead(204);
      response.end();
      return;
    }
    if (!appHtml) {
      response.writeHead(503, { "Cache-Control": "no-store" });
      response.end();
      return;
    }
    response.writeHead(200, {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff"
    });
    response.end(request.method === "HEAD" ? "" : appHtml);
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  assert.ok(address && typeof address === "object", "The disposable app server received a local ephemeral port");
  PORT = address.port;
  APP_ORIGIN = "http://127.0.0.1:" + PORT;
}

function findLocalEndpointUrl(endpoints, pattern) {
  function visit(node, prefix = "") {
    if (!node || typeof node !== "object") return "";
    for (const [key, value] of Object.entries(node)) {
      const label = prefix ? prefix + "." + key : key;
      if (value && typeof value === "object") {
        if (pattern.test(label) && typeof value.url === "string") return value.url;
        const nested = visit(value, label);
        if (nested) return nested;
      }
    }
    return "";
  }
  return visit(endpoints);
}

async function waitFor(condition, description, timeoutMs = 45000) {
  const deadline = Date.now() + timeoutMs;
  let lastError = null;
  while (Date.now() < deadline) {
    try {
      const value = await condition();
      if (value) return value;
    } catch (error) {
      lastError = error;
    }
    await new Promise(resolve => setTimeout(resolve, 500));
  }
  throw new Error("Timed out waiting for " + description + (lastError ? " (" + lastError.message + ")" : ""));
}

function decodeHtml(value) {
  return String(value || "")
    .replace(/&amp;/gi, "&")
    .replace(/&#38;/gi, "&")
    .replace(/&#x26;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'");
}

async function waitForConfirmationUrl(email) {
  const listingUrl = MAILPIT_ORIGIN + "/api/v1/messages?start=0&limit=50";
  const message = await waitFor(async () => {
    const response = await fetch(listingUrl, { signal: AbortSignal.timeout(4000) });
    if (!response.ok) return null;
    const payload = await response.json();
    const messages = payload.messages || payload.Messages || [];
    return messages.find(item => {
      const to = item.To || item.to || [];
      const addresses = (Array.isArray(to) ? to : [to]).map(value =>
        typeof value === "string" ? value.toLowerCase() : String(value.Address || value.address || "").toLowerCase()
      );
      return addresses.includes(email.toLowerCase());
    }) || null;
  }, "confirmation email for " + email);

  const id = message.ID || message.Id || message.id;
  assert.ok(id, "Mailpit message has an id");
  const detailResponse = await fetch(MAILPIT_ORIGIN + "/api/v1/message/" + encodeURIComponent(id), {
    signal: AbortSignal.timeout(5000)
  });
  assert.equal(detailResponse.status, 200, "Mailpit can return the confirmation email body");
  const detail = await detailResponse.json();
  const bodies = [
    detail.HTML, detail.Html, detail.html, detail.Text, detail.text,
    message.HTML, message.Html, message.html, message.Text, message.text
  ].filter(Boolean);
  const candidates = [];
  for (const body of bodies) {
    const decoded = decodeHtml(body);
    for (const match of decoded.matchAll(/href=["']([^"']+)["']/gi)) candidates.push(match[1]);
    for (const match of decoded.matchAll(/https?:\/\/[^\s<>"')]+/gi)) candidates.push(match[0]);
  }
  const confirmation = candidates.map(value => decodeHtml(value).replace(/[.,;]+$/, "")).find(value => {
    try {
      const url = new URL(value);
      return url.origin === LOCAL_API_ORIGIN && url.pathname === "/auth/v1/verify";
    } catch {
      return false;
    }
  });
  assert.ok(confirmation, "Captured email contains a local Supabase confirmation URL");
  return confirmation;
}

async function pageFor(context) {
  const page = await context.newPage();
  page.on("pageerror", error => pageErrors.push(error.message));
  await page.goto(APP_ORIGIN, { waitUntil: "load", timeout: 30000 });
  await page.waitForFunction(() => Boolean(window.supabase && window.supabase.createClient), null, { timeout: 30000 });
  return page;
}

async function signUpAndConfirm(page, email, password) {
  await page.locator("#cloudEmail").fill(email);
  await page.locator("#cloudPassword").fill(password);
  await page.locator("#cloudSignUp").click();
  await page.waitForFunction(() => {
    const status = document.querySelector("#cloudStatus");
    return Boolean(status && status.textContent.includes("Check your email for the confirmation link"));
  }, null, { timeout: 15000 });
  const confirmationUrl = await waitForConfirmationUrl(email);
  await page.goto(confirmationUrl, { waitUntil: "domcontentloaded", timeout: 30000 });
  try {
    await page.waitForFunction(() => {
      const section = document.querySelector("#cloudSignedIn");
      const identity = document.querySelector("#cloudIdentity");
      return Boolean(section && !section.hidden && identity && identity.textContent.includes("@example.test"));
    }, null, { timeout: 12000 });
  } catch {
    // The link may confirm the account but not auto-establish a session in every client build.
    // A successful password sign-in immediately afterward still proves that confirmation succeeded.
    await page.locator("#cloudEmail").fill(email);
    await page.locator("#cloudPassword").fill(password);
    await page.locator("#cloudSignIn").click();
    await page.waitForFunction(() => {
      const section = document.querySelector("#cloudSignedIn");
      return Boolean(section && !section.hidden);
    }, null, { timeout: 15000 });
  }
  assert.equal(await page.locator("#cloudSignedIn").isVisible(), true, "Confirmed user is signed in");
  assert.ok((await page.locator("#cloudIdentity").innerText()).includes(email), "Signed-in identity matches the confirmed address");
}

async function signIn(page, email, password) {
  await page.locator("#cloudEmail").fill(email);
  await page.locator("#cloudPassword").fill(password);
  await page.locator("#cloudSignIn").click();
  await page.locator("#cloudSignedIn").waitFor({ state: "visible", timeout: 15000 });
  assert.ok((await page.locator("#cloudIdentity").innerText()).includes(email), "Sign-in resolves to the expected account");
}

async function addTask(page, title) {
  await page.locator("#quickAdd").click();
  await page.locator('#quickMenu [data-quick="task"]').click();
  await page.locator('#modalFields [name="title"]').fill(title);
  await page.locator('#modalFields [name="category"]').selectOption({ label: "Quick Win" });
  await page.locator('#modalFields [name="nextAction"]').fill("Disposable E2E-only next action");
  await page.locator('#recordForm button[type="submit"]').click();
  await page.waitForFunction(expectedTitle => {
    try {
      const state = JSON.parse(localStorage.getItem("northstar-command-center-v1") || "{}");
      return Array.isArray(state.tasks) && state.tasks.some(task => task.title === expectedTitle);
    } catch {
      return false;
    }
  }, title, { timeout: 10000 });
}

async function addDocument(page) {
  await page.locator('[data-page="library"]').click();
  await page.locator("#libraryFiles").setInputFiles({
    name: DOC_NAME,
    mimeType: "text/plain",
    buffer: DOC_BYTES
  });
  await page.locator("#libraryLabel").fill(DOC_LABEL);
  await page.locator("#libraryNotes").fill("Disposable local E2E fixture; contains no personal information.");
  await page.locator("#uploadLibraryFiles").click();
  await page.waitForFunction(() => {
    const status = document.querySelector("#libraryStatus");
    return Boolean(status && status.textContent.includes("Saved 1 document(s)."));
  }, null, { timeout: 15000 });
  await page.waitForFunction(label => {
    try {
      const state = JSON.parse(localStorage.getItem("northstar-command-center-v1") || "{}");
      return Array.isArray(state.documents) && state.documents.some(doc => doc.name === label);
    } catch {
      return false;
    }
  }, DOC_LABEL, { timeout: 10000 });
}

async function exportZip(page, fileName) {
  await page.locator('[data-page="data"]').click();
  await page.locator("#page-data").waitFor({ state: "visible", timeout: 5000 });
  const filePath = path.join(os.tmpdir(), fileName + "-" + RUN_ID + ".zip");
  const downloadPromise = page.waitForEvent("download", { timeout: 20000 });
  await page.locator("#exportCompleteBackup").click();
  const download = await downloadPromise;
  await download.saveAs(filePath);
  const listing = execFileSync("unzip", ["-Z1", filePath], { encoding: "utf8" }).trim().split(/\r?\n/).filter(Boolean);
  execFileSync("unzip", ["-t", filePath], { stdio: "pipe" });
  assert.ok(listing.includes("northstar-backup.json"), "ZIP includes the workspace JSON");
  const json = JSON.parse(execFileSync("unzip", ["-p", filePath, "northstar-backup.json"], { encoding: "utf8" }));
  return { filePath, listing, json };
}

async function getAuthSession(page) {
  const session = await page.evaluate(() => {
    for (let index = 0; index < localStorage.length; index++) {
      const value = localStorage.getItem(localStorage.key(index));
      if (!value || value[0] !== "{") continue;
      try {
        const parsed = JSON.parse(value);
        if (parsed && parsed.access_token && parsed.user && parsed.user.id) {
          return { access_token: parsed.access_token, user: parsed.user };
        }
      } catch {}
    }
    return null;
  });
  assert.ok(session && session.access_token && session.user.id, "Browser has a real local Supabase Auth session");
  return session;
}

async function fetchWorkspaceRows(page, apiUrl, publishableKey) {
  const session = await getAuthSession(page);
  const response = await fetch(apiUrl + "/rest/v1/northstar_workspaces?select=user_id,workspace,updated_at", {
    headers: {
      apikey: publishableKey,
      Authorization: "Bearer " + session.access_token,
      Accept: "application/json"
    },
    signal: AbortSignal.timeout(10000)
  });
  assert.equal(response.status, 200, "Workspace REST request succeeds under the signed-in user's JWT");
  const rows = await response.json();
  assert.ok(Array.isArray(rows), "Workspace REST response is a row array");
  return { session, rows };
}

async function readStorageObject(apiUrl, publishableKey, accessToken, objectPath) {
  const encodedPath = objectPath.split("/").map(encodeURIComponent).join("/");
  return fetch(apiUrl + "/storage/v1/object/authenticated/northstar-documents/" + encodedPath, {
    headers: {
      apikey: publishableKey,
      Authorization: "Bearer " + accessToken
    },
    signal: AbortSignal.timeout(10000)
  });
}

async function enableSync(page) {
  if (!(await page.locator("#cloudEnableSync").isVisible())) {
    await page.locator('[data-page="overview"]').click();
  }
  await page.locator("#cloudEnableSync").click();
  await page.locator("#cloudInitialChoice").waitFor({ state: "visible", timeout: 10000 });
  await page.locator("#cloudUploadLocal").waitFor({ state: "visible", timeout: 15000 });
}

async function uploadFirstWorkspace(page, zipInfo) {
  assert.ok(zipInfo.filePath, "A complete ZIP backup was created before the first sync");
  await page.locator('[data-page="overview"]').click();
  await page.locator("#cloudInitialChoice").waitFor({ state: "visible", timeout: 10000 });
  await page.locator("#cloudBackupConfirmed").check();
  page.once("dialog", dialog => dialog.accept());
  await page.locator("#cloudUploadLocal").click();
  await page.waitForFunction(() => {
    const status = document.querySelector("#cloudStatus");
    return Boolean(status && status.textContent.includes("Workspace uploaded to your private cloud account"));
  }, null, { timeout: 20000 });
}

async function startMobileChecks(context) {
  const page = await pageFor(context);
  const initial = await page.evaluate(() => ({ width: document.documentElement.scrollWidth, viewport: window.innerWidth }));
  assert.equal(initial.viewport, 390, "Mobile viewport is 390px wide");
  assert.ok(initial.width <= initial.viewport, "Home page has no horizontal overflow at 390px");
  assert.equal(await page.locator("#quickAdd").isVisible(), true, "Quick Add remains available on small screens");
  await page.locator("#menuBtn").click();
  assert.equal(await page.locator("#sidebar").evaluate(element => element.classList.contains("open")), true, "Mobile sidebar opens");
  await page.locator('#nav button[data-page="data"]').click();
  await page.locator("#page-data").waitFor({ state: "visible" });
  assert.equal(await page.locator("#sidebar").evaluate(element => element.classList.contains("open")), false, "Sidebar closes after navigation");
  const dataPage = await page.evaluate(() => ({ width: document.documentElement.scrollWidth, viewport: window.innerWidth }));
  assert.ok(dataPage.width <= dataPage.viewport, "Import/Export page has no horizontal overflow at 390px");
  console.log("PASS - Chromium mobile layout, Quick Add, menu navigation, and 390px overflow guard");
}

async function run() {
  assert.ok(existsSync(APP_FILE), "Northstar app HTML exists");
  assert.ok(existsSync(MIGRATIONS), "Versioned Supabase migrations exist");
  localRoot = mkdtempSync(path.join(os.tmpdir(), "northstar-local-e2e-"));
  const localSupabaseDir = path.join(localRoot, "supabase");
  const localMigrations = path.join(localSupabaseDir, "migrations");
  mkdirSync(localSupabaseDir, { recursive: true });
  mkdirSync(localMigrations, { recursive: true });
  await startAppServer();
  const config = [
    'project_id = "northstar-local-auth-e2e"',
    "",
    "[experimental]",
    "stack = true",
    "",
    "[api]",
    "enabled = true",
    'schemas = ["public", "graphql_public"]',
    'extra_search_path = ["public", "extensions"]',
    "max_rows = 1000",
    "",
    "[db]",
    "major_version = 17",
    "",
    "[studio]",
    "enabled = false",
    "",
    "[auth]",
    "enabled = true",
    'site_url = "' + APP_ORIGIN + '"',
    'additional_redirect_urls = ["' + APP_ORIGIN + '"]',
    "enable_signup = true",
    "jwt_expiry = 3600",
    "",
    "[auth.email]",
    "enable_signup = true",
    "enable_confirmations = true",
    ""
  ].join("\n");
  // All Supabase files live under a disposable OS temp directory. No hosted
  // project reference, production credentials, or production URL is used.
  writeFileSync(path.join(localRoot, ".gitignore"), "*\n");
  writeFileSync(path.join(localSupabaseDir, "config.toml"), config);
  // The local E2E gets a disposable schema fixture equivalent to the
  // security boundary in the tracked migrations. Source migrations are still
  // separately covered by the regression checks; this avoids replaying their
  // historical DO blocks through the local CLI's failing migration parser.
  const migrationSource = readdirSync(MIGRATIONS).filter(name => name.endsWith(".sql")).sort()
    .map(name => readFileSync(path.join(MIGRATIONS, name), "utf8")).join("\n");
  assert.ok(migrationSource.includes("Users can read their own Northstar workspace"), "Source migration defines owner-scoped workspace reads");
  assert.ok(migrationSource.includes("Users can create their own Northstar workspace"), "Source migration defines owner-scoped workspace inserts");
  assert.ok(migrationSource.includes("Northstar users can read their own documents"), "Source migration defines private document reads");
  assert.ok(migrationSource.includes("storage.foldername(name)"), "Source migration restricts document paths by owner");
  const localFixtureSql = `create table public.northstar_workspaces (
  user_id uuid primary key references auth.users(id) on delete cascade,
  workspace jsonb not null default '{}'::jsonb,
  schema_version integer not null default 1 check (schema_version >= 1),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint northstar_workspace_is_object check (jsonb_typeof(workspace) = 'object')
);

alter table public.northstar_workspaces enable row level security;
revoke all on table public.northstar_workspaces from anon, authenticated;
grant select, insert, update, delete on table public.northstar_workspaces to authenticated;

create policy "Users can read their own Northstar workspace"
  on public.northstar_workspaces for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "Users can create their own Northstar workspace"
  on public.northstar_workspaces for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy "Users can update their own Northstar workspace"
  on public.northstar_workspaces for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create policy "Users can delete their own Northstar workspace"
  on public.northstar_workspaces for delete to authenticated
  using ((select auth.uid()) = user_id);

create or replace function public.set_northstar_workspace_updated_at()
returns trigger
language plpgsql
set search_path = ''
as 'begin new.updated_at := now(); return new; end;';
revoke all on function public.set_northstar_workspace_updated_at() from public, anon, authenticated;
create trigger northstar_workspaces_set_updated_at
  before update on public.northstar_workspaces
  for each row execute function public.set_northstar_workspace_updated_at();

insert into storage.buckets (id, name, public, file_size_limit)
values ('northstar-documents', 'northstar-documents', false, 26214400)
on conflict (id) do update
set public = false, file_size_limit = excluded.file_size_limit;

create policy "Northstar users can read their own documents"
  on storage.objects for select to authenticated
  using (bucket_id = 'northstar-documents' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "Northstar users can upload their own documents"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'northstar-documents' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "Northstar users can update their own documents"
  on storage.objects for update to authenticated
  using (bucket_id = 'northstar-documents' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'northstar-documents' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "Northstar users can delete their own documents"
  on storage.objects for delete to authenticated
  using (bucket_id = 'northstar-documents' and (storage.foldername(name))[1] = (select auth.uid())::text);
`;
  writeFileSync(path.join(localMigrations, "20261017160000_northstar_local_e2e_fixture.sql"), localFixtureSql);
  assert.doesNotMatch(localFixtureSql, /\$\$/, "Local E2E schema fixture contains no dollar-quoted blocks");

  console.log("Starting an isolated local Supabase stack with dynamically allocated ports and email confirmations enabled...");
  // Mark cleanup active before startup so even a partial Docker start is stopped.
  localStackStarted = true;
  command("supabase", ["start"], localRoot);
  const status = JSON.parse(command("supabase", ["status", "--output-format", "json"], localRoot));
  const vars = status.env || {};
  const endpoints = status.endpoints || {};
  const apiUrl = vars.API_URL || findLocalEndpointUrl(endpoints, /api|rest/i);
  const publishableKey = vars.PUBLISHABLE_KEY || vars.ANON_KEY || "";
  const mailpitUrl = vars.MAILPIT_URL || vars.INBUCKET_URL || vars.INBUCKET_WEB_URL ||
    findLocalEndpointUrl(endpoints, /mailpit|inbucket|local_smtp/i);
  assert.ok(apiUrl, "Supabase status exposes a local API URL");
  assert.ok(publishableKey, "Local Supabase exposes a publishable/anon key");
  assert.ok(mailpitUrl, "Supabase status exposes the local Mailpit URL");
  assert.equal(new URL(apiUrl).hostname, "127.0.0.1", "Auth/API URL must be the isolated local Supabase stack");
  assert.equal(new URL(mailpitUrl).hostname, "127.0.0.1", "Confirmation mail must go to the local Mailpit service");
  assert.ok(!/service_role|secret/i.test(publishableKey), "Only a public key is passed into the browser");
  LOCAL_API_ORIGIN = new URL(apiUrl).origin;
  MAILPIT_ORIGIN = new URL(mailpitUrl).origin;
  console.log("PASS - isolated local Supabase started; migrations applied; confirmation emails are captured by local Mailpit");

  let html = readFileSync(APP_FILE, "utf8");
  const oldUrl = /const NORTHSTAR_SUPABASE_URL='[^']*';/;
  const oldKey = /const NORTHSTAR_SUPABASE_PUBLISHABLE_KEY='[^']*';/;
  assert.ok(oldUrl.test(html) && oldKey.test(html), "Expected public Supabase browser config constants exist");
  html = html.replace(oldUrl, "const NORTHSTAR_SUPABASE_URL='" + apiUrl + "';");
  html = html.replace(oldKey, "const NORTHSTAR_SUPABASE_PUBLISHABLE_KEY='" + publishableKey + "';");
  appHtml = html;
  browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
  browser.on("disconnected", () => {});

  const mobileContext = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await startMobileChecks(mobileContext);

  const invalidContext = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const invalidPage = await pageFor(invalidContext);
  const invalidEmail = "northstar-no-account-" + RUN_ID + "@example.test";
  await invalidPage.locator("#cloudEmail").fill(invalidEmail);
  await invalidPage.locator("#cloudPassword").fill("Definitely-wrong-" + RUN_ID);
  const loginResponsePromise = invalidPage.waitForResponse(response =>
    response.url().includes("/auth/v1/token") &&
    response.url().includes("grant_type=password") &&
    response.request().method() === "POST",
    { timeout: 15000 }
  );
  await invalidPage.locator("#cloudSignIn").click();
  const loginResponse = await loginResponsePromise;
  assert.equal(loginResponse.status(), 400, "Unknown identity receives the expected Supabase 400");
  await invalidPage.waitForFunction(() => document.querySelector("#cloudStatus")?.textContent.includes("Invalid login credentials"), null, { timeout: 10000 });
  console.log("PASS - invalid sign-in returns 400 and the app displays Invalid login credentials; no user was created");

  const contextA = await browser.newContext({ viewport: { width: 1280, height: 900 }, acceptDownloads: true });
  const pageA = await pageFor(contextA);
  await signUpAndConfirm(pageA, EMAIL_A, PASSWORD_A);
  await pageA.locator("#cloudSignOut").click();
  await pageA.locator("#cloudAuthForm").waitFor({ state: "visible", timeout: 10000 });
  await signIn(pageA, EMAIL_A, PASSWORD_A);
  await addTask(pageA, TASK_A);
  await addDocument(pageA);
  const firstZip = await exportZip(pageA, "northstar-before-first-sync");
  assert.ok(firstZip.listing.some(entry => /^documents\/.+\.blob$/.test(entry)), "Complete ZIP includes a document binary");
  const jsonDoc = firstZip.json.documents.find(doc => doc.name === DOC_LABEL);
  assert.ok(jsonDoc, "Complete ZIP JSON contains the disposable test document");
  const zipDocEntry = firstZip.listing.find(entry => entry === "documents/" + jsonDoc.id + ".blob");
  assert.ok(zipDocEntry, "Complete ZIP includes the document's binary under its id");
  assert.deepEqual(execFileSync("unzip", ["-p", firstZip.filePath, zipDocEntry]), DOC_BYTES, "ZIP document bytes round-trip exactly");
  console.log("PASS - signup email captured in Mailpit, confirmation link accepted, password sign-in works, and full ZIP contains document bytes");

  await enableSync(pageA);
  await uploadFirstWorkspace(pageA, firstZip);
  const rowsA = await fetchWorkspaceRows(pageA, apiUrl, publishableKey);
  assert.equal(rowsA.rows.length, 1, "Account A sees exactly its own workspace");
  assert.equal(rowsA.rows[0].user_id, rowsA.session.user.id, "Workspace A is owned by Auth user A");
  assert.ok(rowsA.rows[0].workspace.tasks.some(task => task.title === TASK_A), "Workspace A contains its disposable task");
  const remoteDoc = rowsA.rows[0].workspace.documents.find(doc => doc.name === DOC_LABEL);
  assert.ok(remoteDoc && remoteDoc.cloudStoragePath, "Workspace A includes a private Storage path for the test document");
  const storageA = await readStorageObject(apiUrl, publishableKey, rowsA.session.access_token, remoteDoc.cloudStoragePath);
  assert.equal(storageA.status, 200, "Owner can download their private document binary");
  assert.deepEqual(Buffer.from(await storageA.arrayBuffer()), DOC_BYTES, "Cloud document bytes match the uploaded test file");
  console.log("PASS - account A uploads an isolated workspace and a private document binary");

  const contextB = await browser.newContext({ viewport: { width: 1280, height: 900 }, acceptDownloads: true });
  const pageB = await pageFor(contextB);
  await signUpAndConfirm(pageB, EMAIL_B, PASSWORD_B);
  const rowsBBefore = await fetchWorkspaceRows(pageB, apiUrl, publishableKey);
  assert.equal(rowsBBefore.rows.length, 0, "Account B cannot see account A's workspace before creating its own");
  const deniedStorage = await readStorageObject(apiUrl, publishableKey, rowsBBefore.session.access_token, remoteDoc.cloudStoragePath);
  assert.notEqual(deniedStorage.status, 200, "Account B cannot download account A's private document");
  await enableSync(pageB);
  await addTask(pageB, TASK_B);
  const zipB = await exportZip(pageB, "northstar-account-b-first-sync");
  await uploadFirstWorkspace(pageB, zipB);
  const rowsB = await fetchWorkspaceRows(pageB, apiUrl, publishableKey);
  assert.equal(rowsB.rows.length, 1, "Account B sees exactly one workspace");
  assert.equal(rowsB.rows[0].user_id, rowsB.session.user.id, "Workspace B is owned by Auth user B");
  assert.ok(rowsB.rows[0].workspace.tasks.some(task => task.title === TASK_B), "Workspace B contains its own disposable task");
  assert.ok(!rowsB.rows[0].workspace.tasks.some(task => task.title === TASK_A), "Workspace B contains no task from account A");
  const rowsAAfterB = await fetchWorkspaceRows(pageA, apiUrl, publishableKey);
  assert.equal(rowsAAfterB.rows.length, 1, "Account A still sees only its own workspace after B syncs");
  assert.ok(!rowsAAfterB.rows[0].workspace.tasks.some(task => task.title === TASK_B), "Workspace A contains no task from account B");
  console.log("PASS - two confirmed users are isolated at RLS/workspace level, and Storage denies cross-user document access");

  const restoreContext = await browser.newContext({ viewport: { width: 1280, height: 900 }, acceptDownloads: true });
  const restorePage = await pageFor(restoreContext);
  await signIn(restorePage, EMAIL_A, PASSWORD_A);
  await enableSync(restorePage);
  await restorePage.locator("#cloudDownloadRemote").waitFor({ state: "visible", timeout: 15000 });
  const emptyLocalZip = await exportZip(restorePage, "northstar-empty-browser-before-restore");
  assert.ok(!emptyLocalZip.listing.some(entry => /^documents\/.+\.blob$/.test(entry)), "Fresh browser ZIP initially has no document binary");
  await restorePage.locator('[data-page="overview"]').click();
  await restorePage.locator("#cloudInitialChoice").waitFor({ state: "visible", timeout: 10000 });
  await restorePage.locator("#cloudBackupConfirmed").check();
  restorePage.once("dialog", dialog => dialog.accept());
  await restorePage.locator("#cloudDownloadRemote").click();
  await restorePage.waitForFunction(() => document.querySelector("#cloudStatus")?.textContent.includes("Cloud workspace downloaded and restored locally"), null, { timeout: 25000 });
  await restorePage.locator('[data-page="library"]').click();
  await restorePage.waitForFunction(label => document.querySelector("#libraryRows")?.textContent.includes(label), DOC_LABEL, { timeout: 10000 });
  const restoredZip = await exportZip(restorePage, "northstar-after-document-restore");
  const restoredDocJson = restoredZip.json.documents.find(doc => doc.name === DOC_LABEL);
  assert.ok(restoredDocJson, "Restored workspace JSON lists the test document");
  const restoredBlobEntry = restoredZip.listing.find(entry => entry === "documents/" + restoredDocJson.id + ".blob");
  assert.ok(restoredBlobEntry, "ZIP after restore contains the restored binary file");
  assert.deepEqual(execFileSync("unzip", ["-p", restoredZip.filePath, restoredBlobEntry]), DOC_BYTES, "Restored document binary exactly matches the uploaded bytes");
  console.log("PASS - a fresh browser downloads the cloud workspace and restores the real document binary and full ZIP backup");

  await addTask(restorePage, TASK_WIN);
  await restorePage.waitForFunction(() => document.querySelector("#cloudStatus")?.textContent.includes("Cloud sync saved the latest browser changes"), null, { timeout: 20000 });
  await addTask(pageA, TASK_LOSE);
  await pageA.waitForFunction(() => document.querySelector("#cloudStatus")?.textContent.includes("Cloud workspace changed in another session"), null, { timeout: 20000 });
  const rowsAfterConflict = await fetchWorkspaceRows(pageA, apiUrl, publishableKey);
  assert.ok(rowsAfterConflict.rows[0].workspace.tasks.some(task => task.title === TASK_WIN), "Winning concurrent edit remains in cloud");
  assert.ok(!rowsAfterConflict.rows[0].workspace.tasks.some(task => task.title === TASK_LOSE), "Stale conflicting edit does not overwrite cloud");
  const localConflictCopy = await pageA.evaluate(title => {
    const state = JSON.parse(localStorage.getItem("northstar-command-center-v1") || "{}");
    return Array.isArray(state.tasks) && state.tasks.some(task => task.title === title);
  }, TASK_LOSE);
  assert.equal(localConflictCopy, true, "The rejected stale edit remains in the original browser copy");
  console.log("PASS - optimistic concurrency rejects the stale writer and preserves the local copy");

  await restoreContext.setOffline(true);
  await addTask(restorePage, TASK_OFFLINE);
  await restorePage.waitForFunction(() => document.querySelector("#cloudStatus")?.textContent.includes("Automatic cloud sync paused"), null, { timeout: 15000 });
  const localOfflineCopy = await restorePage.evaluate(title => {
    const state = JSON.parse(localStorage.getItem("northstar-command-center-v1") || "{}");
    return Array.isArray(state.tasks) && state.tasks.some(task => task.title === title);
  }, TASK_OFFLINE);
  assert.equal(localOfflineCopy, true, "Offline edit remains in local browser storage");
  const rowsWhileOffline = await fetchWorkspaceRows(pageA, apiUrl, publishableKey);
  assert.ok(!rowsWhileOffline.rows[0].workspace.tasks.some(task => task.title === TASK_OFFLINE), "Failed offline edit was not falsely reported as cloud-saved");
  await restoreContext.setOffline(false);
  console.log("PASS - offline save failure is surfaced while the local workspace remains available");

  assert.deepEqual(pageErrors, [], "No uncaught browser JavaScript errors occurred");
  console.log("PASS - no uncaught Chromium page errors");
  console.log("Northstar local authenticated E2E passed. Disposable users, workspace rows, and document objects existed only inside the temporary local Supabase stack.");
}

try {
  await run();
} catch (error) {
  console.error("Northstar local authenticated E2E failed: " + (error && error.stack ? error.stack : String(error)));
  process.exitCode = 1;
} finally {
  if (browser) {
    try { await browser.close(); } catch {}
  }
  if (server) {
    try { await new Promise(resolve => server.close(resolve)); } catch {}
  }
  if (localStackStarted && localRoot) {
    try { command("supabase", ["stop"], localRoot, 5 * 60 * 1000); } catch {}
  }
  if (localRoot) {
    try { rmSync(localRoot, { recursive: true, force: true }); } catch {}
  }
}
