#!/usr/bin/env node
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = await readFile(new URL("../api/gemini-analyze.js", import.meta.url), "utf8");
function responseMock() {
  return {
    statusCode: 200, headers: {}, body: null,
    setHeader(name, value) { this.headers[name.toLowerCase()] = value; },
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; }
  };
}
async function invoke({ method = "POST", apiKey = "test-key", body = { type: "job", text: "Example role" }, fetchImpl = async () => ({ ok: true, status: 200, json: async () => ({ candidates: [{ content: { parts: [{ text: '[{"designation":"Assistant"}]' }] } }] }) }) } = {}) {
  const executable = source.replace("export default async function handler", "async function handler");
  const handler = new Function("process", "fetch", "AbortSignal", executable + "\nreturn handler;")(
    { env: apiKey ? { GEMINI_API_KEY: apiKey } : {} }, fetchImpl, AbortSignal
  );
  const res = responseMock();
  await handler({ method, body, headers: { "x-real-ip": "gemini-safety-test" }, socket: { remoteAddress: "127.0.0.1" } }, res);
  assert.equal(res.headers["cache-control"], "no-store", "all response paths must disable caching");
  assert.equal(res.headers["x-content-type-options"], "nosniff", "all response paths must set nosniff");
  return res;
}
const checks = [];
async function check(name, fn) { await fn(); checks.push(name); }
await check("GET gets 405 with security headers", async () => assert.equal((await invoke({ method: "GET" })).statusCode, 405));
await check("missing key gets 503 with security headers", async () => assert.equal((await invoke({ apiKey: "" })).statusCode, 503));
await check("invalid input gets 400 with security headers", async () => assert.equal((await invoke({ body: { type: "bad", text: "x" } })).statusCode, 400));
await check("oversized input gets 413 with security headers", async () => assert.equal((await invoke({ body: { type: "job", text: "x".repeat(30001) } })).statusCode, 413));
await check("valid mocked response returns normalized result", async () => {
  const res = await invoke();
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.result[0].designation, "Assistant");
});
await check("provider error detail is not disclosed", async () => {
  const res = await invoke({ fetchImpl: async () => ({ ok: false, status: 500, json: async () => ({ error: { message: "PRIVATE_PROVIDER_DETAIL_DO_NOT_LEAK" } }) }) });
  assert.equal(res.statusCode, 502);
  assert.doesNotMatch(JSON.stringify(res.body), /PRIVATE_PROVIDER_DETAIL_DO_NOT_LEAK/);
});
await check("provider 429/503 map to generic 503", async () => {
  for (const status of [429, 503]) {
    const res = await invoke({ fetchImpl: async () => ({ ok: false, status, json: async () => ({ error: { message: "private detail" } }) }) });
    assert.equal(res.statusCode, 503);
    assert.doesNotMatch(JSON.stringify(res.body), /private detail/);
  }
});
await check("provider authorization errors map to generic 502", async () => {
  const res = await invoke({ fetchImpl: async () => ({ ok: false, status: 403, json: async () => ({ error: { message: "private detail" } }) }) });
  assert.equal(res.statusCode, 502);
  assert.doesNotMatch(JSON.stringify(res.body), /private detail/);
});
await check("network errors return safe 502", async () => {
  const res = await invoke({ fetchImpl: async () => { throw new Error("PRIVATE_NETWORK_DETAIL"); } });
  assert.equal(res.statusCode, 502);
  assert.doesNotMatch(JSON.stringify(res.body), /PRIVATE_NETWORK_DETAIL/);
});
await check("timeouts return safe 504", async () => {
  const res = await invoke({ fetchImpl: async () => { const error = new Error("timeout"); error.name = "TimeoutError"; throw error; } });
  assert.equal(res.statusCode, 504);
});
console.log("PASS: Gemini API safety tests (" + checks.length + " groups)");
