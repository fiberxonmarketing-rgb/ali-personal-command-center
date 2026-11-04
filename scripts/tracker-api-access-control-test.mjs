import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const source = await readFile(new URL("../api/tracker.js", import.meta.url), "utf8");
const dashboard = await readFile(new URL("../index.html", import.meta.url), "utf8");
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

test("tracker remains disabled until verified session authorization exists", async (t) => {
  const originalFetch = globalThis.fetch;
  let fetchCalls = 0;
  globalThis.fetch = async () => {
    fetchCalls += 1;
    throw new Error("Disabled tracker must not call external services");
  };

  try {
    await t.test("GET always returns an explanatory 503 without private data or outbound calls", async () => {
      for (const headers of [
        {},
        { "x-command-center-key": "wrong-token" },
        { "x-command-center-key": "expected-test-token" },
      ]) {
        fetchCalls = 0;
        const res = await invoke({ method: "GET", headers });
        assert.equal(res.statusCode, 503);
        assert.deepEqual(res.body, {
          ok: false,
          error: "Private tracker temporarily disabled until verified user-session authorization is available.",
        });
        assert.equal(res.headers["cache-control"], "private, no-store, max-age=0");
        assert.equal(fetchCalls, 0);
        assert.equal("priorities" in res.body, false);
        assert.equal("sheets" in res.body, false);
        assert.equal("spreadsheetId" in res.body, false);
      }
    });

    await t.test("non-GET requests remain rejected", async () => {
      fetchCalls = 0;
      const res = await invoke({ method: "POST", headers: {} });
      assert.equal(res.statusCode, 405);
      assert.equal(res.headers.allow, "GET");
      assert.equal(fetchCalls, 0);
    });
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("dashboard does not call the disabled tracker endpoint and explains the disabled state", () => {
  const start = dashboard.indexOf("async function refreshTracker(){");
  const end = dashboard.indexOf("\nfunction renderHome()", start);
  assert.notEqual(start, -1, "refreshTracker function must exist");
  assert.notEqual(end, -1, "refreshTracker function boundary must exist");
  const refreshTracker = dashboard.slice(start, end);

  assert.doesNotMatch(refreshTracker, /fetch\s*\(/, "disabled dashboard must not request /api/tracker");
  assert.match(
    refreshTracker,
    /Private tracker temporarily disabled until verified user-session authorization is available\./,
    "dashboard must explain why tracker data is unavailable",
  );
  assert.match(refreshTracker, /renderTrackerSnapshot\(\)/);
});
