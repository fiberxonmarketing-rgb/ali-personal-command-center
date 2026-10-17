import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const source = await readFile(new URL("../api/tracker.js", import.meta.url), "utf8");
const dashboardSource = await readFile(new URL("../index.html", import.meta.url), "utf8");
const { default: handler } = await import(
  `data:text/javascript;charset=utf-8,${encodeURIComponent(source)}`
);

function responseRecorder() {
  return {
    statusCode: 200,
    headers: {},
    body: undefined,
    setHeader(name, value) { this.headers[name.toLowerCase()] = value; },
    status(code) { this.statusCode = code; return this; },
    json(value) { this.body = value; return this; },
  };
}

async function invoke(req) {
  const res = responseRecorder();
  await handler(req, res);
  return res;
}

const envKeys = [
  "COMMAND_CENTER_ACCESS_KEY",
  "GOOGLE_REFRESH_TOKEN",
  "GOOGLE_CLIENT_ID",
  "GOOGLE_CLIENT_SECRET",
];
const originalEnv = Object.fromEntries(envKeys.map((key) => [key, process.env[key]]));
const originalFetch = globalThis.fetch;
let fetchCalls = 0;

test("tracker API access-control regression tests", async (t) => {
  try {
    process.env.GOOGLE_REFRESH_TOKEN = "test-refresh";
    process.env.GOOGLE_CLIENT_ID = "test-client";
    process.env.GOOGLE_CLIENT_SECRET = "test-secret";
    globalThis.fetch = async () => {
      fetchCalls += 1;
      throw new Error("External fetch must not run for unauthorized requests");
    };

    await t.test("GET without configured command-center key fails closed before network calls", async () => {
      delete process.env.COMMAND_CENTER_ACCESS_KEY;
      fetchCalls = 0;
      const res = await invoke({ method: "GET", headers: {} });
      assert.equal(res.statusCode, 503);
      assert.deepEqual(res.body, { ok: false, error: "Tracker access is not configured." });
      assert.equal(fetchCalls, 0);
      assert.equal(res.headers["cache-control"], "private, no-store, max-age=0");
    });

    await t.test("missing and invalid keys are rejected before network calls", async () => {
      process.env.COMMAND_CENTER_ACCESS_KEY = "expected-test-token";
      for (const headers of [{}, { "x-command-center-key": "wrong-token" }]) {
        fetchCalls = 0;
        const res = await invoke({ method: "GET", headers });
        assert.equal(res.statusCode, 401);
        assert.deepEqual(res.body, { ok: false, error: "Unauthorized." });
        assert.equal(fetchCalls, 0);
        assert.equal("priorities" in res.body, false);
        assert.equal("sheets" in res.body, false);
        assert.equal("spreadsheetId" in res.body, false);
      }
    });

    await t.test("authorized key may proceed to mocked Google OAuth and Sheets", async () => {
      process.env.COMMAND_CENTER_ACCESS_KEY = "expected-test-token";
      fetchCalls = 0;
      globalThis.fetch = async (url) => {
        fetchCalls += 1;
        if (String(url) === "https://oauth2.googleapis.com/token") {
          return new Response(JSON.stringify({ access_token: "mock-access-token" }), {
            status: 200, headers: { "content-type": "application/json" },
          });
        }
        if (String(url).includes("sheets.googleapis.com/v4/spreadsheets/")) {
          return new Response(JSON.stringify({ sheets: [] }), {
            status: 200, headers: { "content-type": "application/json" },
          });
        }
        throw new Error("Unexpected outbound request");
      };
      const res = await invoke({
        method: "GET",
        headers: { "x-command-center-key": "expected-test-token" },
      });
      assert.equal(res.statusCode, 200);
      assert.equal(res.body.ok, true);
      assert.equal(res.body.private, true);
      assert.equal(fetchCalls, 2);
    });

    await t.test("non-GET requests remain rejected", async () => {
      fetchCalls = 0;
      const res = await invoke({ method: "POST", headers: {} });
      assert.equal(res.statusCode, 405);
      assert.equal(res.headers.allow, "GET");
      assert.equal(fetchCalls, 0);
    });

    await t.test("root dashboard uses the existing access-key header and explains missing-key state", async () => {
      assert.match(dashboardSource, /localStorage\\.getItem\\(ACCESS\\)/);
      assert.match(dashboardSource, /fetch\\("\/api\/tracker",\\{headers:\\{\\"X-Command-Center-Key\\":key\\}/);
      assert.match(dashboardSource, /Connect with your Command Center access key to load the private tracker\\./);
    });
  } finally {
    globalThis.fetch = originalFetch;
    for (const key of envKeys) {
      if (originalEnv[key] === undefined) delete process.env[key];
      else process.env[key] = originalEnv[key];
    }
  }
});
