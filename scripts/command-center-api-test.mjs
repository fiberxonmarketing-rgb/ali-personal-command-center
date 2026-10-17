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
  const handler = new Function("process", "fetch", executable + "\nreturn handler;")(
    { env }, fetchImpl
  );
  const res = responseMock();
  await handler({ method, headers }, res);
  return res;
}

const noCache = "private, no-store, max-age=0";

const methodRejected = await invoke({ method: "POST" });
assert.equal(methodRejected.statusCode, 405);
assert.equal(methodRejected.headers.allow, "GET");
assert.equal(methodRejected.headers["cache-control"], noCache);

const missingAccessKey = await invoke({ env: { CLICKUP_API_TOKEN: "test-token" } });
assert.equal(missingAccessKey.statusCode, 500);
assert.equal(missingAccessKey.headers["cache-control"], noCache);

const unauthorized = await invoke({ headers: { "x-command-center-key": "wrong" } });
assert.equal(unauthorized.statusCode, 401);
assert.equal(unauthorized.headers["cache-control"], noCache);

const missingClickUpToken = await invoke({ env: { COMMAND_CENTER_ACCESS_KEY: "test-access-key" } });
assert.equal(missingClickUpToken.statusCode, 500);
assert.equal(missingClickUpToken.headers["cache-control"], noCache);

let fetchCalls = 0;
const success = await invoke({ fetchImpl: async () => {
  fetchCalls++;
  return { ok: true, status: 200, json: async () => ({ tasks: [] }) };
} });
assert.equal(success.statusCode, 200);
assert.equal(success.headers["cache-control"], noCache);
assert.equal(Object.keys(success.body.lists).length, 7);
assert.equal(fetchCalls, 7);

const secretUpstreamDetail = "private upstream body with secret diagnostic";
const failedUpstream = await invoke({ fetchImpl: async () => ({
  ok: false,
  status: 403,
  json: async () => ({ error: secretUpstreamDetail })
}) });
assert.equal(failedUpstream.statusCode, 502);
assert.equal(failedUpstream.headers["cache-control"], noCache);
assert.equal(JSON.stringify(failedUpstream.body).includes(secretUpstreamDetail), false);
assert.equal(failedUpstream.body.error, "ClickUp request failed. Check the connection and try again.");

const networkFailure = await invoke({ fetchImpl: async () => { throw new Error(secretUpstreamDetail); } });
assert.equal(networkFailure.statusCode, 502);
assert.equal(networkFailure.headers["cache-control"], noCache);
assert.equal(JSON.stringify(networkFailure.body).includes(secretUpstreamDetail), false);

console.log("PASS: command-center API safety tests (7 groups)");
