import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { chromium } from "playwright";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const server = createServer((req, res) => {
  if (req.url === "/healthz") { res.writeHead(200); res.end("ok"); return; }
  res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
  res.end(html);
});
await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
const address = server.address();
const origin = "http://127.0.0.1:" + address.port;
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, acceptDownloads: true });
const pageErrors = [];
const requestFailures = [];
page.on("pageerror", error => pageErrors.push(error.message));
page.on("requestfailed", request => requestFailures.push(request.url() + " — " + (request.failure()?.errorText || "request failed")));
await page.route("https://cdn.jsdelivr.net/**", route => route.fulfill({
  status: 200, contentType: "application/javascript", body: "window.XLSX = window.XLSX || {};"
}));
await page.route("**/api/opportunities**", async route => {
  const request = route.request();
  const url = new URL(request.url());
  if (request.method() === "GET") {
    if (url.searchParams.get("selfTest") === "1") {
      await route.fulfill({ json: { ok: true, geminiConfigured: true, model: "test-model", diagnostic: "Gemini returned parseable JSON." } });
    } else if (url.searchParams.get("selfTest") === "search") {
      await route.fulfill({ status: 502, json: { ok: false, geminiConfigured: true, model: "gemini-2.5-flash", upstreamStatus: 404, error: "Free grounded search is unavailable; use the manual-search fallback." } });
    } else {
      await route.fulfill({ json: { ok: true, geminiConfigured: true, model: "test-model", diagnostic: "API health check passed." } });
    }
    return;
  }
  const postBody = request.postDataJSON();
  if (postBody.action === "search") {
    await route.fulfill({ status: 502, json: { ok: false, model: "gemini-2.5-flash", upstreamStatus: 404, error: "The free-tier Gemini search model is not available to this project. Use the built-in free Google Search fallback and analyze pasted listings." } });
    return;
  }
  await route.fulfill({ json: {
    ok: true, model: "test-model", searchedAt: "test",
    opportunities: [{
      opportunity_type: "Job", designation: "AI QA Assistant", company: "Northstar Test Co",
      email: "jobs@example.com", phone: "", application_link: "https://example.com/apply",
      source_url: "https://example.com", deadline: "2027-01-01",
      suitability: "Suitable to pursue", match_score: 82,
      reasons: "Entry-level test result", missing_or_risky_requirements: "Verify official requirements",
      next_action: "Check the original listing", source_evidence: "Mocked test fixture"
    }],
    sources: []
  } });
});
try {
  await page.goto(origin, { waitUntil: "domcontentloaded" });
  await page.locator("#page-overview").waitFor({ state: "visible" });
  assert.match(await page.title(), /Northstar/i);

  // All primary navigation destinations open and set the expected active page.
  const navPages = await page.locator("#nav button[data-page]").evaluateAll(nodes => nodes.map(n => n.dataset.page));
  assert.equal(navPages.length, 9);
  for (const name of navPages) {
    await page.locator('#nav button[data-page="' + name + '"]').click();
    await page.locator("#page-" + name).waitFor({ state: "visible" });
    assert.equal(await page.locator("#page-" + name).evaluate(el => el.classList.contains("active")), true, "navigation failed: " + name);
  }

  // Quick add -> task create -> save -> persisted render.
  await page.locator('#nav button[data-page="today"]').click();
  await page.locator("#quickAdd").click();
  assert.equal(await page.locator("#quickMenu").evaluate(el => el.classList.contains("open")), true);
  await page.locator('#quickMenu [data-quick="task"]').click();
  await page.locator("#modalBack.open").waitFor();
  await page.locator('#modalFields [name="title"]').fill("E2E smoke task");
  await page.locator('#modalFields [name="category"]').selectOption({ label: "Quick Win" });
  await page.locator('#modalFields [name="priority"]').selectOption({ label: "High" });
  await page.locator('#modalFields [name="nextAction"]').fill("Verify the create flow");
  await page.locator('#recordForm button[type="submit"]').click();
  await page.locator("#modalBack").waitFor({ state: "hidden" });
  await page.locator("#page-today").waitFor({ state: "visible" });
  assert.match(await page.locator("#taskList").innerText(), /E2E smoke task/);

  // Search opens the matching record and the career modal saves a contact.
  await page.locator("#globalSearch").fill("E2E smoke task");
  await page.locator("#searchResults.open").waitFor();
  await page.locator("#searchResults button").first().click();
  assert.equal(await page.locator("#page-today").evaluate(el => el.classList.contains("active")), true);

  await page.locator('#nav button[data-page="career"]').click();
  await page.locator('#page-career [data-add="job"]').click();
  await page.locator('#modalFields [name="role"]').fill("E2E Support Role");
  await page.locator('#modalFields [name="company"]').fill("Example Employer");
  await page.locator('#modalFields [name="email"]').fill("careers@example.com");
  await page.locator('#recordForm button[type="submit"]').click();
  await page.locator("#modalBack").waitFor({ state: "hidden" });
  assert.match(await page.locator("#jobRows").innerText(), /E2E Support Role/);

  // Pasted-table eligibility screening works locally in scholarship mode without calling Gemini.
  await page.locator('#nav button[data-page="career"]').click();
  await page.locator("#opportunityType").selectOption("scholarship");
  await page.locator("#opportunityText").fill("| Scholarship | University | Eligibility Criteria | Deadline | Official Link |\n|---|---|---|---|---|\n| Undergraduate Need-Based Scholarship | Example University | For undergraduate students; verify minimum marks and subject requirements | 2027-02-01 | https://example.edu/scholarship |");
  await page.locator("#parseOpportunityTable").click();
  await page.getByText("1 pasted opportunities screened", { exact: true }).waitFor();
  assert.match(await page.locator("#aiOpportunityOutput").innerText(), /Example University/);
  assert.match(await page.locator("#aiOpportunityOutput").innerText(), /Check requirements/);
  assert.equal(await page.locator("#aiOpportunityOutput [data-paste-job]").count(), 1);
  // Mixed-mode tab-separated job tables also parse without the Gemini endpoint.
  await page.locator("#opportunityType").selectOption("mixed");
  await page.locator("#opportunityText").fill("Job Title\tCompany\tEmail\tApplication URL\nData Entry Assistant\tExample Employer\tjobs@example.com\thttps://example.com/apply");
  await page.locator("#parseOpportunityTable").click();
  await page.getByText("1 pasted opportunities screened", { exact: true }).waitFor();
  assert.match(await page.locator("#aiOpportunityOutput").innerText(), /Data Entry Assistant/);

  // Email contacts produce one-recipient mailto drafts, never a bulk BCC list.
  await page.locator("#collectJobEmails").click();
  await page.locator("#jobEmailAssistant").waitFor({ state: "visible" });
  assert.match(await page.locator("#jobEmailAssistant").innerText(), /Individual CV email drafts/);
  assert.match(await page.locator("#jobEmailAssistant a").first().getAttribute("href"), /^mailto:/);
  assert.equal(await page.locator("#jobEmailAssistant a").count() >= 1, true);

  // Gemini analysis renders results and adds a selected result to the pipeline.
  await page.locator("#opportunityText").fill("QA assistant role, entry-level, Karachi, apply at https://example.com/apply");
  await page.evaluate(() => { const original = window.runOpportunityAnalysis; window.runOpportunityAnalysis = function(action) { window.__e2eRunAction = action; return original(action); }; });
  await page.locator("#analyzeOpportunity").evaluate(el => el.addEventListener("click", () => { window.__e2eAnalyzeClicked = true; }, { once: true }));
  await page.locator("#analyzeOpportunity").click();
  await page.waitForTimeout(1500);
  const aiDiagnostics = await page.evaluate(() => ({ input: document.getElementById("opportunityText").value, clicked: Boolean(window.__e2eAnalyzeClicked), calledAction: window.__e2eRunAction || null, runFunction: typeof runOpportunityAnalysis, output: document.getElementById("aiOpportunityOutput").innerText, disabled: document.getElementById("analyzeOpportunity").disabled, toast: document.getElementById("toast").innerText }));
  assert.match(aiDiagnostics.output, /AI QA Assistant/, "AI analysis diagnostics: " + JSON.stringify(aiDiagnostics) + " · page errors: " + pageErrors.join(" | ") + " · request failures: " + requestFailures.join(" | "));
  await page.locator("#aiOpportunityOutput .ai-job-select").check();
  await page.locator("#addSelectedAiJobs").click();
  assert.match(await page.locator("#jobRows").innerText(), /AI QA Assistant/);

  // Grounded search failure exposes a safe no-cost Google Search fallback.
  await page.locator("#jobSearchQuery").fill("entry level jobs Karachi");
  await page.locator("#searchJobsOnline").click();
  await page.getByText("Free search fallback", { exact: false }).waitFor();
  assert.match(await page.locator("#aiOpportunityOutput a").getAttribute("href"), /^https:\/\/www\.google\.com\/search\?q=/);

  // Export is a real download action.
  const exportPromise = page.waitForEvent("download");
  await page.locator("#exportTop").click();
  const download = await exportPromise;
  assert.match(download.suggestedFilename(), /northstar.*json/i);

  // The in-app audit runs local checks and both mocked AI diagnostics.
  await page.locator("#runAuditTop").click();
  await page.waitForTimeout(1200);
  const auditDiagnostics = await page.evaluate(() => ({ open: document.getElementById("appAuditPanel").classList.contains("open"), summary: document.getElementById("auditSummary").innerText, results: document.getElementById("auditResults").innerText }));
  assert.match(auditDiagnostics.summary, /passed ·/, "System audit did not finish: " + JSON.stringify(auditDiagnostics) + " · page errors: " + pageErrors.join(" | "));
  await page.getByText("Gemini grounded web search", { exact: true }).waitFor();
  assert.match(auditDiagnostics.summary, /0 failed/, "System audit summary: " + JSON.stringify(auditDiagnostics));
  await page.locator("#auditClose").click();
  assert.equal(await page.locator("#appAuditPanel").evaluate(el => el.classList.contains("open")), false);

  // Responsive sidebar opens and closes on mobile.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator("#menuBtn").click();
  assert.equal(await page.locator("#sidebar").evaluate(el => el.classList.contains("open")), true);
  await page.locator('#nav button[data-page="overview"]').click();
  assert.equal(await page.locator("#sidebar").evaluate(el => el.classList.contains("open")), false);

  assert.deepEqual(pageErrors, [], "browser runtime errors were reported");
  console.log("PASS — Northstar browser smoke tests: navigation, quick-add/task CRUD, search, career CRUD, email drafts, Gemini results, export download, system audit, and mobile navigation.");
} finally {
  await browser.close();
  await new Promise(resolve => server.close(resolve));
}
