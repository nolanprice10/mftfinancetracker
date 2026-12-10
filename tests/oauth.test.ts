import { test } from "node:test";
import assert from "node:assert/strict";
import { enabledProviders, oauthErrorFromUrl } from "../src/lib/oauth.ts";

test("only providers enabled in Supabase are offered", () => {
  const ids = enabledProviders({ external: { google: true, apple: false, email: true } }).map((p) => p.id);
  assert.deepEqual(ids, ["google"]);
  assert.deepEqual(enabledProviders(null), []);
  assert.deepEqual(enabledProviders({}), []);
});

test("reads OAuth errors from query or hash", () => {
  assert.equal(oauthErrorFromUrl("?error=access_denied&error_description=User+cancelled", ""), "User cancelled");
  assert.equal(oauthErrorFromUrl("", "#error=server_error"), "server_error");
  assert.equal(oauthErrorFromUrl("?ref=abc", "#access_token=x"), null);
});
