import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const planningModule = readFileSync(new URL("../ali-planning.js", import.meta.url), "utf8");
const aliImportModule = readFileSync(new URL("../ali-import.js", import.meta.url), "utf8");
const api = readFileSync(new URL("../api/gemini-analyze.js", import.meta.url), "utf8");
const legacyGoogleAuth = readFileSync(new URL("../../api/google/auth.js", import.meta.url), "utf8");
const legacyGoogleCallback = readFileSync(new URL("../../api/google/callback.js", import.meta.url), "utf8");
const scriptStart = html.lastIndexOf("<script>");
const scriptEnd = html.indexOf("</script>", scriptStart);
assert.ok(scriptStart >= 0 && scriptEnd > scriptStart, "main inline script exists");
const clientScript = html.slice(scriptStart + "<script>".length, scriptEnd);

new Function(clientScript);
new Function(planningModule);
new Function(aliImportModule);
new Function(api.replace("export default async function handler", "async function handler"));

const dateNormalizerMatch = clientScript.match(/function normalizeImportedDate\(v\)\{[\s\S]*?\}\nfunction setSpreadsheetStatus/);
assert.ok(dateNormalizerMatch, "date normalizer can be isolated for behavioral regression tests");
const normalizeImportedDate = new Function(dateNormalizerMatch[0].replace(/\nfunction setSpreadsheetStatus$/, "") + "\nreturn normalizeImportedDate;")();

const zipFunctionsMatch = clientScript.match(/function zipCrc32\([\s\S]*?(?=async function exportCompleteBackup)/);
assert.ok(zipFunctionsMatch, "ZIP backup helpers can be isolated for behavioral regression tests");
const zipTools = new Function(zipFunctionsMatch[0] + "\nreturn { zipCrc32, makeNorthstarZip, readNorthstarZip };")();
const encoder = new TextEncoder();
const validZipBuffer = await zipTools.makeNorthstarZip([
  { name: "northstar-backup.json", data: encoder.encode('{"tasks":[],"transactions":[]}') },
  { name: "documents/doc-1.blob", data: new Uint8Array([1, 2, 3, 4]) },
]).arrayBuffer();
const validZipEntries = await zipTools.readNorthstarZip(validZipBuffer);
const zipRoundTripPassed = validZipEntries.length === 2 && validZipEntries[0].name === "northstar-backup.json" && validZipEntries[1].data.length === 4;

const duplicateZipBuffer = await zipTools.makeNorthstarZip([
  { name: "northstar-backup.json", data: encoder.encode("{}") },
  { name: "northstar-backup.json", data: encoder.encode('{"tasks":[]}') },
]).arrayBuffer();
let duplicateZipRejected = false;
try { await zipTools.readNorthstarZip(duplicateZipBuffer); } catch (error) { duplicateZipRejected = /duplicate entry name/i.test(error.message); }

const flaggedZipBuffer = await zipTools.makeNorthstarZip([
  { name: "northstar-backup.json", data: encoder.encode("{}") },
]).arrayBuffer();
new DataView(flaggedZipBuffer).setUint16(6, 1, true);
let flaggedZipRejected = false;
try { await zipTools.readNorthstarZip(flaggedZipBuffer); } catch (error) { flaggedZipRejected = /unsupported flags/i.test(error.message); }

const corruptZipBuffer = await zipTools.makeNorthstarZip([
  { name: "northstar-backup.json", data: encoder.encode("{}") },
]).arrayBuffer();
new Uint8Array(corruptZipBuffer)[30 + "northstar-backup.json".length] ^= 1;
let corruptZipRejected = false;
try { await zipTools.readNorthstarZip(corruptZipBuffer); } catch (error) { corruptZipRejected = /integrity check/i.test(error.message); }

const localOnlyZipBuffer = await zipTools.makeNorthstarZip([
  { name: "northstar-backup.json", data: encoder.encode("{}") },
]).arrayBuffer();
const localOnlyZipEnd = 30 + "northstar-backup.json".length + 2;
let missingDirectoryRejected = false;
try { await zipTools.readNorthstarZip(localOnlyZipBuffer.slice(0, localOnlyZipEnd)); } catch (error) { missingDirectoryRejected = /directory is missing or malformed/i.test(error.message); }

const checks = [
  ["ALI migration UI is loaded by the combined app", html.includes('<script src="/ali-import.js"></script>')],
  ["ALI migration preserves the source JSON and excludes starter samples by default", aliImportModule.includes("sourceData:s") && aliImportModule.includes("defaultFlags(s)") && aliImportModule.includes("aliIncludeDefaults")],
  ["ALI migration maps money, waiting, scholarships, career, learning, growth, timetable and archive", ["transactions","followUps","scholarships","jobs","courses","projects","timetableLog","systemLogs"].every(key => aliImportModule.includes(key))],
  ["ALI migration prevents duplicate import fingerprints", aliImportModule.includes("meta?.fingerprint===fp") && html.includes('fingerprint: String(plan.fingerprint || "")')],
  ["ALI planning module is syntax-valid and loaded by the combined app", html.includes('<script src="/ali-planning.js"></script>') && planningModule.includes("RIGHT NOW / NEXT") && planningModule.includes('data-page="weekplan"')],
  ["rolling seven-day plan references existing task IDs instead of copying tasks", html.includes("weekPlan:[]") && planningModule.includes("taskId:task.id") && planningModule.includes("s.weekPlan.filter(x=>String(x.taskId)!==String(task.id))")],
  ["editable PKT timetable rejects overlapping blocks and stores daily progress", html.includes("timetable:ALI_DEFAULT_TIMETABLE") && planningModule.includes("function overlaps") && planningModule.includes("timetableLog")],
  ["general follow-up queue is stored in workspace backup state", html.includes("followUps:[]") && planningModule.includes("function renderFollowups")],
  ["task checkboxes have task-specific accessible names", html.includes("aria-label=\"Mark task '+esc(t.title)+' as complete\"")],
  ["document, scholarship-picker, AI, and pasted-opportunity checkboxes have accessible names", html.includes("aria-label=\"Select document '+esc(d.name)+'\"") && html.includes("aria-label=\"Attach document '+esc(d.name)+' to scholarship\"") && html.includes("aria-label=\"Select '+esc(x.role||x.title||'AI opportunity '+(i+1))+'\"") && html.includes("aria-label=\"Select '+esc(r.role||'pasted opportunity '+(i+1))+'\"")],
  ["checkboxes and compact buttons retain 48px touch targets", html.includes("button{min-width:48px;min-height:48px}") && html.includes(".button.small{min-width:48px;min-height:48px") && html.includes(".check{appearance:none;width:48px;height:48px") && html.includes("input[data-paste-job]")],
  ["career filter exists and missing optional controls cannot abort later event bindings", html.includes('id="jobFilter"') && html.includes("const el=document.getElementById(id);if(el)el.addEventListener('change',renderAll)")],
  ["refreshed system audit entry point is present", html.includes('id="runAuditTop"') && html.includes('id="appAuditPanel"') && html.includes("async function runNorthstarAudit()")],
  ["system audit covers navigation, core controls, storage, and AI checks", html.includes("Workspace navigation") && html.includes("Core controls") && html.includes("Browser storage") && html.includes("Gemini grounded web search")],
  ["audit result rendering escapes all dynamic diagnostic content", html.includes("esc(x.name)") && html.includes("esc(x.detail)")],
  ["self-test search route is accepted and uses the same configured Gemini model as JSON generation", (await readFileSync(new URL("../api/opportunities.js", import.meta.url), "utf8")).includes("selfTest=(?:1|search)") && (await readFileSync(new URL("../api/opportunities.js", import.meta.url), "utf8")).includes("const selectedModel = MODEL;")],
  ["grounded-search failures offer a free manual-search fallback", html.includes("Free search fallback") && html.includes("google.com/search?q=")],
  ["visual refresh includes responsive and reduced-motion rules", html.includes("Northstar 2.0 — visual system refresh") && html.includes("@media(max-width:720px)") && html.includes("prefers-reduced-motion:reduce")],
  ["ZIP backup parser round-trips supported archives", zipRoundTripPassed],
  ["ZIP backup restore rejects duplicate entry names", duplicateZipRejected],
  ["ZIP backup restore rejects unsupported entry flags", flaggedZipRejected],
  ["ZIP backup restore rejects corrupted entry bytes", corruptZipRejected],
  ["ZIP backup restore rejects a missing central directory", missingDirectoryRejected],

  ["receivables exclude settled and non-income transactions", html.includes("t.type==='Income'&&t.payment==='Owed to me'&&!['Received','Paid','Completed'].includes(t.status)")],
  ["online job search stops if profile persistence fails", html.includes("state.profile=currentMatchingProfile()") && html.includes("out.textContent=action==='search'?'Searching current job listings…':'Analysing…'") && html.includes("if(!save()){state.profile=previousProfile;renderAll();return}")],
  ["AI analysis stops if profile persistence fails", html.includes("state.profile=currentMatchingProfile()") && html.includes("out.textContent=action==='search'?'Searching current job listings…':'Analysing…'") && html.includes("if(!save()){state.profile=previousProfile;renderAll();return}")],
  ["AI job records are rolled back if saving fails", html.includes("const prev=structuredClone(state)") && html.includes("state.jobs=[...fresh.map(x=>({id:id(),...x})),...(state.jobs||[])]") && html.includes("if(!save()){state=prev;renderAll();return}renderAll();toast('Added '+fresh.length+' job(s). No application was submitted.')")],
  ["form keeps the modal open and rolls back in-memory changes when storage save fails", html.includes("const previousState=structuredClone(state)") && html.includes("if(!save()){state=previousState;renderAll();return}closeModal()")],
  ["delete does not report success when storage save fails", html.includes("if(save())toast('Record deleted');else{state=previousState;renderAll()}")],
  ["spreadsheet import reports failure and rolls back when storage save fails", html.includes("Import was not saved. Your existing records were restored in memory")],
  ["settled receivable is cleared before Expense status normalization", html.includes("const receivableMarkedReceived=d.payment==='Owed to me'&&d.status==='Received';if(receivableMarkedReceived)d.payment='Completed';")],
  ["outstanding receivables count only income transactions", html.includes("function owed(){return state.transactions.reduce((s,t)=>s+(t.type==='Income'&&t.payment==='Owed to me'&&!['Received','Paid','Completed'].includes(t.status)?+t.amount:0),0)}")],
  ["task checkbox reverts visually and in memory when save fails", html.includes("const oldDone=t.done,oldLogs=structuredClone(state.systemLogs||[]);t.done=check.checked;addSystemLog(check.checked?'Completed task':'Reopened task','task',t.id,t.title,{taskId:t.id,courseId:t.courseId,projectId:t.projectId});if(!save()){t.done=oldDone;state.systemLogs=oldLogs;check.checked=oldDone;renderAll()}")],
  ["weekly review reports success only after save", html.includes("if(!save()){if(hadReview)state.reviews[key]=previousReview;else delete state.reviews[key];renderAll();return}toast('Weekly review saved')")],
  ["document deletion saves metadata before deleting the stored file", html.includes("if(!save()){state=previousState;renderAll();return}await removeDocumentBlob(d.id);toast('Document deleted')")],
  ["scholarship document links do not report success when save fails", html.includes("if(!save()){sh.attachedDocumentIds=previousIds;renderAll();return}closeDocumentPicker();toast('Scholarship documents linked')")],
  ["external URL guard is used for career links", html.includes("function safeExternalHttpUrl") && html.includes("safeExternalHttpUrl(j.applyUrl)")],
  ["manual money transactions reject zero, negative, and non-finite amounts", html.includes("formType==='transaction'&&(!Number.isFinite(Number(d.amount))||Number(d.amount)<=0)") && html.includes("Enter an amount greater than zero.")],
  ["spreadsheet imports reject zero, negative, and non-finite transaction amounts", html.includes("if(!Number.isFinite(d.amount)||d.amount<=0)throw Error('An amount must be greater than zero. Check the Amount column.')")],
  ["spreadsheet date normalization rejects impossible calendar dates", html.includes("if(d.getUTCFullYear()!==y||d.getUTCMonth()!==month-1||d.getUTCDate()!==day)throw Error('Invalid date") && html.includes("if(d.getFullYear()!==y||d.getMonth()!==month-1||d.getDate()!==day)throw Error('Invalid date")],
  ["spreadsheet date normalization rejects malformed numeric date strings", html.includes("if(/^\\d{1,4}[/.\\-]\\d{1,2}[/.\\-]\\d{1,4}$/.test(s))throw Error('Invalid date")],
  ["ISO spreadsheet dates reject trailing garbage but accept timestamps", (()=>{try{normalizeImportedDate("2026-10-17garbage");return false}catch(e){return /Invalid date/.test(e.message)}})() && normalizeImportedDate("2026-10-17T12:30:00Z")==="2026-10-17"],
  ["manual career and scholarship links reject non-HTTP(S) URLs", html.includes("formType==='job'&&d.applyUrl&&!safeExternalHttpUrl(d.applyUrl)") && html.includes("formType==='scholarship'&&d.url&&!safeExternalHttpUrl(d.url)")],
  ["spreadsheet job and scholarship imports reject non-HTTP(S) URLs", html.includes("if(d.applyUrl&&!safeExternalHttpUrl(d.applyUrl))throw Error('Invalid application URL. Use a full HTTP or HTTPS link.')") && html.includes("if(d.url&&!safeExternalHttpUrl(d.url))throw Error('Invalid scholarship URL. Use a full HTTP or HTTPS link.')")],
  ["imported records receive safe unique IDs", html.includes("function sanitizeImportedRecords") && html.includes("sanitizeImportedRecords(merged[k])")],
  ["bulk BCC email workflow is absent", !html.includes("bccHref") && !html.includes("Bcc application draft")],
  ["individual email drafts are present", html.includes("Individual CV email drafts") && html.includes("Open individual draft")],
  ["scholarship application follow-ups and document checklist exist", html.includes("followupsDue") && html.includes("submissionDate") && html.includes("requiredDocuments") && html.includes("scholarshipChecklist")],
  ["restore confirms destructive replacement", html.includes("Replace the current workspace with this backup?")],
  ["unreadable or malformed workspace storage blocks writes instead of overwriting the original value", html.includes("let storageLoadError=null,rawStorageSnapshot=null;") && html.includes("if(storageLoadError){toast('Workspace storage could not be read safely.") && html.includes("Saved workspace data is not a JSON object.")],
  ["storage recovery UI can export the raw saved value without parsing or rewriting it", html.includes('id="storageRecovery"') && html.includes('id="downloadStorageRecovery"') && html.includes("download('northstar-storage-recovery-'+todayISO()+'.txt',rawStorageSnapshot")],
  ["complete ZIP backup and CRC checks exist", html.includes("Download COMPLETE backup (.zip)") && html.includes("zipCrc32")],
  ["AI API disables response caching", api.includes('res.setHeader("Cache-Control", "no-store")')],
  ["AI request has a bounded timeout", api.includes("signal: AbortSignal.timeout(45_000)") && api.includes("res.status(504)")],
  ["AI API prefers trusted real IP header", api.includes('req.headers["x-real-ip"] || req.socket?.remoteAddress')],
  ["AI fenced JSON parser handles whitespace", api.includes('const cleaned = raw.replace(/^\x60\x60\x60(?:json)?\\s*/i, "")') && api.includes('.replace(/\\s*\x60\x60\x60$/')],
  ["AI output rejects malformed records", api.includes("Gemini returned malformed opportunity records")],
  ["API key is not embedded in frontend", !/AIza[0-9A-Za-z_-]{30,}/.test(html)],
  ["legacy Google OAuth entrypoint is disabled", legacyGoogleAuth.includes("status(410)")],
  ["legacy Google callback cannot exchange or display tokens", legacyGoogleCallback.includes("status(410)") && !legacyGoogleCallback.includes("oauth2.googleapis.com/token") && !legacyGoogleCallback.includes("refresh_token")],

  ["integrated project workspace supports linked tasks and uploaded assets", html.includes("async function uploadProjectAssets") && html.includes("function renderProjects()") && html.includes("d.projectId=d.projectId||''") && html.includes("data-project-upload") && html.includes("data-project-download")],
  ["project and money modal fields coexist", html.includes("if(type==='projectAsset')") && html.includes('name="projectId"') && html.includes("paymentMethod") && html.includes("referenceId")],
  ["monthly savings and emergency fund have validated save flows", html.includes("saveMonthlySavingsTarget") && html.includes("addMonthlySavingsContribution") && html.includes("saveEmergencyFund") && html.includes("Enter valid emergency-fund amounts.")],
  ["bank alerts remain pending until human approval and duplicates are blocked", html.includes("function bankAlertParse(") && html.includes("Pending review created. This has NOT been added to your ledger.") && html.includes("data-approve-bank-alert") && html.includes("Possible duplicate — saving blocked.")],
  ["PF statement reader validates reviewed investment records and unit reconciliation", html.includes("async function uploadPfStatement()") && html.includes("investmentRecord.fundName!=='Meezan Cash Fund'") && html.includes("closingUnitBalance") && html.includes("Math.abs(Number(investmentRecord.openingUnitBalance)+sum-Number(investmentRecord.closingUnitBalance))")],
  ["investment portfolio remains separate from safe-cash ledger", html.includes("function renderPfInvestments()") && html.includes("state.pfInvestments") && html.includes("function safeCash()")],
  ["full poster analyzer offers vision upload, pasted-text parsing, field confidence and unrecognized text review", html.includes('id="fullPosterAnalyzer"') && html.includes("async function runPosterAnalysis") && html.includes("fieldConfidence") && html.includes("unrecognizedText") && html.includes("savePosterJobs")],
  ["poster records require explicit selection and manual save", html.includes("Add selected reviewed jobs to Career Pipeline") && html.includes("data-poster-select") && html.includes("if(!save()){state=previous;renderAll();return}")],
  ["public source defaults contain no personal profile or sample-task data", html.includes("profile:{education:'',currentStudy:'',semester:'',location:'',experience:'',skills:'',preferredRoles:''},tasks:[]") && !html.includes("BBIT at Virtual University") && !html.includes("Clinical Skills Lab Attendant") && !html.includes("Karachi, Pakistan")],
  ["scholarship marks and degree requirements require profile-based manual verification", html.includes("A minimum marks threshold was detected. Compare it with your own education record") && !html.includes("recorded Intermediate result (45%)") && !html.includes("your profile is at BBIT Semester 1")],

  ["project resources use named visual playlists with optional thumbnail and content type, and no folder UI", html.includes("data-project-playlist-form") && html.includes("playlistThumbnail") && html.includes("contentType:String(data.get('contentType')") && html.includes("data-open-project-playlist") && !html.includes("Use folders to organize files by topic") && !html.includes("data-create-project-folder")],
  ["Add Resources is available inside an opened playlist and supports uploaded files or validated website/YouTube links", html.includes("data-add-project-asset") && html.includes("Open a playlist first to add resources.") && html.includes("name=\"playlistId\"") && html.includes("value=\"file\"") && html.includes("value=\"link\"") && html.includes("resourceFileField") && html.includes("resourceUrlField")],
  ["resource uploads support multiple files and complete folders, preserve relative paths, and save playlist metadata", html.includes("webkitdirectory directory multiple") && html.includes("multiple><label for=\"resourceFolder\"") && html.includes("file.webkitRelativePath") && html.includes("relativePath") && html.includes("p.resourceMeta[docId]={category:d.category,status:d.status}") && html.includes("p.resourcePlaylists[docId]=d.playlistId")],
  ["project resource cards use a compact grid and smaller image previews", html.includes("grid-template-columns:repeat(auto-fill,minmax(155px,1fr))") && html.includes(".resource-course-thumb{height:78px") && html.includes(".resource-course-body{padding:9px")],
  ["website and YouTube links are validated and assigned to the selected playlist", html.includes("safeYouTubeLink(d.url)") && html.includes("safeExternalHttpUrl(d.url)") && html.includes("assetType:yt?(yt.type==='playlist'?'YouTube Playlist':'YouTube Video'):'Website / Media Link'") && html.includes("p.resourceMeta[rid]={category:d.category,status:d.status}") && html.includes("if(d.playlistId)p.resourcePlaylists[rid]=d.playlistId;")],
  ["project resources provide category/status filters, media player and quick study log", html.includes("data-resource-category-filter") && html.includes("data-resource-status-filter") && html.includes("Play YouTube videos/playlists and supported audio or video files.") && html.includes("data-project-study-save") && html.includes("studyLog.push")],

];

for (const [name, passed] of checks) {
  console.log(`${passed ? "PASS" : "FAIL"} — ${name}`);
  assert.ok(passed, name);
}
console.log(`\nNorthstar smoke checks passed: ${checks.length}; frontend and API JavaScript syntax valid.`);
