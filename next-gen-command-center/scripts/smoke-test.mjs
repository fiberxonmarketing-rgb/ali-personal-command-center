import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const api = readFileSync(new URL("../api/gemini-analyze.js", import.meta.url), "utf8");
const legacyGoogleAuth = readFileSync(new URL("../../api/google/auth.js", import.meta.url), "utf8");
const legacyGoogleCallback = readFileSync(new URL("../../api/google/callback.js", import.meta.url), "utf8");
const scriptStart = html.lastIndexOf("<script>");
const scriptEnd = html.lastIndexOf("</script>");
assert.ok(scriptStart >= 0 && scriptEnd > scriptStart, "main inline script exists");
const clientScript = html.slice(scriptStart + "<script>".length, scriptEnd);

new Function(clientScript);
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

function makeMockResponse() {
  return {
    statusCode: 200,
    headers: {},
    body: null,
    status(code) { this.statusCode = code; return this; },
    setHeader(name, value) { this.headers[name] = value; },
    json(value) { this.body = value; return this; },
    send(value) { this.body = value; return this; },
  };
}
async function invokeAI({ method = "POST", body = { type: "job", text: "Example role advert" }, apiKey = "test-key", fetchImpl = async () => ({ ok: true, status: 200, json: async () => ({ candidates: [{ content: { parts: [{ text: '[{\"designation\":\"Assistant\"}]' }] } }] }) }) } = {}) {
  const executableApi = api.replace("export default async function handler", "async function handler");
  const handler = new Function("process", "fetch", "AbortSignal", executableApi + "\nreturn handler;")(
    { env: apiKey ? { GEMINI_API_KEY: apiKey } : {} }, fetchImpl, AbortSignal
  );
  const response = makeMockResponse();
  await handler({ method, body, headers: { "x-real-ip": "northstar-runtime-test" }, socket: { remoteAddress: "127.0.0.1" } }, response);
  return response;
}
const aiGetRejected = (await invokeAI({ method: "GET" })).statusCode === 405;
const aiMissingKeyHandled = (await invokeAI({ apiKey: "" })).statusCode === 503;
const aiInvalidInputRejected = (await invokeAI({ body: { type: "unknown", text: "x" } })).statusCode === 400;
const aiOversizeInputRejected = (await invokeAI({ body: { type: "job", text: "x".repeat(30001) } })).statusCode === 413;
const aiValidResponseNormalized = (() => null)();
const aiValidResponse = await invokeAI();
const aiValidResponsePassed = aiValidResponse.statusCode === 200 && Array.isArray(aiValidResponse.body?.result) && aiValidResponse.body.result[0]?.designation === "Assistant";
const aiMalformedModelOutputRejected = (await invokeAI({
  fetchImpl: async () => ({ ok: true, status: 200, json: async () => ({ candidates: [{ content: { parts: [{ text: "[null]" }] } }] }) })
})).statusCode === 502;

const checks = [
  ["AI API rejects non-POST methods at runtime", aiGetRejected],
  ["AI API handles missing server key without calling provider", aiMissingKeyHandled],
  ["AI API rejects invalid request types at runtime", aiInvalidInputRejected],
  ["AI API rejects oversized input at runtime", aiOversizeInputRejected],
  ["AI API normalizes a valid mocked provider response", aiValidResponsePassed],
  ["AI API rejects malformed mocked provider records at runtime", aiMalformedModelOutputRejected],
  ["ZIP backup parser round-trips supported archives", zipRoundTripPassed],
  ["ZIP backup restore rejects duplicate entry names", duplicateZipRejected],
  ["ZIP backup restore rejects unsupported entry flags", flaggedZipRejected],
  ["ZIP backup restore rejects corrupted entry bytes", corruptZipRejected],
  ["ZIP backup restore rejects a missing central directory", missingDirectoryRejected],

  ["receivables exclude settled and non-income transactions", html.includes("t.type==='Income'&&t.payment==='Owed to me'&&!['Received','Paid','Completed'].includes(t.status)")],
  ["online job search stops if profile persistence fails", html.includes("const previousProfile=structuredClone(state.profile||{});state.profile=currentMatchingProfile();if(!save()){state.profile=previousProfile;renderAll();return}out.hidden=false;out.textContent='Searching current job listings…'")],
  ["AI analysis stops if profile persistence fails", html.includes("const previousProfile=structuredClone(state.profile||{});state.profile=currentMatchingProfile();if(!save()){state.profile=previousProfile;renderAll();return}out.hidden=false;out.textContent='Analysing…'")],
  ["AI job records are rolled back if saving fails", html.includes("let added=0,skipped=0,addedJobIds=[];") && html.includes("if(!save()){state.jobs=state.jobs.filter(j=>!addedJobIds.includes(j.id));renderAll();return}")],
  ["form keeps the modal open and rolls back in-memory changes when storage save fails", html.includes("const previousState=structuredClone(state)") && html.includes("if(!save()){state=previousState;renderAll();return}closeModal()")],
  ["delete does not report success when storage save fails", html.includes("if(save())toast('Record deleted');else{state=previousState;renderAll()}")],
  ["spreadsheet import reports failure and rolls back when storage save fails", html.includes("Import was not saved. Your existing records were restored in memory")],
  ["settled receivable is cleared before Expense status normalization", html.includes("const receivableMarkedReceived=d.payment==='Owed to me'&&d.status==='Received';if(receivableMarkedReceived)d.payment='Completed';")],
  ["outstanding receivables count only income transactions", html.includes("function owed(){return state.transactions.reduce((s,t)=>s+(t.type==='Income'&&t.payment==='Owed to me'&&!['Received','Paid','Completed'].includes(t.status)?+t.amount:0),0)}")],
  ["task checkbox reverts visually and in memory when save fails", html.includes("const oldDone=t.done;t.done=check.checked;if(!save()){t.done=oldDone;check.checked=oldDone;renderAll()}")],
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
];

for (const [name, passed] of checks) {
  console.log(`${passed ? "PASS" : "FAIL"} — ${name}`);
  assert.ok(passed, name);
}
console.log(`\nNorthstar smoke checks passed: ${checks.length}; frontend and API JavaScript syntax valid.`);
