import { test } from "node:test";
import assert from "node:assert/strict";

// Load the edge function with a minimal Deno stub and capture its request handler.
let handler: (req: Request) => Promise<Response>;
(globalThis as any).Deno = {
  env: { get: (k: string) => (k === "ALLOWED_ORIGINS" ? "https://myfinancetracker.us.com,https://www.myfinancetracker.us.com" : undefined) },
  serve: (h: typeof handler) => { handler = h; },
};
await import("../supabase/functions/fetch-stock-price/index.ts");

const url = "https://x.supabase.co/functions/v1/fetch-stock-price";
const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
const jwt = (payload: object) => `${b64({ alg: "HS256" })}.${b64(payload)}.sig`;

test("preflight only echoes allowed origins", async () => {
  const ok = await handler(new Request(url, { method: "OPTIONS", headers: { origin: "https://myfinancetracker.us.com" } }));
  assert.equal(ok.headers.get("access-control-allow-origin"), "https://myfinancetracker.us.com");
  const www = await handler(new Request(url, { method: "OPTIONS", headers: { origin: "https://www.myfinancetracker.us.com" } }));
  assert.equal(www.headers.get("access-control-allow-origin"), "https://www.myfinancetracker.us.com");
  for (const origin of ["https://evil.example", "https://mftfinancetracker.lovable.app", "http://localhost:8080"]) {
    const res = await handler(new Request(url, { method: "OPTIONS", headers: { origin } }));
    assert.equal(res.headers.get("access-control-allow-origin"), null, origin);
  }
});

test("rejects other methods and callers without a user", async () => {
  assert.equal((await handler(new Request(url, { method: "GET" }))).status, 405);
  // The public anon key is a valid JWT with role anon and no sub.
  const anon = await handler(new Request(url, {
    method: "POST",
    headers: { authorization: `Bearer ${jwt({ role: "anon" })}` },
    body: JSON.stringify({ symbol: "AAPL" }),
  }));
  assert.equal(anon.status, 401);
});

test("a signed-in user gets past auth to input validation", async () => {
  const res = await handler(new Request(url, {
    method: "POST",
    headers: { authorization: `Bearer ${jwt({ sub: "user-1", role: "authenticated" })}`, origin: "https://myfinancetracker.us.com" },
    body: "not json",
  }));
  assert.equal(res.status, 400);
  assert.equal(res.headers.get("access-control-allow-origin"), "https://myfinancetracker.us.com");
});
