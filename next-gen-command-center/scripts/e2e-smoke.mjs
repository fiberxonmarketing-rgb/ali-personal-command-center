import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { chromium } from "playwright";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const planningModule = readFileSync(new URL("../ali-planning.js", import.meta.url), "utf8");
const aliImportModule = readFileSync(new URL("../ali-import.js", import.meta.url), "utf8");
const server = createServer((req, res) => {
  if (req.url === "/healthz") { res.writeHead(200); res.end("ok"); return; }
  if (req.url === "/ali-planning.js") { res.writeHead(200, { "content-type": "application/javascript; charset=utf-8", "cache-control": "no-store" }); res.end(planningModule); return; }
  if (req.url === "/ali-import.js") { res.writeHead(200, { "content-type": "application/javascript; charset=utf-8", "cache-control": "no-store" }); res.end(aliImportModule); return; }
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
page.on("pageerror", error => pageErrors.push(error.stack || error.message));
page.on("requestfailed", request => requestFailures.push(request.url() + " — " + (request.failure()?.errorText || "request failed")));
await page.route("https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js", route => route.fulfill({
  status: 200, contentType: "application/javascript", body: `window.XLSX = {
    read: () => ({ SheetNames: ["PF Statement"], Sheets: { "PF Statement": {} } }),
    utils: { sheet_to_csv: () => "Employee contribution PKR 5,000\\nEmployer contribution PKR 2,000\\nClosing balance PKR 7,000" }
  };`
}));
await page.route("https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js", route => route.fulfill({
  status: 200, contentType: "application/javascript",
  body: `window.Tesseract = { recognize: async file => ({ data: { text: file.name.includes("messy") ? "EXPRESS NEWS\\nWE\\u0027RE HIRING!\\nDigital Content\\nProducer\\n& Strategist\\nWe are looking for a creative, news-savvy professional to develop digital content strategies.\\nKey Responsibilities\\nDevelop a digital content strategy and content calendar for social media platforms.\\nIdentify trending news topics and develop strong storytelling angles.\\nRequired Skills & Experience\\nExperience in digital content production, journalism, or social media storytelling.\\nStrong news sense and scriptwriting skills, particularly in Urdu.\\nLocation: Karachi" : file.name.includes("urdu") ? "آئل اینڈ گیس ریگولیٹری اتھارٹی\\nسینئر اسسٹنٹ (S-4) 02 آسامیاں\\nاسسٹنٹ (S-3) 02 آسامیاں\\nڈرائیور (S-2) 01 آسامی\\nآفس اٹینڈنٹ (S-1) 01 آسامی\\nزیادہ سے زیادہ عمر 35 سال\\nدرخواستیں جمع کرانے کی آخری تاریخ 08-11-2026\\nwww.ogra.org.pk" : file.name.includes("second") ? "Position: Office Assistant\\nCompany: Example Services\\nEmail: careers@example.org\\nPhone: +92 300 1234567\\nApply: https://example.org/jobs/office\\nDeadline: 2026-12-20" : "Position: Customer Support Representative\\nCompany: Northstar Support Ltd\\nEmail: hiring@example.com\\nPhone: +92 321 1234567\\nApply: https://example.com/jobs/csr\\nDeadline: 2026-12-15" } }) };`
}));
await page.route("https://cdnjs.cloudflare.com/ajax/libs/pdf.js/**", route => route.fulfill({
  status: 200, contentType: "application/javascript", body: `window.pdfjsLib = {
    GlobalWorkerOptions: {},
    getDocument: () => ({ promise: Promise.resolve({
      numPages: 1,
      getPage: async () => ({ getTextContent: async () => ({ items: [
        { str: "Employee contribution PKR 5,000" },
        { str: "Employer contribution PKR 2,000" },
        { str: "Closing balance PKR 7,000" }
      ] }) })
    }) })
  };`
}));
await page.route("**/api/command-center", async route => {
  const suppliedKey = route.request().headers()["x-command-center-key"];
  if (suppliedKey !== "test-access-key") {
    await route.fulfill({ status: 401, json: { ok: false, error: "Access key not accepted." } });
    return;
  }
  const now = Date.now();
  await route.fulfill({ json: {
    ok: true, mode: "read-only", updatedAt: new Date(now).toISOString(),
    lists: {
      today: { id: "today", name: "01 — TODAY", tasks: [
        { id: "mock-1", name: "Mock ClickUp Task", status: { status: "to do" }, priority: { priority: "high" }, due_date: String(now + 86400000), markdown_description: "Mock ClickUp task details retained.", custom_fields: [{ name: "Next Action", type: "short_text", value: "Confirm source record" }] }
      ] },
      week: { id: "week", name: "02 — THIS WEEK", tasks: [] },
      waiting: { id: "waiting", name: "03 — WAITING FOR SOMEONE", tasks: [] },
      completed: { id: "completed", name: "04 — COMPLETED", tasks: [
        { id: "mock-2", name: "Mock Completed Task", status: { status: "closed" }, priority: null }
      ] },
      later: { id: "later", name: "05 — LATER", tasks: [] },
      money: { id: "money", name: "06 — MONEY CONTROL", tasks: [] },
      career: { id: "career", name: "07 — CAREER COMMAND CENTER", tasks: [] }
    }
  } });
});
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
  if (postBody.action === "poster") {
    assert.equal(postBody.posterImage.mimeType, "image/jpeg");
    assert.ok(postBody.posterImage.data.length > 20);
    await route.fulfill({ json: { ok: true, model: "test-model", opportunities: [{ opportunity_type: "Job", designation: "Digital Content Producer", company: "Express News", email: "careers@expressnews.example", phone: "+92 300 1112233", application_link: "https://expressnews.example/jobs", deadline: "2026-12-01", vacancies: "2", max_age: "35", experience_years: "2", education: "Bachelor preferred", location: "Karachi", salary: "Not mentioned", responsibilities: "Create digital content", required_skills: "Urdu scriptwriting", other_details: "Apply by email with CV", unrecognized_text: "Small footer text needs manual review", field_confidence: { role: 0.98, company: 0.98, email: 0.92, phone: 0.9, application_link: 0.94, deadline: 0.85, education: 0.7, experience_years: 0.65, location: 0.9, salary: 0 } }] } });
    return;
  }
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
  // ALI migration: preview, import, and preservation of the original snapshot.
  await page.locator('button[data-page="data"]').click();
  await page.locator("#aliImportCard").waitFor({ state: "visible" });
  // Exact legacy starter timetable must be skipped unless the user explicitly opts into starter records.
  const starterTimetable = [
    ["03:00","03:30","Wake up + refresh"],["03:30","04:00","Tahajjud + morning preparation"],["04:00","06:30","Deep Work — today’s highest priority"],
    ["06:30","07:00","Fajr + breakfast + bath"],["07:00","07:30","Qur’an / Tafseer audio"],["07:30","08:00","Daily Quran & Arabic QA lesson / revision"],
    ["08:00","12:30","Office work"],["12:30","13:00","Zuhr + lunch"],["13:00","15:30","Office work"],
    ["15:30","16:15","Travel home"],["16:15","18:00","House tasks + rest + Asr"],["18:15","19:00","Maghrib + exercise"],
    ["19:00","21:00","Current priority / Huvard / career docs / growth project"],["21:00","03:00","Sleep"]
  ];
  await page.locator("#aliImportJson").fill(JSON.stringify({ timetable: starterTimetable.map((x,i) => ({id:"tb"+i,start:x[0],end:x[1],label:x[2]})) }));
  await page.locator("#aliPreviewButton").click();
  const starterPreview = await page.locator("#aliImportPreview").innerText();
  assert.match(starterPreview, /starter categories skipped by default: timetable/i);
  assert.match(starterPreview, /Timetable blocks\s*0/i);

  const aliFixture = {
    theme: "dark",
    localTasks: [{ id: "ali-fixture-task", text: "ALI imported task", priority: "high" }],
    money: { income: 20000, expenses: [{ id: "ali-exp-1", title: "ALI course fee", amount: 1000 }], receivables: [{ id: "ali-rec-1", person: "Test contact", reason: "Project payment", amount: 5000, status: "pending" }], payables: [] },
    waiting: [{ id: "ali-wait-1", person: "Test contact", expected: "Project payment update", amount: 5000, nextFollowup: "2026-11-20", status: "waiting" }],
    scholarships: [{ id: "ali-sch-1", name: "Test undergraduate scholarship", deadline: "2027-01-01", status: "queued", notes: "Fixture" }],
    career: [{ id: "ali-career-1", position: "Junior Admin", company: "Test Employer", stage: "researching", notes: "Fixture" }],
    learning: { lessons: [{ id: "QA-01", title: "Excel basics", status: "in_progress", dateCompleted: null }] },
    growth: { title: "ALI portfolio project", steps: [{ id: "ali-growth-1", text: "Create one portfolio sample", done: false }] },
    timetable: [{ id: "tb-fixture", start: "09:00", end: "09:30", label: "ALI study block" }],
    dailyLog: { "2026-11-15": { blocks: { "tb-fixture": "completed" }, checkin: true } },
    archive: [{ id: "ali-archive-1", title: "Old completed item", category: "TASK", date: "2026-11-10" }],
    weeklyPlan: { oldChecklist: true }
  };
  await page.locator("#aliImportJson").fill(JSON.stringify(aliFixture));
  await page.locator("#aliPreviewButton").click();
  assert.match(await page.locator("#aliImportPreview").innerText(), /Ready to import/);
  page.once("dialog", dialog => dialog.accept());
  await page.locator("#aliImportButton").click();
  const aliImported = await page.evaluate(() => JSON.parse(localStorage.getItem("northstar-command-center-v1") || "{}"));
  assert.equal(aliImported.tasks.filter(t => t.title === "ALI imported task").length, 1);
  assert.ok(aliImported.transactions.some(t => t.title === "ALI historical income total (aggregate)"));
  assert.ok(aliImported.jobs.some(j => j.role === "Junior Admin"));
  assert.ok(aliImported.scholarships.some(x => x.name === "Test undergraduate scholarship"));
  assert.ok(aliImported.courses.some(x => x.name === "QA Learning Roadmap (ALI)"));
  assert.ok(aliImported.projects.some(x => x.name === "ALI portfolio project"));
  assert.ok(aliImported.followUps.some(x => x.title === "Project payment update"));
  assert.equal(aliImported.timetable[0].label, "ALI study block");
  assert.equal(Object.values(aliImported.timetableLog["2026-11-15"] || {})[0], "completed");
  assert.equal(aliImported.aliImportedData.weeklyPlan.oldChecklist, true, "legacy weekly plan was not retained in source snapshot");
  assert.ok(aliImported.aliImportMeta.fingerprint, "import fingerprint was not retained");
  await page.evaluate(() => localStorage.removeItem("northstar-command-center-v1"));
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.locator("#page-overview").waitFor({ state: "visible" });
  assert.match(await page.title(), /Northstar/i);

  // The ClickUp module is loaded as an additive external script after the base SPA.
  await page.locator('#nav button[data-page="clickup"]').waitFor({ state: "attached" });

  // All primary navigation destinations open and set the expected active page.
  const navPages = await page.locator("#nav button[data-page]").evaluateAll(nodes => nodes.map(n => n.dataset.page));
  assert.equal(navPages.length, 14);
  assert.ok(navPages.includes("admin"), "Admin / Supervisor view is missing");
  for (const name of navPages) {
    await page.locator('#nav button[data-page="' + name + '"]').click();
    await page.locator("#page-" + name).waitFor({ state: "visible" });
    assert.equal(await page.locator("#page-" + name).evaluate(el => el.classList.contains("active")), true, "navigation failed: " + name);
  }

  // Unified ClickUp Operations: read-only lists, filters, and tab-scoped key storage.
  await page.locator('#nav button[data-page="clickup"]').click();
  await page.locator("#clickupAccessKey").fill("test-access-key");
  await page.locator("#clickupConnect").click();
  await page.waitForTimeout(750);
  const clickupDiagnostics = await page.evaluate(() => ({ state: document.getElementById("clickupConnectionState")?.innerText, message: document.getElementById("clickupConnectionMessage")?.innerText, total: document.getElementById("clickupTotal")?.innerText, rows: document.getElementById("clickupTaskRows")?.innerText }));
  assert.match(clickupDiagnostics.message || "", /Connected/i, "ClickUp mock connection did not complete: " + JSON.stringify(clickupDiagnostics) + " · page errors: " + pageErrors.join(" | ") + " · request failures: " + requestFailures.join(" | "));
  assert.match(clickupDiagnostics.rows || "", /Mock ClickUp Task/);
  const clickupDetail = page.locator("#clickupTaskRows details").first();
  await clickupDetail.locator("summary").click();
  assert.match(await clickupDetail.innerText(), /Mock ClickUp task details retained/);
  assert.match(await clickupDetail.innerText(), /Next Action/);
  assert.match(await clickupDetail.innerText(), /Confirm source record/);
  assert.equal(await page.locator("#clickupTotal").innerText(), "2");
  assert.equal(await page.locator("#clickupActive").innerText(), "1");
  assert.equal(await page.locator("#clickupListCount").innerText(), "7");
  assert.equal(await page.evaluate(() => sessionStorage.getItem("northstar_clickup_access_key_session")), "test-access-key");
  assert.equal(await page.evaluate(() => localStorage.getItem("northstar_clickup_access_key_session")), null);
  await page.locator("#clickupSearch").fill("Mock Completed");
  assert.match(await page.locator("#clickupTaskRows").innerText(), /Mock Completed Task/);
  await page.locator("#clickupStatusFilter").selectOption("active");
  assert.doesNotMatch(await page.locator("#clickupTaskRows").innerText(), /Mock Completed Task/);
  await page.locator("#clickupDisconnect").click();
  assert.equal(await page.evaluate(() => sessionStorage.getItem("northstar_clickup_access_key_session")), null);
  assert.match(await page.locator("#clickupTaskRows").innerText(), /Connect to ClickUp/);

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
  await page.waitForTimeout(250);
  const taskSubmitDiagnostics = await page.evaluate(() => ({ valid: document.getElementById("recordForm").checkValidity(), invalid: [...document.querySelectorAll("#recordForm :invalid")].map(el => ({ name: el.name, value: el.value, type: el.type, message: el.validationMessage })), toast: document.getElementById("toast").innerText, modalOpen: document.getElementById("modalBack").classList.contains("open"), taskCount: JSON.parse(localStorage.getItem("northstar-command-center-v1") || "{}").tasks?.length || 0 }));
  assert.equal(await page.locator("#modalBack").evaluate(el => el.classList.contains("open")), false, "task save did not close modal: " + JSON.stringify(taskSubmitDiagnostics) + " · page errors: " + pageErrors.join(" | "));
  await page.locator("#page-today").waitFor({ state: "visible" });
  assert.match(await page.locator("#taskList").innerText(), /E2E smoke task/);

  // ALI planning additions: RIGHT NOW / NEXT, rolling plan, timetable and follow-ups.
  const plannerTaskId = await page.evaluate(() => JSON.parse(localStorage.getItem("northstar-command-center-v1") || "{}").tasks.find(t => t.title === "E2E smoke task")?.id);
  assert.ok(plannerTaskId, "new task was not persisted for planning");
  await page.locator('#nav button[data-page="weekplan"]').click();
  await page.locator("#weekTaskSelect").selectOption(plannerTaskId);
  await page.locator("#weekDateSelect").selectOption({ index: 0 });
  await page.locator("#weekAssign").click();
  await page.locator("#weekDays").getByText("E2E smoke task", { exact: true }).waitFor();
  let plannerState = await page.evaluate(() => JSON.parse(localStorage.getItem("northstar-command-center-v1") || "{}"));
  assert.equal(plannerState.weekPlan.length, 1, "task was not assigned to the rolling week");
  assert.equal(plannerState.weekPlan[0].taskId, plannerTaskId, "weekly plan did not reference the existing task ID");
  assert.equal(plannerState.tasks.filter(t => t.title === "E2E smoke task").length, 1, "weekly plan duplicated the task record");
  await page.locator('#weekDays input[data-plan-done="' + plannerTaskId + '"]').check();
  plannerState = await page.evaluate(() => JSON.parse(localStorage.getItem("northstar-command-center-v1") || "{}"));
  assert.equal(plannerState.tasks.find(t => t.id === plannerTaskId).done, true, "weekly plan checkbox did not update the original task");

  await page.locator('#nav button[data-page="timetable"]').click();
  assert.match(await page.locator("#timeNowNext").innerText(), /RIGHT NOW|NEXT UP/);
  await page.locator('#timeBlocks [data-cycle="ali-tb-1"]').click();
  plannerState = await page.evaluate(() => JSON.parse(localStorage.getItem("northstar-command-center-v1") || "{}"));
  assert.ok(Object.values(plannerState.timetableLog || {}).some(day => day["ali-tb-1"] === "completed"), "timetable completion was not logged");
  await page.locator("#blockLabel").fill("E2E short focus block");
  await page.locator("#blockStart").fill("18:00");
  await page.locator("#blockEnd").fill("18:10");
  await page.locator("#blockAdd").click();
  plannerState = await page.evaluate(() => JSON.parse(localStorage.getItem("northstar-command-center-v1") || "{}"));
  assert.ok(plannerState.timetable.some(b => b.label === "E2E short focus block"), "valid timetable block was not added");
  const timetableCount = plannerState.timetable.length;
  await page.locator("#blockLabel").fill("E2E overlapping block");
  await page.locator("#blockStart").fill("07:15");
  await page.locator("#blockEnd").fill("07:45");
  await page.locator("#blockAdd").click();
  plannerState = await page.evaluate(() => JSON.parse(localStorage.getItem("northstar-command-center-v1") || "{}"));
  assert.equal(plannerState.timetable.length, timetableCount, "overlapping timetable block was incorrectly saved");

  await page.locator('#nav button[data-page="followups"]').click();
  await page.locator("#followTitle").fill("E2E test follow-up");
  await page.locator("#followPerson").fill("QA fixture");
  await page.locator("#followAmount").fill("5000");
  await page.locator("#followAdd").click();
  await page.locator("#followList").getByText("E2E test follow-up", { exact: true }).waitFor();
  plannerState = await page.evaluate(() => JSON.parse(localStorage.getItem("northstar-command-center-v1") || "{}"));
  assert.equal(plannerState.followUps.length, 1, "follow-up was not persisted");
  await page.locator('#followList [data-follow-status]').selectOption("Resolved");
  plannerState = await page.evaluate(() => JSON.parse(localStorage.getItem("northstar-command-center-v1") || "{}"));
  assert.equal(plannerState.followUps[0].status, "Resolved", "follow-up status was not saved");

  // Multi-image job post reader OCRs several images and skips byte-identical duplicates.
  await page.locator('#nav button[data-page="career"]').click();
  await page.locator("#combinedDocumentMode").selectOption("job");
  await page.locator("#combinedDocumentFiles").setInputFiles([
    { name: "job-post-a.png", mimeType: "image/png", buffer: Buffer.from("same-image-fixture") },
    { name: "job-post-copy.jpg", mimeType: "image/jpeg", buffer: Buffer.from("same-image-fixture") },
    { name: "job-post-second.png", mimeType: "image/png", buffer: Buffer.from("different-image-fixture") }
  ]);
  await page.locator("#scanCombinedDocuments").click();
  await page.locator("#combinedDocumentStatus").filter({ hasText: "Processed 3 file(s): 2 job image(s), 0 PF/document file(s)." }).waitFor();
  assert.equal(await page.locator("#jobRows tr").count(), 2, "job image reader did not add two unique job posts");
  assert.match(await page.locator("#jobRows").innerText(), /Customer Support Representative/);
  assert.match(await page.locator("#jobRows").innerText(), /Office Assistant/);
  assert.match(await page.locator("#jobRows").innerText(), /hiring@example.com/);
  assert.match(await page.locator("#jobImageResults").evaluate(el => el.textContent), /duplicate image in this batch/);
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem("northstar-command-center-v1")).jobs.length), 2);
  // Urdu government vacancy tables should create one job per detected role.
  await page.locator("#combinedDocumentFiles").setInputFiles([
    { name: "ogra-urdu-poster.png", mimeType: "image/png", buffer: Buffer.from("urdu-poster-fixture") }
  ]);
  await page.locator("#scanCombinedDocuments").click();
  await page.locator("#combinedDocumentStatus").filter({ hasText: "Processed 1 file(s): 1 job image(s), 0 PF/document file(s)." }).waitFor();
  assert.match(await page.locator("#jobRows").innerText(), /Senior Assistant/);
  assert.match(await page.locator("#jobRows").innerText(), /Assistant \(Urdu post/);
  assert.match(await page.locator("#jobRows").innerText(), /Driver/);
  assert.match(await page.locator("#jobRows").innerText(), /Office Attendant/);
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem("northstar-command-center-v1")).jobs.length), 6);
  // Designed poster with split headline and section headings should be parsed as one role.
  await page.locator("#combinedDocumentFiles").setInputFiles([
    { name: "express-messy-poster.png", mimeType: "image/png", buffer: Buffer.from("messy-poster-fixture") }
  ]);
  await page.locator("#scanCombinedDocuments").click();
  await page.locator("#combinedDocumentStatus").filter({ hasText: "Processed 1 file(s): 1 job image(s), 0 PF/document file(s)." }).waitFor();
  const messyJobs = await page.evaluate(() => JSON.parse(localStorage.getItem("northstar-command-center-v1")).jobs);
  const messyJob = messyJobs.find(job => job.sourceImage === "express-messy-poster.png");
  assert.match(messyJob.role, /Digital Content Producer & Strategist/);
  assert.equal(messyJob.company, "EXPRESS NEWS");
  assert.match(messyJob.responsibilities, /content calendar/);
  assert.match(messyJob.requiredSkills, /scriptwriting skills/);
  assert.equal(messyJob.location, "Karachi");
  // Course linkage and the Supervisor's manual priority override stay in the same persisted workspace.
  await page.locator('#nav button[data-page="learning"]').click();
  const addCourseButton = page.locator('#page-learning [data-add="course"]');
  await addCourseButton.click();
  assert.equal(await page.locator('#modalBack').getAttribute('aria-hidden'), 'false');
  assert.equal(await page.locator('#modalFields [name="name"]').evaluate(el => el === document.activeElement), true, 'modal did not place initial focus in the first form field');
  await page.locator('#modalClose').focus();
  await page.keyboard.press('Shift+Tab');
  assert.equal(await page.locator('#recordForm button[type="submit"]').evaluate(el => el === document.activeElement), true, 'modal did not wrap Shift+Tab from the first control to the last control');
  await page.keyboard.press('Tab');
  assert.equal(await page.locator('#modalClose').evaluate(el => el === document.activeElement), true, 'modal did not wrap Tab from the last control to the first control');
  await page.keyboard.press('Escape');
  await page.locator('#modalBack').waitFor({ state: 'hidden' });
  assert.equal(await addCourseButton.evaluate(el => el === document.activeElement), true, 'modal did not restore focus to its trigger');
  await addCourseButton.click();
  await page.locator('#modalFields [name="name"]').fill("E2E Course");
  await page.locator('#modalFields [name="category"]').selectOption({ label: "Technology" });
  await page.locator('#modalFields [name="status"]').selectOption({ label: "In progress" });
  await page.locator('#modalFields [name="progress"]').fill("20");
  await page.locator('#modalFields [name="totalLessons"]').fill("5");
  await page.locator('#modalFields [name="completedLessons"]').fill("1");
  await page.locator('#recordForm button[type="submit"]').click();
  await page.locator("#modalBack").waitFor({ state: "hidden" });

  // Course Resource Hub supports linked notes, direct URLs, local files, edit and delete.
  await page.locator('#courseResourceCourse').selectOption({ label: "E2E Course" });
  await page.locator('#courseResourceTitle').fill("E2E syllabus");
  await page.locator('#courseResourceType').selectOption({ label: "PDF / Syllabus" });
  await page.locator('#courseResourceUrl').fill("https://example.com/e2e-syllabus.pdf");
  await page.locator('#courseResourceNotes').fill("## Week 1\\n- Introduction");
  await page.locator('#courseResourceFile').setInputFiles({
    name: "E2E syllabus.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("%PDF-1.4\\n% Northstar synthetic fixture\\n%%EOF")
  });
  await page.locator("#courseResourceSave").click();
  await page.locator('#courseResourceList').getByText("E2E syllabus", { exact: true }).waitFor();
  assert.equal(await page.locator('#courseResourceList [data-download-course-resource]').count(), 1);
  await page.locator('#courseResourceList [data-edit-course-resource]').click();
  await page.locator('#courseResourceTitle').fill("E2E syllabus updated");
  await page.locator("#courseResourceSave").click();
  await page.locator('#courseResourceList').getByText("E2E syllabus updated", { exact: true }).waitFor();
  page.once("dialog", dialog => dialog.accept());
  await page.locator('#courseResourceList [data-delete-course-resource]').click();
  await page.locator('#courseResourceList').getByText("No resources saved for this course yet.").waitFor();

  await page.locator('#nav button[data-page="today"]').click();
  await page.locator('#taskList [data-edit="task"]').first().click();
  await page.locator('#modalFields [name="courseId"]').selectOption({ label: "E2E Course" });
  await page.locator('#recordForm button[type="submit"]').click();
  await page.locator("#modalBack").waitFor({ state: "hidden" });
  await page.locator('#nav button[data-page="admin"]').click();
  assert.match(await page.locator("#supervisorPriorityMatrix").innerText(), /Course: E2E Course/);
  const override = page.locator('#supervisorPriorityMatrix [data-priority-override]').first();
  await override.selectOption("90");
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem("northstar-command-center-v1")).priorityOverrides[
    document.querySelector("[data-priority-override]")?.dataset.priorityOverride
  ]), "90");

  // Discipline check-ins link across task, course and project; system log records CRUD.
  assert.notEqual(await page.locator("#disciplineDate").inputValue(), "");
  await page.locator("#disciplineMetric").selectOption("Learning");
  await page.locator("#disciplineScore").fill("85");
  await page.locator("#disciplineTask").selectOption({ label: "E2E Linked Project Task" });
  await page.locator("#disciplineCourse").selectOption({ label: "E2E Course" });
  await page.locator("#disciplineProject").selectOption({ label: "E2E Project Workspace" });
  await page.locator("#disciplineNote").fill("Synthetic E2E discipline entry");
  await page.locator("#disciplineSave").click();
  await page.locator("#disciplineList").getByText("Learning · 85/100", { exact: true }).waitFor();
  assert.match(await page.locator("#disciplineList").innerText(), /E2E Linked Project Task/);
  assert.match(await page.locator("#disciplineList").innerText(), /E2E Course/);
  assert.match(await page.locator("#disciplineList").innerText(), /E2E Project Workspace/);
  assert.match(await page.locator("#systemLogList").innerText(), /Created task/);
  assert.match(await page.locator("#systemLogList").innerText(), /Created course/);
  assert.match(await page.locator("#systemLogList").innerText(), /Created project/);
  assert.match(await page.locator("#systemLogList").innerText(), /Created discipline check-in/);
  await page.locator('#nav button[data-page="today"]').click();
  assert.match(await page.locator("#taskList .listrow").filter({ hasText: "E2E Linked Project Task" }).innerText(), /1 discipline check-in/);
  await page.locator('#nav button[data-page="learning"]').click();
  assert.match(await page.locator("#projectCards").innerText(), /E2E Project Workspace/);
  assert.match(await page.locator(".learning-course-card").filter({ hasText: "E2E Course" }).innerText(), /1 discipline check-in/);
  await page.locator('#nav button[data-page="projects"]').click();
  assert.match(await page.locator("#projectCards").innerText(), /1 discipline check-in/);
  await page.locator('#nav button[data-page="admin"]').click();
  await page.locator("#disciplineList [data-edit-discipline]").first().click();
  await page.locator("#disciplineScore").fill("90");
  await page.locator("#disciplineSave").click();
  await page.locator("#disciplineList").getByText("Learning · 90/100", { exact: true }).waitFor();
  page.once("dialog", dialog => dialog.accept());
  await page.locator("#disciplineList [data-delete-discipline]").first().click();
  await page.locator("#disciplineList").getByText("No check-ins yet.", { exact: false }).waitFor();
  assert.match(await page.locator("#systemLogList").innerText(), /Deleted discipline check-in/);

  await page.locator('#nav button[data-page="today"]').click();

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

  // Projects 2.0: create a project, link a task, upload a real local file and download it again.
  await page.locator('#nav button[data-page="projects"]').click();
  await page.locator('#page-projects [data-add="project"]').click();
  await page.locator('#modalFields [name="name"]').fill("E2E Project Workspace");
  await page.locator('#modalFields [name="status"]').selectOption({ label: "In progress" });
  await page.locator('#modalFields [name="progress"]').fill("0");
  await page.locator('#modalFields [name="outcome"]').fill("Verify integrated project workflows");
  await page.locator('#modalFields [name="nextAction"]').fill("Complete project smoke checks");
  await page.locator('#recordForm button[type="submit"]').click();
  await page.locator("#modalBack").waitFor({ state: "hidden" });
  assert.match(await page.locator("#projectWorkspace").innerText(), /E2E Project Workspace/);

  await page.locator('#projectWorkspace [data-add-project-task]').first().click();
  await page.locator('#modalFields [name="title"]').fill("E2E Linked Project Task");
  await page.locator('#modalFields [name="category"]').selectOption({ label: "Quick Win" });
  await page.locator('#modalFields [name="priority"]').selectOption({ label: "High" });
  await page.locator('#modalFields [name="nextAction"]').fill("Verify project-task relationship");
  assert.equal(await page.locator('#modalFields [name="projectId"]').inputValue(), await page.locator('#projectWorkspace [data-add-project-task]').first().getAttribute("data-add-project-task"));
  await page.locator('#recordForm button[type="submit"]').click();
  await page.locator("#modalBack").waitFor({ state: "hidden" });
  assert.match(await page.locator("#projectWorkspace").innerText(), /E2E Linked Project Task/);

  const projectUpload = page.locator('#projectWorkspace [data-project-upload]').first();
  await projectUpload.setInputFiles({ name: "northstar-project-e2e.txt", mimeType: "text/plain", buffer: Buffer.from("Northstar project binary round-trip fixture.") });
  await page.locator("#projectWorkspace").getByText("northstar-project-e2e", { exact: true }).waitFor();
  const projectDownloadPromise = page.waitForEvent("download");
  await page.locator('#projectWorkspace [data-project-download]').first().click();
  const projectDownload = await projectDownloadPromise;
  assert.equal(projectDownload.suggestedFilename(), "northstar-project-e2e.txt");
  assert.equal(readFileSync(await projectDownload.path(), "utf8"), "Northstar project binary round-trip fixture.");

  // Money Control 2.0: savings target/contribution and emergency-fund persistence.
  await page.locator('#nav button[data-page="money"]').click();
  await page.locator("#monthlySavingsTarget").fill("1000");
  await page.locator("#saveMonthlySavingsTarget").click();
  assert.equal(await page.locator("#monthlySavingsTarget").inputValue(), "1000");
  await page.locator("#monthlySavingsContribution").fill("250");
  await page.locator("#addMonthlySavingsContribution").click();
  assert.match(await page.locator("#monthlySavingsActual").innerText(), /250/);
  await page.locator("#emergencyFundTarget").fill("5000");
  await page.locator("#emergencyFundBalance").fill("1500");
  await page.locator("#saveEmergencyFund").click();
  assert.match(await page.locator("#emergencyFundCurrent").innerText(), /1,?500/);

  // Bank-alert parser must create a review item, not a ledger transaction, until explicit approval.
  const bankAlertFixture = "Bank alert: PKR 1,250 debited to TEST SHOP on 08/11/2026. Reference: ABCDEFGH1234";
  await page.locator("#bankAlertText").fill(bankAlertFixture);
  await page.locator("#parseBankAlert").click();
  await page.getByText("Pending review created. This has NOT been added to your ledger.", { exact: true }).waitFor();
  assert.doesNotMatch(await page.locator("#moneyRows").innerText(), /Bank transfer debit/);
  page.once("dialog", dialog => dialog.accept());
  await page.locator("#bankAlertReviewList [data-approve-bank-alert]").first().click();
  await page.getByText("Bank transfer debit", { exact: false }).waitFor();
  assert.match(await page.locator("#moneyRows").innerText(), /Bank transfer debit/);
  assert.match(await page.locator("#moneySafe").innerText(), /1,?250/);
  await page.locator("#bankAlertText").fill(bankAlertFixture);
  await page.locator("#parseBankAlert").click();
  await page.getByText("Possible duplicate found in the ledger. No review item was added.", { exact: true }).waitFor();

  // PDF statement reader: deterministic local PDF.js fixture verifies text extraction and saved review metadata.
  await page.locator("#pfStatementFile").setInputFiles({
    name: "northstar-pf-e2e.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4 Northstar test fixture")
  });
  await page.locator("#uploadPfStatement").click();
  await page.waitForFunction(() => /PDF text scanned locally/.test(document.querySelector("#pfStatementStatus")?.innerText || ""));
  assert.match(await page.locator("#pfStatementStatus").innerText(), /employeeContribution = 5000/);
  assert.match(await page.locator("#pfStatementStatus").innerText(), /employerContribution = 2000/);

  // XLSX statement reader: deterministic SheetJS fixture verifies workbook-to-CSV extraction.
  await page.locator("#pfStatementFile").setInputFiles({
    name: "northstar-pf-e2e.xlsx", mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", buffer: Buffer.from("Northstar XLSX fixture")
  });
  await page.locator("#uploadPfStatement").click();
  await page.waitForFunction(() => /Excel workbook scanned locally/.test(document.querySelector("#pfStatementStatus")?.innerText || ""));
  assert.match(await page.locator("#pfStatementStatus").innerText(), /employeeContribution = 5000/);
  assert.match(await page.locator("#pfStatementStatus").innerText(), /employerContribution = 2000/);

  // PF reader accepts a reconciled synthetic JSON fixture, creates a portfolio record, and blocks re-upload.
  const pfFixture = {
    type: "northstar_pf_investment_record",
    record: {
      fundName: "Meezan Cash Fund", fundType: "Money Market", assetAllocation: "Money Market",
      statementDate: "2026-11-09", openingUnitBalance: 100, closingUnitBalance: 120,
      closingNav: 10.5, closingInvestmentValue: 1260, totalPurchases: 200, totalWithdrawals: 0,
      transactions: [
        { date: "2026-10-01", amount: 50, units: 5, nav: 10, unitBalanceAfter: 105 },
        { date: "2026-10-02", amount: 50, units: 5, nav: 10, unitBalanceAfter: 110 },
        { date: "2026-10-03", amount: 50, units: 5, nav: 10, unitBalanceAfter: 115 },
        { date: "2026-10-04", amount: 50, units: 5, nav: 10, unitBalanceAfter: 120 }
      ]
    }
  };
  const pfFile = { name: "northstar-pf-e2e.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(pfFixture)) };
  await page.locator("#pfStatementFile").setInputFiles(pfFile);
  await page.locator("#uploadPfStatement").click();
  await page.getByText("Added to Investment & Provident Fund Portfolio.", { exact: false }).waitFor();
  assert.match(await page.locator("#pfInvestmentList").innerText(), /Meezan Cash Fund/);
  assert.match(await page.locator("#pfInvestmentList").innerText(), /2026-11-09/);
  await page.locator("#pfStatementFile").setInputFiles(pfFile);
  await page.locator("#uploadPfStatement").click();
  await page.getByText("Duplicate upload blocked.", { exact: false }).waitFor();

  // Workspace records remain available after a reload.
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.locator("#page-overview").waitFor({ state: "visible" });
  await page.locator('#nav button[data-page="weekplan"]').click();
  assert.match(await page.locator("#weekDays").innerText(), /E2E smoke task/);
  await page.locator('#nav button[data-page="followups"]').click();
  assert.match(await page.locator("#followList").innerText(), /E2E test follow-up/);
  await page.locator('#nav button[data-page="timetable"]').click();
  assert.match(await page.locator("#timeBlocks").innerText(), /E2E short focus block/);
  await page.locator('#nav button[data-page="projects"]').click();
  assert.match(await page.locator("#projectWorkspace").innerText(), /E2E Project Workspace/);
  assert.match(await page.locator("#projectWorkspace").innerText(), /E2E Linked Project Task/);
  await page.locator('#nav button[data-page="money"]').click();
  assert.equal(await page.locator("#monthlySavingsTarget").inputValue(), "1000");
  assert.match(await page.locator("#pfInvestmentList").innerText(), /Meezan Cash Fund/);

  // Full poster analyzer sends the image to the vision endpoint and exposes missing text for review.
  await page.locator('#nav button[data-page="career"]').click();
  const tinyPng = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/Fz8AAAAASUVORK5CYII=", "base64");
  await page.locator("#posterFiles").setInputFiles({ name: "express-news-poster.png", mimeType: "image/png", buffer: tinyPng });
  await page.locator("#posterExtraText").fill("Additional poster note: apply by email with CV.");
  await page.locator("#analyzeFullPosters").click();
  await page.getByText("Analysis complete: 1 role(s) found.", { exact: true }).waitFor();
  assert.match(await page.locator("#posterAnalysisResults").innerText(), /Digital Content Producer/);
  assert.match(await page.locator("#posterAnalysisResults").innerText(), /careers@expressnews.example/);
  assert.match(await page.locator("#posterAnalysisResults").innerText(), /Small footer text needs manual review/);
  await page.locator('#posterAnalysisResults [data-poster-field="email"]').fill("careers@expressnews.example");
  await page.locator("#savePosterJobs").click();
  await page.getByText("Added 1 reviewed job(s). No application was submitted.").waitFor();
  assert.match(await page.locator("#jobRows").innerText(), /Digital Content Producer/);

  // Career pipeline preserves the fuller ALI application metadata.
  await page.locator('[data-add="job"]').click();
  await page.locator('#modalFields [name="role"]').fill("E2E Career Analyst");
  await page.locator('#modalFields [name="company"]').fill("E2E Employer");
  await page.locator('#modalFields [name="salary"]').fill("PKR 75,000");
  await page.locator('#modalFields [name="location"]').fill("Karachi");
  await page.locator('#modalFields [name="jobType"]').fill("Full-time");
  await page.locator('#modalFields [name="workSetting"]').fill("Hybrid");
  await page.locator('#modalFields [name="dateApplied"]').fill("2026-11-10");
  await page.locator('#modalFields [name="interviewDate"]').fill("2026-11-20");
  await page.locator('#modalFields [name="followUpDate"]').fill("2026-11-22");
  await page.locator('#modalFields [name="stage"]').selectOption("Interview");
  await page.locator('#modalFields [name="result"]').selectOption("Pending");
  await page.locator('#recordForm button[type="submit"]').click();
  const careerSaved = await page.evaluate(() => JSON.parse(localStorage.getItem("northstar-command-center-v1") || "{}").jobs.find(j => j.role === "E2E Career Analyst"));
  assert.equal(careerSaved.salary, "PKR 75,000");
  assert.equal(careerSaved.location, "Karachi");
  assert.equal(careerSaved.stage, "Interview");
  assert.equal(careerSaved.dateApplied, "2026-11-10");
  assert.match(await page.locator("#jobRows").innerText(), /Follow-up: 2026-11-22/);

import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { chromium } from "playwright";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const planningModule = readFileSync(new URL("../ali-planning.js", import.meta.url), "utf8");
const aliImportModule = readFileSync(new URL("../ali-import.js", import.meta.url), "utf8");
const server = createServer((req, res) => {
  if (req.url === "/healthz") { res.writeHead(200); res.end("ok"); return; }
  if (req.url === "/ali-planning.js") { res.writeHead(200, { "content-type": "application/javascript; charset=utf-8", "cache-control": "no-store" }); res.end(planningModule); return; }
  if (req.url === "/ali-import.js") { res.writeHead(200, { "content-type": "application/javascript; charset=utf-8", "cache-control": "no-store" }); res.end(aliImportModule); return; }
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
page.on("pageerror", error => pageErrors.push(error.stack || error.message));
page.on("requestfailed", request => requestFailures.push(request.url() + " — " + (request.failure()?.errorText || "request failed")));
await page.route("https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js", route => route.fulfill({
  status: 200, contentType: "application/javascript", body: `window.XLSX = {
    read: () => ({ SheetNames: ["PF Statement"], Sheets: { "PF Statement": {} } }),
    utils: { sheet_to_csv: () => "Employee contribution PKR 5,000\\nEmployer contribution PKR 2,000\\nClosing balance PKR 7,000" }
  };`
}));
await page.route("https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js", route => route.fulfill({
  status: 200, contentType: "application/javascript",
  body: `window.Tesseract = { recognize: async file => ({ data: { text: file.name.includes("messy") ? "EXPRESS NEWS\\nWE\\u0027RE HIRING!\\nDigital Content\\nProducer\\n& Strategist\\nWe are looking for a creative, news-savvy professional to develop digital content strategies.\\nKey Responsibilities\\nDevelop a digital content strategy and content calendar for social media platforms.\\nIdentify trending news topics and develop strong storytelling angles.\\nRequired Skills & Experience\\nExperience in digital content production, journalism, or social media storytelling.\\nStrong news sense and scriptwriting skills, particularly in Urdu.\\nLocation: Karachi" : file.name.includes("urdu") ? "آئل اینڈ گیس ریگولیٹری اتھارٹی\\nسینئر اسسٹنٹ (S-4) 02 آسامیاں\\nاسسٹنٹ (S-3) 02 آسامیاں\\nڈرائیور (S-2) 01 آسامی\\nآفس اٹینڈنٹ (S-1) 01 آسامی\\nزیادہ سے زیادہ عمر 35 سال\\nدرخواستیں جمع کرانے کی آخری تاریخ 08-11-2026\\nwww.ogra.org.pk" : file.name.includes("second") ? "Position: Office Assistant\\nCompany: Example Services\\nEmail: careers@example.org\\nPhone: +92 300 1234567\\nApply: https://example.org/jobs/office\\nDeadline: 2026-12-20" : "Position: Customer Support Representative\\nCompany: Northstar Support Ltd\\nEmail: hiring@example.com\\nPhone: +92 321 1234567\\nApply: https://example.com/jobs/csr\\nDeadline: 2026-12-15" } }) };`
}));
await page.route("https://cdnjs.cloudflare.com/ajax/libs/pdf.js/**", route => route.fulfill({
  status: 200, contentType: "application/javascript", body: `window.pdfjsLib = {
    GlobalWorkerOptions: {},
    getDocument: () => ({ promise: Promise.resolve({
      numPages: 1,
      getPage: async () => ({ getTextContent: async () => ({ items: [
        { str: "Employee contribution PKR 5,000" },
        { str: "Employer contribution PKR 2,000" },
        { str: "Closing balance PKR 7,000" }
      ] }) })
    }) })
  };`
}));
await page.route("**/api/command-center", async route => {
  const suppliedKey = route.request().headers()["x-command-center-key"];
  if (suppliedKey !== "test-access-key") {
    await route.fulfill({ status: 401, json: { ok: false, error: "Access key not accepted." } });
    return;
  }
  const now = Date.now();
  await route.fulfill({ json: {
    ok: true, mode: "read-only", updatedAt: new Date(now).toISOString(),
    lists: {
      today: { id: "today", name: "01 — TODAY", tasks: [
        { id: "mock-1", name: "Mock ClickUp Task", status: { status: "to do" }, priority: { priority: "high" }, due_date: String(now + 86400000), markdown_description: "Mock ClickUp task details retained.", custom_fields: [{ name: "Next Action", type: "short_text", value: "Confirm source record" }] }
      ] },
      week: { id: "week", name: "02 — THIS WEEK", tasks: [] },
      waiting: { id: "waiting", name: "03 — WAITING FOR SOMEONE", tasks: [] },
      completed: { id: "completed", name: "04 — COMPLETED", tasks: [
        { id: "mock-2", name: "Mock Completed Task", status: { status: "closed" }, priority: null }
      ] },
      later: { id: "later", name: "05 — LATER", tasks: [] },
      money: { id: "money", name: "06 — MONEY CONTROL", tasks: [] },
      career: { id: "career", name: "07 — CAREER COMMAND CENTER", tasks: [] }
    }
  } });
});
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
  if (postBody.action === "poster") {
    assert.equal(postBody.posterImage.mimeType, "image/jpeg");
    assert.ok(postBody.posterImage.data.length > 20);
    await route.fulfill({ json: { ok: true, model: "test-model", opportunities: [{ opportunity_type: "Job", designation: "Digital Content Producer", company: "Express News", email: "careers@expressnews.example", phone: "+92 300 1112233", application_link: "https://expressnews.example/jobs", deadline: "2026-12-01", vacancies: "2", max_age: "35", experience_years: "2", education: "Bachelor preferred", location: "Karachi", salary: "Not mentioned", responsibilities: "Create digital content", required_skills: "Urdu scriptwriting", other_details: "Apply by email with CV", unrecognized_text: "Small footer text needs manual review", field_confidence: { role: 0.98, company: 0.98, email: 0.92, phone: 0.9, application_link: 0.94, deadline: 0.85, education: 0.7, experience_years: 0.65, location: 0.9, salary: 0 } }] } });
    return;
  }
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
  // ALI migration: preview, import, and preservation of the original snapshot.
  await page.locator('button[data-page="data"]').click();
  await page.locator("#aliImportCard").waitFor({ state: "visible" });
  // Exact legacy starter timetable must be skipped unless the user explicitly opts into starter records.
  const starterTimetable = [
    ["03:00","03:30","Wake up + refresh"],["03:30","04:00","Tahajjud + morning preparation"],["04:00","06:30","Deep Work — today’s highest priority"],
    ["06:30","07:00","Fajr + breakfast + bath"],["07:00","07:30","Qur’an / Tafseer audio"],["07:30","08:00","Daily Quran & Arabic QA lesson / revision"],
    ["08:00","12:30","Office work"],["12:30","13:00","Zuhr + lunch"],["13:00","15:30","Office work"],
    ["15:30","16:15","Travel home"],["16:15","18:00","House tasks + rest + Asr"],["18:15","19:00","Maghrib + exercise"],
    ["19:00","21:00","Current priority / Huvard / career docs / growth project"],["21:00","03:00","Sleep"]
  ];
  await page.locator("#aliImportJson").fill(JSON.stringify({ timetable: starterTimetable.map((x,i) => ({id:"tb"+i,start:x[0],end:x[1],label:x[2]})) }));
  await page.locator("#aliPreviewButton").click();
  const starterPreview = await page.locator("#aliImportPreview").innerText();
  assert.match(starterPreview, /starter categories skipped by default: timetable/i);
  assert.match(starterPreview, /Timetable blocks\s*0/i);

  const aliFixture = {
    theme: "dark",
    localTasks: [{ id: "ali-fixture-task", text: "ALI imported task", priority: "high" }],
    money: { income: 20000, expenses: [{ id: "ali-exp-1", title: "ALI course fee", amount: 1000 }], receivables: [{ id: "ali-rec-1", person: "Test contact", reason: "Project payment", amount: 5000, status: "pending" }], payables: [] },
    waiting: [{ id: "ali-wait-1", person: "Test contact", expected: "Project payment update", amount: 5000, nextFollowup: "2026-11-20", status: "waiting" }],
    scholarships: [{ id: "ali-sch-1", name: "Test undergraduate scholarship", deadline: "2027-01-01", status: "queued", notes: "Fixture" }],
    career: [{ id: "ali-career-1", position: "Junior Admin", company: "Test Employer", stage: "researching", notes: "Fixture" }],
    learning: { lessons: [{ id: "QA-01", title: "Excel basics", status: "in_progress", dateCompleted: null }] },
    growth: { title: "ALI portfolio project", steps: [{ id: "ali-growth-1", text: "Create one portfolio sample", done: false }] },
    timetable: [{ id: "tb-fixture", start: "09:00", end: "09:30", label: "ALI study block" }],
    dailyLog: { "2026-11-15": { blocks: { "tb-fixture": "completed" }, checkin: true } },
    archive: [{ id: "ali-archive-1", title: "Old completed item", category: "TASK", date: "2026-11-10" }],
    weeklyPlan: { oldChecklist: true }
  };
  await page.locator("#aliImportJson").fill(JSON.stringify(aliFixture));
  await page.locator("#aliPreviewButton").click();
  assert.match(await page.locator("#aliImportPreview").innerText(), /Ready to import/);
  page.once("dialog", dialog => dialog.accept());
  await page.locator("#aliImportButton").click();
  const aliImported = await page.evaluate(() => JSON.parse(localStorage.getItem("northstar-command-center-v1") || "{}"));
  assert.equal(aliImported.tasks.filter(t => t.title === "ALI imported task").length, 1);
  assert.ok(aliImported.transactions.some(t => t.title === "ALI historical income total (aggregate)"));
  assert.ok(aliImported.jobs.some(j => j.role === "Junior Admin"));
  assert.ok(aliImported.scholarships.some(x => x.name === "Test undergraduate scholarship"));
  assert.ok(aliImported.courses.some(x => x.name === "QA Learning Roadmap (ALI)"));
  assert.ok(aliImported.projects.some(x => x.name === "ALI portfolio project"));
  assert.ok(aliImported.followUps.some(x => x.title === "Project payment update"));
  assert.equal(aliImported.timetable[0].label, "ALI study block");
  assert.equal(Object.values(aliImported.timetableLog["2026-11-15"] || {})[0], "completed");
  assert.equal(aliImported.aliImportedData.weeklyPlan.oldChecklist, true, "legacy weekly plan was not retained in source snapshot");
  assert.ok(aliImported.aliImportMeta.fingerprint, "import fingerprint was not retained");
  await page.evaluate(() => localStorage.removeItem("northstar-command-center-v1"));
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.locator("#page-overview").waitFor({ state: "visible" });
  assert.match(await page.title(), /Northstar/i);

  // The ClickUp module is loaded as an additive external script after the base SPA.
  await page.locator('#nav button[data-page="clickup"]').waitFor({ state: "attached" });

  // All primary navigation destinations open and set the expected active page.
  const navPages = await page.locator("#nav button[data-page]").evaluateAll(nodes => nodes.map(n => n.dataset.page));
  assert.equal(navPages.length, 14);
  assert.ok(navPages.includes("admin"), "Admin / Supervisor view is missing");
  for (const name of navPages) {
    await page.locator('#nav button[data-page="' + name + '"]').click();
    await page.locator("#page-" + name).waitFor({ state: "visible" });
    assert.equal(await page.locator("#page-" + name).evaluate(el => el.classList.contains("active")), true, "navigation failed: " + name);
  }

  // Unified ClickUp Operations: read-only lists, filters, and tab-scoped key storage.
  await page.locator('#nav button[data-page="clickup"]').click();
  await page.locator("#clickupAccessKey").fill("test-access-key");
  await page.locator("#clickupConnect").click();
  await page.waitForTimeout(750);
  const clickupDiagnostics = await page.evaluate(() => ({ state: document.getElementById("clickupConnectionState")?.innerText, message: document.getElementById("clickupConnectionMessage")?.innerText, total: document.getElementById("clickupTotal")?.innerText, rows: document.getElementById("clickupTaskRows")?.innerText }));
  assert.match(clickupDiagnostics.message || "", /Connected/i, "ClickUp mock connection did not complete: " + JSON.stringify(clickupDiagnostics) + " · page errors: " + pageErrors.join(" | ") + " · request failures: " + requestFailures.join(" | "));
  assert.match(clickupDiagnostics.rows || "", /Mock ClickUp Task/);
  const clickupDetail = page.locator("#clickupTaskRows details").first();
  await clickupDetail.locator("summary").click();
  assert.match(await clickupDetail.innerText(), /Mock ClickUp task details retained/);
  assert.match(await clickupDetail.innerText(), /Next Action/);
  assert.match(await clickupDetail.innerText(), /Confirm source record/);
  assert.equal(await page.locator("#clickupTotal").innerText(), "2");
  assert.equal(await page.locator("#clickupActive").innerText(), "1");
  assert.equal(await page.locator("#clickupListCount").innerText(), "7");
  assert.equal(await page.evaluate(() => sessionStorage.getItem("northstar_clickup_access_key_session")), "test-access-key");
  assert.equal(await page.evaluate(() => localStorage.getItem("northstar_clickup_access_key_session")), null);
  await page.locator("#clickupSearch").fill("Mock Completed");
  assert.match(await page.locator("#clickupTaskRows").innerText(), /Mock Completed Task/);
  await page.locator("#clickupStatusFilter").selectOption("active");
  assert.doesNotMatch(await page.locator("#clickupTaskRows").innerText(), /Mock Completed Task/);
  await page.locator("#clickupDisconnect").click();
  assert.equal(await page.evaluate(() => sessionStorage.getItem("northstar_clickup_access_key_session")), null);
  assert.match(await page.locator("#clickupTaskRows").innerText(), /Connect to ClickUp/);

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
  await page.waitForTimeout(250);
  const taskSubmitDiagnostics = await page.evaluate(() => ({ valid: document.getElementById("recordForm").checkValidity(), invalid: [...document.querySelectorAll("#recordForm :invalid")].map(el => ({ name: el.name, value: el.value, type: el.type, message: el.validationMessage })), toast: document.getElementById("toast").innerText, modalOpen: document.getElementById("modalBack").classList.contains("open"), taskCount: JSON.parse(localStorage.getItem("northstar-command-center-v1") || "{}").tasks?.length || 0 }));
  assert.equal(await page.locator("#modalBack").evaluate(el => el.classList.contains("open")), false, "task save did not close modal: " + JSON.stringify(taskSubmitDiagnostics) + " · page errors: " + pageErrors.join(" | "));
  await page.locator("#page-today").waitFor({ state: "visible" });
  assert.match(await page.locator("#taskList").innerText(), /E2E smoke task/);

  // ALI planning additions: RIGHT NOW / NEXT, rolling plan, timetable and follow-ups.
  const plannerTaskId = await page.evaluate(() => JSON.parse(localStorage.getItem("northstar-command-center-v1") || "{}").tasks.find(t => t.title === "E2E smoke task")?.id);
  assert.ok(plannerTaskId, "new task was not persisted for planning");
  await page.locator('#nav button[data-page="weekplan"]').click();
  await page.locator("#weekTaskSelect").selectOption(plannerTaskId);
  await page.locator("#weekDateSelect").selectOption({ index: 0 });
  await page.locator("#weekAssign").click();
  await page.locator("#weekDays").getByText("E2E smoke task", { exact: true }).waitFor();
  let plannerState = await page.evaluate(() => JSON.parse(localStorage.getItem("northstar-command-center-v1") || "{}"));
  assert.equal(plannerState.weekPlan.length, 1, "task was not assigned to the rolling week");
  assert.equal(plannerState.weekPlan[0].taskId, plannerTaskId, "weekly plan did not reference the existing task ID");
  assert.equal(plannerState.tasks.filter(t => t.title === "E2E smoke task").length, 1, "weekly plan duplicated the task record");
  await page.locator('#weekDays input[data-plan-done="' + plannerTaskId + '"]').check();
  plannerState = await page.evaluate(() => JSON.parse(localStorage.getItem("northstar-command-center-v1") || "{}"));
  assert.equal(plannerState.tasks.find(t => t.id === plannerTaskId).done, true, "weekly plan checkbox did not update the original task");

  await page.locator('#nav button[data-page="timetable"]').click();
  assert.match(await page.locator("#timeNowNext").innerText(), /RIGHT NOW|NEXT UP/);
  await page.locator('#timeBlocks [data-cycle="ali-tb-1"]').click();
  plannerState = await page.evaluate(() => JSON.parse(localStorage.getItem("northstar-command-center-v1") || "{}"));
  assert.ok(Object.values(plannerState.timetableLog || {}).some(day => day["ali-tb-1"] === "completed"), "timetable completion was not logged");
  await page.locator("#blockLabel").fill("E2E short focus block");
  await page.locator("#blockStart").fill("18:00");
  await page.locator("#blockEnd").fill("18:10");
  await page.locator("#blockAdd").click();
  plannerState = await page.evaluate(() => JSON.parse(localStorage.getItem("northstar-command-center-v1") || "{}"));
  assert.ok(plannerState.timetable.some(b => b.label === "E2E short focus block"), "valid timetable block was not added");
  const timetableCount = plannerState.timetable.length;
  await page.locator("#blockLabel").fill("E2E overlapping block");
  await page.locator("#blockStart").fill("07:15");
  await page.locator("#blockEnd").fill("07:45");
  await page.locator("#blockAdd").click();
  plannerState = await page.evaluate(() => JSON.parse(localStorage.getItem("northstar-command-center-v1") || "{}"));
  assert.equal(plannerState.timetable.length, timetableCount, "overlapping timetable block was incorrectly saved");

  await page.locator('#nav button[data-page="followups"]').click();
  await page.locator("#followTitle").fill("E2E test follow-up");
  await page.locator("#followPerson").fill("QA fixture");
  await page.locator("#followAmount").fill("5000");
  await page.locator("#followAdd").click();
  await page.locator("#followList").getByText("E2E test follow-up", { exact: true }).waitFor();
  plannerState = await page.evaluate(() => JSON.parse(localStorage.getItem("northstar-command-center-v1") || "{}"));
  assert.equal(plannerState.followUps.length, 1, "follow-up was not persisted");
  await page.locator('#followList [data-follow-status]').selectOption("Resolved");
  plannerState = await page.evaluate(() => JSON.parse(localStorage.getItem("northstar-command-center-v1") || "{}"));
  assert.equal(plannerState.followUps[0].status, "Resolved", "follow-up status was not saved");

  // Multi-image job post reader OCRs several images and skips byte-identical duplicates.
  await page.locator('#nav button[data-page="career"]').click();
  await page.locator("#combinedDocumentMode").selectOption("job");
  await page.locator("#combinedDocumentFiles").setInputFiles([
    { name: "job-post-a.png", mimeType: "image/png", buffer: Buffer.from("same-image-fixture") },
    { name: "job-post-copy.jpg", mimeType: "image/jpeg", buffer: Buffer.from("same-image-fixture") },
    { name: "job-post-second.png", mimeType: "image/png", buffer: Buffer.from("different-image-fixture") }
  ]);
  await page.locator("#scanCombinedDocuments").click();
  await page.locator("#combinedDocumentStatus").filter({ hasText: "Processed 3 file(s): 2 job image(s), 0 PF/document file(s)." }).waitFor();
  assert.equal(await page.locator("#jobRows tr").count(), 2, "job image reader did not add two unique job posts");
  assert.match(await page.locator("#jobRows").innerText(), /Customer Support Representative/);
  assert.match(await page.locator("#jobRows").innerText(), /Office Assistant/);
  assert.match(await page.locator("#jobRows").innerText(), /hiring@example.com/);
  assert.match(await page.locator("#jobImageResults").evaluate(el => el.textContent), /duplicate image in this batch/);
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem("northstar-command-center-v1")).jobs.length), 2);
  // Urdu government vacancy tables should create one job per detected role.
  await page.locator("#combinedDocumentFiles").setInputFiles([
    { name: "ogra-urdu-poster.png", mimeType: "image/png", buffer: Buffer.from("urdu-poster-fixture") }
  ]);
  await page.locator("#scanCombinedDocuments").click();
  await page.locator("#combinedDocumentStatus").filter({ hasText: "Processed 1 file(s): 1 job image(s), 0 PF/document file(s)." }).waitFor();
  assert.match(await page.locator("#jobRows").innerText(), /Senior Assistant/);
  assert.match(await page.locator("#jobRows").innerText(), /Assistant \(Urdu post/);
  assert.match(await page.locator("#jobRows").innerText(), /Driver/);
  assert.match(await page.locator("#jobRows").innerText(), /Office Attendant/);
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem("northstar-command-center-v1")).jobs.length), 6);
  // Designed poster with split headline and section headings should be parsed as one role.
  await page.locator("#combinedDocumentFiles").setInputFiles([
    { name: "express-messy-poster.png", mimeType: "image/png", buffer: Buffer.from("messy-poster-fixture") }
  ]);
  await page.locator("#scanCombinedDocuments").click();
  await page.locator("#combinedDocumentStatus").filter({ hasText: "Processed 1 file(s): 1 job image(s), 0 PF/document file(s)." }).waitFor();
  const messyJobs = await page.evaluate(() => JSON.parse(localStorage.getItem("northstar-command-center-v1")).jobs);
  const messyJob = messyJobs.find(job => job.sourceImage === "express-messy-poster.png");
  assert.match(messyJob.role, /Digital Content Producer & Strategist/);
  assert.equal(messyJob.company, "EXPRESS NEWS");
  assert.match(messyJob.responsibilities, /content calendar/);
  assert.match(messyJob.requiredSkills, /scriptwriting skills/);
  assert.equal(messyJob.location, "Karachi");
  // Course linkage and the Supervisor's manual priority override stay in the same persisted workspace.
  await page.locator('#nav button[data-page="learning"]').click();
  const addCourseButton = page.locator('#page-learning [data-add="course"]');
  await addCourseButton.click();
  assert.equal(await page.locator('#modalBack').getAttribute('aria-hidden'), 'false');
  assert.equal(await page.locator('#modalFields [name="name"]').evaluate(el => el === document.activeElement), true, 'modal did not place initial focus in the first form field');
  await page.locator('#modalClose').focus();
  await page.keyboard.press('Shift+Tab');
  assert.equal(await page.locator('#recordForm button[type="submit"]').evaluate(el => el === document.activeElement), true, 'modal did not wrap Shift+Tab from the first control to the last control');
  await page.keyboard.press('Tab');
  assert.equal(await page.locator('#modalClose').evaluate(el => el === document.activeElement), true, 'modal did not wrap Tab from the last control to the first control');
  await page.keyboard.press('Escape');
  await page.locator('#modalBack').waitFor({ state: 'hidden' });
  assert.equal(await addCourseButton.evaluate(el => el === document.activeElement), true, 'modal did not restore focus to its trigger');
  await addCourseButton.click();
  await page.locator('#modalFields [name="name"]').fill("E2E Course");
  await page.locator('#modalFields [name="category"]').selectOption({ label: "Technology" });
  await page.locator('#modalFields [name="status"]').selectOption({ label: "In progress" });
  await page.locator('#modalFields [name="progress"]').fill("20");
  await page.locator('#modalFields [name="totalLessons"]').fill("5");
  await page.locator('#modalFields [name="completedLessons"]').fill("1");
  await page.locator('#recordForm button[type="submit"]').click();
  await page.locator("#modalBack").waitFor({ state: "hidden" });

  // Course Resource Hub supports linked notes, direct URLs, local files, edit and delete.
  await page.locator('#courseResourceCourse').selectOption({ label: "E2E Course" });
  await page.locator('#courseResourceTitle').fill("E2E syllabus");
  await page.locator('#courseResourceType').selectOption({ label: "PDF / Syllabus" });
  await page.locator('#courseResourceUrl').fill("https://example.com/e2e-syllabus.pdf");
  await page.locator('#courseResourceNotes').fill("## Week 1\\n- Introduction");
  await page.locator('#courseResourceFile').setInputFiles({
    name: "E2E syllabus.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("%PDF-1.4\\n% Northstar synthetic fixture\\n%%EOF")
  });
  await page.locator("#courseResourceSave").click();
  await page.locator('#courseResourceList').getByText("E2E syllabus", { exact: true }).waitFor();
  assert.equal(await page.locator('#courseResourceList [data-download-course-resource]').count(), 1);
  await page.locator('#courseResourceList [data-edit-course-resource]').click();
  await page.locator('#courseResourceTitle').fill("E2E syllabus updated");
  await page.locator("#courseResourceSave").click();
  await page.locator('#courseResourceList').getByText("E2E syllabus updated", { exact: true }).waitFor();
  page.once("dialog", dialog => dialog.accept());
  await page.locator('#courseResourceList [data-delete-course-resource]').click();
  await page.locator('#courseResourceList').getByText("No resources saved for this course yet.").waitFor();

  await page.locator('#nav button[data-page="today"]').click();
  await page.locator('#taskList [data-edit="task"]').first().click();
  await page.locator('#modalFields [name="courseId"]').selectOption({ label: "E2E Course" });
  await page.locator('#recordForm button[type="submit"]').click();
  await page.locator("#modalBack").waitFor({ state: "hidden" });
  await page.locator('#nav button[data-page="admin"]').click();
  assert.match(await page.locator("#supervisorPriorityMatrix").innerText(), /Course: E2E Course/);
  const override = page.locator('#supervisorPriorityMatrix [data-priority-override]').first();
  await override.selectOption("90");
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem("northstar-command-center-v1")).priorityOverrides[
    document.querySelector("[data-priority-override]")?.dataset.priorityOverride
  ]), "90");

  // Discipline check-ins link across task, course and project; system log records CRUD.
  assert.notEqual(await page.locator("#disciplineDate").inputValue(), "");
  await page.locator("#disciplineMetric").selectOption("Learning");
  await page.locator("#disciplineScore").fill("85");
  await page.locator("#disciplineTask").selectOption({ label: "E2E Linked Project Task" });
  await page.locator("#disciplineCourse").selectOption({ label: "E2E Course" });
  await page.locator("#disciplineProject").selectOption({ label: "E2E Project Workspace" });
  await page.locator("#disciplineNote").fill("Synthetic E2E discipline entry");
  await page.locator("#disciplineSave").click();
  await page.locator("#disciplineList").getByText("Learning · 85/100", { exact: true }).waitFor();
  assert.match(await page.locator("#disciplineList").innerText(), /E2E Linked Project Task/);
  assert.match(await page.locator("#disciplineList").innerText(), /E2E Course/);
  assert.match(await page.locator("#disciplineList").innerText(), /E2E Project Workspace/);
  assert.match(await page.locator("#systemLogList").innerText(), /Created task/);
  assert.match(await page.locator("#systemLogList").innerText(), /Created course/);
  assert.match(await page.locator("#systemLogList").innerText(), /Created project/);
  assert.match(await page.locator("#systemLogList").innerText(), /Created discipline check-in/);
  await page.locator('#nav button[data-page="today"]').click();
  assert.match(await page.locator("#taskList .listrow").filter({ hasText: "E2E Linked Project Task" }).innerText(), /1 discipline check-in/);
  await page.locator('#nav button[data-page="learning"]').click();
  assert.match(await page.locator("#projectCards").innerText(), /E2E Project Workspace/);
  assert.match(await page.locator(".learning-course-card").filter({ hasText: "E2E Course" }).innerText(), /1 discipline check-in/);
  await page.locator('#nav button[data-page="projects"]').click();
  assert.match(await page.locator("#projectCards").innerText(), /1 discipline check-in/);
  await page.locator('#nav button[data-page="admin"]').click();
  await page.locator("#disciplineList [data-edit-discipline]").first().click();
  await page.locator("#disciplineScore").fill("90");
  await page.locator("#disciplineSave").click();
  await page.locator("#disciplineList").getByText("Learning · 90/100", { exact: true }).waitFor();
  page.once("dialog", dialog => dialog.accept());
  await page.locator("#disciplineList [data-delete-discipline]").first().click();
  await page.locator("#disciplineList").getByText("No check-ins yet.", { exact: false }).waitFor();
  assert.match(await page.locator("#systemLogList").innerText(), /Deleted discipline check-in/);

  await page.locator('#nav button[data-page="today"]').click();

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

  // Projects 2.0: create a project, link a task, upload a real local file and download it again.
  await page.locator('#nav button[data-page="projects"]').click();
  await page.locator('#page-projects [data-add="project"]').click();
  await page.locator('#modalFields [name="name"]').fill("E2E Project Workspace");
  await page.locator('#modalFields [name="status"]').selectOption({ label: "In progress" });
  await page.locator('#modalFields [name="progress"]').fill("0");
  await page.locator('#modalFields [name="outcome"]').fill("Verify integrated project workflows");
  await page.locator('#modalFields [name="nextAction"]').fill("Complete project smoke checks");
  await page.locator('#recordForm button[type="submit"]').click();
  await page.locator("#modalBack").waitFor({ state: "hidden" });
  assert.match(await page.locator("#projectWorkspace").innerText(), /E2E Project Workspace/);

  await page.locator('#projectWorkspace [data-add-project-task]').first().click();
  await page.locator('#modalFields [name="title"]').fill("E2E Linked Project Task");
  await page.locator('#modalFields [name="category"]').selectOption({ label: "Quick Win" });
  await page.locator('#modalFields [name="priority"]').selectOption({ label: "High" });
  await page.locator('#modalFields [name="nextAction"]').fill("Verify project-task relationship");
  assert.equal(await page.locator('#modalFields [name="projectId"]').inputValue(), await page.locator('#projectWorkspace [data-add-project-task]').first().getAttribute("data-add-project-task"));
  await page.locator('#recordForm button[type="submit"]').click();
  await page.locator("#modalBack").waitFor({ state: "hidden" });
  assert.match(await page.locator("#projectWorkspace").innerText(), /E2E Linked Project Task/);

  const projectUpload = page.locator('#projectWorkspace [data-project-upload]').first();
  await projectUpload.setInputFiles({ name: "northstar-project-e2e.txt", mimeType: "text/plain", buffer: Buffer.from("Northstar project binary round-trip fixture.") });
  await page.locator("#projectWorkspace").getByText("northstar-project-e2e", { exact: true }).waitFor();
  const projectDownloadPromise = page.waitForEvent("download");
  await page.locator('#projectWorkspace [data-project-download]').first().click();
  const projectDownload = await projectDownloadPromise;
  assert.equal(projectDownload.suggestedFilename(), "northstar-project-e2e.txt");
  assert.equal(readFileSync(await projectDownload.path(), "utf8"), "Northstar project binary round-trip fixture.");

  // Money Control 2.0: savings target/contribution and emergency-fund persistence.
  await page.locator('#nav button[data-page="money"]').click();
  await page.locator("#monthlySavingsTarget").fill("1000");
  await page.locator("#saveMonthlySavingsTarget").click();
  assert.equal(await page.locator("#monthlySavingsTarget").inputValue(), "1000");
  await page.locator("#monthlySavingsContribution").fill("250");
  await page.locator("#addMonthlySavingsContribution").click();
  assert.match(await page.locator("#monthlySavingsActual").innerText(), /250/);
  await page.locator("#emergencyFundTarget").fill("5000");
  await page.locator("#emergencyFundBalance").fill("1500");
  await page.locator("#saveEmergencyFund").click();
  assert.match(await page.locator("#emergencyFundCurrent").innerText(), /1,?500/);

  // Bank-alert parser must create a review item, not a ledger transaction, until explicit approval.
  const bankAlertFixture = "Bank alert: PKR 1,250 debited to TEST SHOP on 08/11/2026. Reference: ABCDEFGH1234";
  await page.locator("#bankAlertText").fill(bankAlertFixture);
  await page.locator("#parseBankAlert").click();
  await page.getByText("Pending review created. This has NOT been added to your ledger.", { exact: true }).waitFor();
  assert.doesNotMatch(await page.locator("#moneyRows").innerText(), /Bank transfer debit/);
  page.once("dialog", dialog => dialog.accept());
  await page.locator("#bankAlertReviewList [data-approve-bank-alert]").first().click();
  await page.getByText("Bank transfer debit", { exact: false }).waitFor();
  assert.match(await page.locator("#moneyRows").innerText(), /Bank transfer debit/);
  assert.match(await page.locator("#moneySafe").innerText(), /1,?250/);
  await page.locator("#bankAlertText").fill(bankAlertFixture);
  await page.locator("#parseBankAlert").click();
  await page.getByText("Possible duplicate found in the ledger. No review item was added.", { exact: true }).waitFor();

  // PDF statement reader: deterministic local PDF.js fixture verifies text extraction and saved review metadata.
  await page.locator("#pfStatementFile").setInputFiles({
    name: "northstar-pf-e2e.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4 Northstar test fixture")
  });
  await page.locator("#uploadPfStatement").click();
  await page.waitForFunction(() => /PDF text scanned locally/.test(document.querySelector("#pfStatementStatus")?.innerText || ""));
  assert.match(await page.locator("#pfStatementStatus").innerText(), /employeeContribution = 5000/);
  assert.match(await page.locator("#pfStatementStatus").innerText(), /employerContribution = 2000/);

  // XLSX statement reader: deterministic SheetJS fixture verifies workbook-to-CSV extraction.
  await page.locator("#pfStatementFile").setInputFiles({
    name: "northstar-pf-e2e.xlsx", mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", buffer: Buffer.from("Northstar XLSX fixture")
  });
  await page.locator("#uploadPfStatement").click();
  await page.waitForFunction(() => /Excel workbook scanned locally/.test(document.querySelector("#pfStatementStatus")?.innerText || ""));
  assert.match(await page.locator("#pfStatementStatus").innerText(), /employeeContribution = 5000/);
  assert.match(await page.locator("#pfStatementStatus").innerText(), /employerContribution = 2000/);

  // PF reader accepts a reconciled synthetic JSON fixture, creates a portfolio record, and blocks re-upload.
  const pfFixture = {
    type: "northstar_pf_investment_record",
    record: {
      fundName: "Meezan Cash Fund", fundType: "Money Market", assetAllocation: "Money Market",
      statementDate: "2026-11-09", openingUnitBalance: 100, closingUnitBalance: 120,
      closingNav: 10.5, closingInvestmentValue: 1260, totalPurchases: 200, totalWithdrawals: 0,
      transactions: [
        { date: "2026-10-01", amount: 50, units: 5, nav: 10, unitBalanceAfter: 105 },
        { date: "2026-10-02", amount: 50, units: 5, nav: 10, unitBalanceAfter: 110 },
        { date: "2026-10-03", amount: 50, units: 5, nav: 10, unitBalanceAfter: 115 },
        { date: "2026-10-04", amount: 50, units: 5, nav: 10, unitBalanceAfter: 120 }
      ]
    }
  };
  const pfFile = { name: "northstar-pf-e2e.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(pfFixture)) };
  await page.locator("#pfStatementFile").setInputFiles(pfFile);
  await page.locator("#uploadPfStatement").click();
  await page.getByText("Added to Investment & Provident Fund Portfolio.", { exact: false }).waitFor();
  assert.match(await page.locator("#pfInvestmentList").innerText(), /Meezan Cash Fund/);
  assert.match(await page.locator("#pfInvestmentList").innerText(), /2026-11-09/);
  await page.locator("#pfStatementFile").setInputFiles(pfFile);
  await page.locator("#uploadPfStatement").click();
  await page.getByText("Duplicate upload blocked.", { exact: false }).waitFor();

  // Workspace records remain available after a reload.
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.locator("#page-overview").waitFor({ state: "visible" });
  await page.locator('#nav button[data-page="weekplan"]').click();
  assert.match(await page.locator("#weekDays").innerText(), /E2E smoke task/);
  await page.locator('#nav button[data-page="followups"]').click();
  assert.match(await page.locator("#followList").innerText(), /E2E test follow-up/);
  await page.locator('#nav button[data-page="timetable"]').click();
  assert.match(await page.locator("#timeBlocks").innerText(), /E2E short focus block/);
  await page.locator('#nav button[data-page="projects"]').click();
  assert.match(await page.locator("#projectWorkspace").innerText(), /E2E Project Workspace/);
  assert.match(await page.locator("#projectWorkspace").innerText(), /E2E Linked Project Task/);
  await page.locator('#nav button[data-page="money"]').click();
  assert.equal(await page.locator("#monthlySavingsTarget").inputValue(), "1000");
  assert.match(await page.locator("#pfInvestmentList").innerText(), /Meezan Cash Fund/);

  // Full poster analyzer sends the image to the vision endpoint and exposes missing text for review.
  await page.locator('#nav button[data-page="career"]').click();
  const tinyPng = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/Fz8AAAAASUVORK5CYII=", "base64");
  await page.locator("#posterFiles").setInputFiles({ name: "express-news-poster.png", mimeType: "image/png", buffer: tinyPng });
  await page.locator("#posterExtraText").fill("Additional poster note: apply by email with CV.");
  await page.locator("#analyzeFullPosters").click();
  await page.getByText("Analysis complete: 1 role(s) found.", { exact: true }).waitFor();
  assert.match(await page.locator("#posterAnalysisResults").innerText(), /Digital Content Producer/);
  assert.match(await page.locator("#posterAnalysisResults").innerText(), /careers@expressnews.example/);
  assert.match(await page.locator("#posterAnalysisResults").innerText(), /Small footer text needs manual review/);
  await page.locator('#posterAnalysisResults [data-poster-field="email"]').fill("careers@expressnews.example");
  await page.locator("#savePosterJobs").click();
  await page.getByText("Added 1 reviewed job(s). No application was submitted.").waitFor();
  assert.match(await page.locator("#jobRows").innerText(), /Digital Content Producer/);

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
  const mobileWidth = await page.evaluate(() => ({
    viewport: document.documentElement.clientWidth,
    document: document.documentElement.scrollWidth
  }));
  const mobileOverflowElements = await page.evaluate(() => [...document.querySelectorAll("body *")]
    .map(el => ({ tag: el.tagName, id: el.id, className: String(el.className || "").slice(0,100),
      left: Math.round(el.getBoundingClientRect().left), right: Math.round(el.getBoundingClientRect().right),
      width: Math.round(el.getBoundingClientRect().width) }))
    .filter(el => el.right > document.documentElement.clientWidth + 1 || el.left < -1)
    .sort((a,b) => b.right-a.right).slice(0,12));
  assert.ok(mobileWidth.document <= mobileWidth.viewport,
    "mobile horizontal overflow: " + JSON.stringify({ ...mobileWidth, offenders: mobileOverflowElements }));

  assert.deepEqual(pageErrors, [], "browser runtime errors were reported");
  console.log("PASS — Northstar browser smoke tests: navigation, quick-add/task CRUD, search, career CRUD, email drafts, Gemini results, export download, system audit, and mobile navigation.");
} finally {
  await browser.close();
  await new Promise(resolve => server.close(resolve));
}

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
  const mobileWidth = await page.evaluate(() => ({
    viewport: document.documentElement.clientWidth,
    document: document.documentElement.scrollWidth
  }));
  const mobileOverflowElements = await page.evaluate(() => [...document.querySelectorAll("body *")]
    .map(el => ({ tag: el.tagName, id: el.id, className: String(el.className || "").slice(0,100),
      left: Math.round(el.getBoundingClientRect().left), right: Math.round(el.getBoundingClientRect().right),
      width: Math.round(el.getBoundingClientRect().width) }))
    .filter(el => el.right > document.documentElement.clientWidth + 1 || el.left < -1)
    .sort((a,b) => b.right-a.right).slice(0,12));
  assert.ok(mobileWidth.document <= mobileWidth.viewport,
    "mobile horizontal overflow: " + JSON.stringify({ ...mobileWidth, offenders: mobileOverflowElements }));

  assert.deepEqual(pageErrors, [], "browser runtime errors were reported");
  console.log("PASS — Northstar browser smoke tests: navigation, quick-add/task CRUD, search, career CRUD, email drafts, Gemini results, export download, system audit, and mobile navigation.");
} finally {
  await browser.close();
  await new Promise(resolve => server.close(resolve));
}
