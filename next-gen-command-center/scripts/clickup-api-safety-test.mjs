import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = await readFile(new URL("../api/command-center.js", import.meta.url), "utf8");

function responseMock() {
  return {
    statusCode: 200,
    headers: {},
    body: null,
    setHeader(name, value) { this.headers[name.toLowerCase()] = value; },
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; }
  };
}

async function invoke({
  method = "GET",
  headers = { "x-command-center-key": "test-access-key" },
  env = { COMMAND_CENTER_ACCESS_KEY: "test-access-key", CLICKUP_API_TOKEN: "test-clickup-token" },
  fetchImpl = async () => ({ ok: true, status: 200, json: async () => ({ tasks: [] }) })
} = {}) {
  const executable = source.replace("export default async function handler", "async function handler");
  const handler = new Function("process", "fetch", executable + "\nreturn handler;")({ env }, fetchImpl);
  const res = responseMock();
  await handler({ method, headers }, res);
  return res;
}

const noCache = "private, no-store, max-age=0";

const wrongMethod = await invoke({ method: "POST" });
assert.equal(wrongMethod.statusCode, 405);
assert.equal(wrongMethod.headers.allow, "GET");
assert.equal(wrongMethod.headers["cache-control"], noCache);
assert.equal(wrongMethod.headers["x-content-type-options"], "nosniff");

const noAccessKey = await invoke({ env: { CLICKUP_API_TOKEN: "test-token" } });
assert.equal(noAccessKey.statusCode, 503);
assert.equal(noAccessKey.headers["cache-control"], noCache);

const unauthorized = await invoke({ headers: { "x-command-center-key": "wrong-key" } });
assert.equal(unauthorized.statusCode, 401);
assert.equal(unauthorized.headers["cache-control"], noCache);

const noClickUpToken = await invoke({ env: { COMMAND_CENTER_ACCESS_KEY: "test-access-key" } });
assert.equal(noClickUpToken.statusCode, 503);
assert.equal(noClickUpToken.headers["cache-control"], noCache);

let calls = 0;
const success = await invoke({ fetchImpl: async () => {
  calls++;
  return { ok: true, status: 200, json: async () => ({ tasks: [] }) };
} });
assert.equal(success.statusCode, 200);
assert.equal(success.headers["cache-control"], noCache);
assert.equal(Object.keys(success.body.lists).length, 7);
assert.equal(calls, 7);
assert.equal(success.body.mode, "read-only");

const secret = "private upstream body with internal task details";
const upstreamFailure = await invoke({ fetchImpl: async () => ({
  ok: false, status: 403, json: async () => ({ error: secret })
}) });
assert.equal(upstreamFailure.statusCode, 502);
assert.equal(upstreamFailure.headers["cache-control"], noCache);
assert.equal(JSON.stringify(upstreamFailure.body).includes(secret), false);

const networkFailure = await invoke({ fetchImpl: async () => { throw new Error(secret); } });
assert.equal(networkFailure.statusCode, 502);
assert.equal(networkFailure.headers["cache-control"], noCache);
assert.equal(JSON.stringify(networkFailure.body).includes(secret), false);

console.log("PASS: ClickUp Operations API safety tests (7 groups)");
