#!/usr/bin/env node
/**
 * Safety regression tests for the disabled legacy Google OAuth endpoints.
 * No network requests or OAuth credentials are used.
 */
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

async function loadHandler(relativePath) {
  const source = await readFile(path.join(root, relativePath), "utf8");
  // These legacy API handlers are CommonJS-compatible function bodies with a
  // single ESM default export. Evaluate only the repository-owned source.
  const normalized = source.replace(/^export default async function handler\(/, "async function handler(");
  assert.notEqual(normalized, source, `${relativePath}: expected default handler export`);
  return new Function(`return (${normalized.replace(/\n\s*$/, "")});`)();
}

function makeResponse() {
  return {
    statusCode: 200,
    headers: {},
    body: "",
    setHeader(name, value) { this.headers[name.toLowerCase()] = value; },
    status(code) { this.statusCode = code; return this; },
    send(body) { this.body = String(body); return this; },
    redirect(url) { this.redirectedTo = url; this.statusCode = 302; return this; },
  };
}

async function invoke(handler, method) {
  const res = makeResponse();
  await handler({ method, headers: {}, query: {} }, res);
  return res;
}

function assertSafeHeaders(name, res) {
  assert.match(res.headers["cache-control"] ?? "", /no-store/i, `${name}: Cache-Control must disable storage`);
  assert.equal(res.headers["referrer-policy"], "no-referrer", `${name}: Referrer-Policy`);
  assert.equal(res.headers["x-content-type-options"], "nosniff", `${name}: X-Content-Type-Options`);
  assert.doesNotMatch(res.body, /\b(?:access|refresh)[_-]?token\b["']?\s*[:=]\s*["']?[A-Za-z0-9._~-]{8,}|\bBearer\s+[A-Za-z0-9._~-]{8,}/i, `${name}: response must not expose token values`);
  assert.equal(res.redirectedTo, undefined, `${name}: endpoint must not redirect`);
}

const endpoints = [
  { name: "Google OAuth auth", path: "api/google/auth.js", extraHeaders: [] },
  {
    name: "Google OAuth callback",
    path: "api/google/callback.js",
    extraHeaders: [
      ["pragma", /no-cache/i],
      ["content-security-policy", /default-src 'none'/i],
    ],
  },
];

let checks = 0;
for (const endpoint of endpoints) {
  const handler = await loadHandler(endpoint.path);
  const get = await invoke(handler, "GET");
  assert.equal(get.statusCode, 410, `${endpoint.name}: GET must remain disabled (410)`);
  assertSafeHeaders(endpoint.name, get);
  for (const [header, pattern] of endpoint.extraHeaders) {
    assert.match(get.headers[header] ?? "", pattern, `${endpoint.name}: missing safe ${header}`);
  }
  checks++;

  const post = await invoke(handler, "POST");
  assert.equal(post.statusCode, 405, `${endpoint.name}: non-GET must return 405`);
  assert.equal(post.headers.allow, "GET", `${endpoint.name}: Allow must be GET`);
  assertSafeHeaders(endpoint.name, post);
  checks++;
}

console.log(`Legacy OAuth safety checks passed: ${checks}`);
