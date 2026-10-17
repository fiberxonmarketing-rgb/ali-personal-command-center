import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = await readFile(new URL("../api/tracker.js", import.meta.url), "utf8");
const executableSource = source.replace("export default async function handler", "async function handler");
assert.notEqual(executableSource, source, "tracker handler export must be found");

function responseMock() {
  return {
    statusCode: 200,
    headers: {},
    body: undefined,
    status(code) { this.statusCode = code; return this; },
    setHeader(name, value) { this.headers[name] = value; },
    json(value) { this.body = value; return this; },
  };
}

async function invoke({ method = "GET", env = {}, headers = {}, fetchImpl = async () => {
  throw new Error("Unexpected provider request");
} } = {}) {
  const handler = new Function("process", "fetch", executableSource + "\nreturn handler;")(
    { env }, fetchImpl
  );
  const res = responseMock();
  await handler({ method, headers }, res);
  return res;
}

const noMethod = await invoke({ method: "POST" });
assert.equal(noMethod.statusCode, 405);
assert.equal(noMethod.headers.Allow, "GET");

const missingServerKey = await invoke({ env: { GOOGLE_REFRESH_TOKEN: "refresh" } });
assert.equal(missingServerKey.statusCode, 503);
assert.equal(missingServerKey.body.error, "Tracker access is not configured.");
assert.equal(missingServerKey.headers["Cache-Control"], "private, no-store, max-age=0");

const env = {
  COMMAND_CENTER_ACCESS_KEY: "test-server-key",
  GOOGLE_REFRESH_TOKEN: "test-refresh-token",
  GOOGLE_CLIENT_ID: "test-client-id",
  GOOGLE_CLIENT_SECRET: "test-client-secret",
};
let providerCalls = 0;
const noProviderCalls = async () => { providerCalls += 1; throw new Error("Provider must not be called"); };

const missingKey = await invoke({ env, fetchImpl: noProviderCalls });
assert.equal(missingKey.statusCode, 401);
assert.equal(missingKey.body.error, "Unauthorized");
assert.equal(providerCalls, 0);

const wrongKey = await invoke({ env, headers: { "x-command-center-key": "wrong" }, fetchImpl: noProviderCalls });
assert.equal(wrongKey.statusCode, 401);
assert.equal(providerCalls, 0);

const authorizedWithoutOAuth = await invoke({
  env: { COMMAND_CENTER_ACCESS_KEY: "test-server-key" },
  headers: { "x-command-center-key": "test-server-key" },
});
assert.equal(authorizedWithoutOAuth.statusCode, 503);

const calls = [];
const mockFetch = async (url, options = {}) => {
  calls.push({ url: String(url), options });
  if (String(url).includes("oauth2.googleapis.com/token")) {
    return { ok: true, status: 200, json: async () => ({ access_token: "mock-access-token" }) };
  }
  if (String(url).includes("sheets.googleapis.com") && !String(url).includes("/values/")) {
    return {
      ok: true, status: 200,
      json: async () => ({ sheets: [{ properties: { sheetId: 7, title: "Scholarships" } }] }),
    };
  }
  if (String(url).includes("/values/")) {
    return {
      ok: true, status: 200,
      json: async () => ({ values: [
        ["Company", "Application Date", "Notes", "Response (drop down list)"],
        ["Mock Scholarship", "2099-01-01", "", "Not started"],
      ] }),
    };
  }
  throw new Error("Unexpected mocked URL: " + url);
};

const authorized = await invoke({
  env,
  headers: { "x-command-center-key": "test-server-key" },
  fetchImpl: mockFetch,
});
assert.equal(authorized.statusCode, 200);
assert.equal(authorized.body.ok, true);
assert.equal(authorized.body.private, true);
assert.equal(authorized.body.priorities[0].title, "Mock Scholarship");
assert.equal(calls.length, 3, "authorized request should call only mocked OAuth/Sheets endpoints");
assert.ok(calls.every(call => call.options.cache === "no-store" || call.url.includes("oauth2.googleapis.com/token")));
assert.equal(JSON.stringify(authorized.body).includes("mock-access-token"), false);

const providerFailure = await invoke({
  env,
  headers: { "x-command-center-key": "test-server-key" },
  fetchImpl: async () => ({ ok: false, status: 400, json: async () => ({ error: "sensitive provider detail" }) }),
});
assert.equal(providerFailure.statusCode, 502);
assert.equal(providerFailure.body.error, "Google OAuth token refresh failed");
assert.equal(JSON.stringify(providerFailure.body).includes("sensitive provider detail"), false);

console.log("PASS: tracker API access-control tests (8 groups)");
