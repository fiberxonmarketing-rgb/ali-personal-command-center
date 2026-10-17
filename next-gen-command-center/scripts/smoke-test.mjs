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

const checks = [
  ["external URL guard is used for career links", html.includes("function safeExternalHttpUrl") && html.includes("safeExternalHttpUrl(j.applyUrl)")],
  ["imported records receive safe unique IDs", html.includes("function sanitizeImportedRecords") && html.includes("sanitizeImportedRecords(merged[k])")],
  ["bulk BCC email workflow is absent", !html.includes("bccHref") && !html.includes("Bcc application draft")],
  ["individual email drafts are present", html.includes("Individual CV email drafts") && html.includes("Open individual draft")],
  ["scholarship application follow-ups and document checklist exist", html.includes("followupsDue") && html.includes("submissionDate") && html.includes("requiredDocuments") && html.includes("scholarshipChecklist")],
  ["restore confirms destructive replacement", html.includes("Replace the current workspace with this backup?")],
  ["complete ZIP backup and CRC checks exist", html.includes("Download COMPLETE backup (.zip)") && html.includes("zipCrc32")],
  ["failed saves restore the last persisted state", html.includes("lastSavedState=structuredClone(state)") && html.includes("state=structuredClone(lastSavedState)")],
  ["transaction form stops on failed save", html.includes("if(!save())return;closeModal();e.target.reset()")],
  ["delete success message only appears after successful save", html.includes("if(save())toast('Record deleted')")],
  ["receivables only count unpaid income transactions", html.includes("t.type==='Income'&&t.payment==='Owed to me'&&!['Received','Paid','Completed'].includes(t.status)")],
  ["document blob is removed only after metadata saves", html.includes("if(save()){await removeDocumentBlob(d.id);toast('Document deleted')}")],
  ["spreadsheet import stops if persistence fails", html.includes("if(!save())return;setSpreadsheetStatus('Imported '")],
  ["AI API disables response caching", api.includes('res.setHeader("Cache-Control", "no-store")')],
  ["AI API prefers trusted real IP header", api.includes('req.headers["x-real-ip"] || req.socket?.remoteAddress')],
  ["AI fenced JSON parser handles whitespace", api.includes('const cleaned = raw.replace(/^\\x60\\x60\\x60(?:json)?\\\\s*/i, "")') && api.includes('.replace(/\\\\s*\\x60\\x60\\x60$/')],
  ["AI output rejects malformed records", api.includes("Gemini returned malformed opportunity records")],
  ["API key is not embedded in frontend", !/AIza[0-9A-Za-z_-]{30,}/.test(html)],
  ["legacy Google OAuth entrypoint is disabled", legacyGoogleAuth.includes("status(410)")],
  ["legacy Google callback cannot exchange or display tokens", legacyGoogleCallback.includes("status(410)") && !legacyGoogleCallback.includes("oauth2.googleapis.com/token") && !legacyGoogleCallback.includes("refresh_token")],
];

for (const [name, passed] of checks) {
  console.log(`${passed ? "PASS" : "FAIL"} — ${name}`);
  assert.ok(passed, name);
}
console.log(`\\nNorthstar smoke checks passed: ${checks.length}; frontend and API JavaScript syntax valid.`);
