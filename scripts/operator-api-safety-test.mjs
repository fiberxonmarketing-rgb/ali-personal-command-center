#!/usr/bin/env node
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = await readFile(new URL("../api/operator.js", import.meta.url), "utf8");

function responseMock() {
  return {
    statusCode: 200, headers: {}, body: null,
    setHeader(name, value) { this.headers[name.toLowerCase()] = value; },
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; }
  };
}

async function invoke({
  method = "POST",
  headers = { "x-command-center-key": "test-access-key" },
  body = { mode: "plan", command: "help" },
  env = { COMMAND_CENTER_ACCESS_KEY: "test-access-key", CLICKUP_API_TOKEN: "dummy-clickup-token" },
  fetchImpl = async () => ({ ok: true, status: 200, json: async () => ({ tasks: [] }) })
} = {}) {
  const executable = source.replace("export default async function handler", "async function handler");
  const handler = new Function("process", "fetch", executable + "\nreturn handler;")({ env }, fetchImpl);
  const res = responseMock();
  await handler({ method, headers, body }, res);
  assert.equal(res.headers["cache-control"], "private, no-store, max-age=0", "all paths must disable caching");
  assert.equal(res.headers["x-content-type-options"], "nosniff", "all paths must set nosniff");
  return res;
}

const method = await invoke({ method: "GET" });
assert.equal(method.statusCode, 405);
assert.equal(method.headers.allow, "POST");

const unauthorized = await invoke({ headers: {} });
assert.equal(unauthorized.statusCode, 401);

const unconfigured = await invoke({ env: { COMMAND_CENTER_ACCESS_KEY: "test-access-key" } });
assert.equal(unconfigured.statusCode, 503);
assert.doesNotMatch(JSON.stringify(unconfigured.body), /CLICKUP_API_TOKEN/);

const invalidJson = await invoke({ body: "{" });
assert.equal(invalidJson.statusCode, 400);

const invalidMode = await invoke({ body: { mode: "unexpected", command: "help" } });
assert.equal(invalidMode.statusCode, 400);

const needsConfirm = await invoke({ body: { mode: "execute", confirm: false, command: "help" } });
assert.equal(needsConfirm.statusCode, 400);
assert.match(needsConfirm.body.error, /confirmation required/i);

const plan = await invoke({ body: { mode: "plan", command: "help" } });
assert.equal(plan.statusCode, 200);
assert.equal(plan.body.ok, true);

const privateDetail = "PRIVATE_CLICKUP_DIAGNOSTIC_DO_NOT_LEAK";
const upstreamFailure = await invoke({
  body: { mode: "plan", command: "create task: Safety test task" },
  fetchImpl: async () => ({ ok: false, status: 502, json: async () => ({ error: privateDetail }) })
});
assert.equal(upstreamFailure.statusCode, 502);
assert.doesNotMatch(JSON.stringify(upstreamFailure.body), /PRIVATE_CLICKUP_DIAGNOSTIC_DO_NOT_LEAK/);
assert.doesNotMatch(JSON.stringify(upstreamFailure.body), /ClickUp 502/);

const networkFailure = await invoke({
  body: { mode: "plan", command: "create task: Safety test task" },
  fetchImpl: async () => { throw new Error(privateDetail); }
});
assert.equal(networkFailure.statusCode, 502);
assert.doesNotMatch(JSON.stringify(networkFailure.body), /PRIVATE_CLICKUP_DIAGNOSTIC_DO_NOT_LEAK/);

console.log("PASS: operator API safety tests (8 groups)");
