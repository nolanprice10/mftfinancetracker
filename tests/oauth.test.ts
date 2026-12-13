import { test } from "node:test";
import assert from "node:assert/strict";
import { enabledProviders, oauthErrorFromUrl } from "../src/lib/oauth.ts";

test("only providers enabled in Supabase are offered", () => {
  const ids = enabledProviders({ external: { google: true, apple: false, email: true } }).map((p) => p.id);
  assert.deepEqual(ids, ["google"]);
  // Apple's button appears as soon as it is switched on in Auth settings; order stays fixed.
  const both = enabledProviders({ external: { apple: true, google: true } }).map((p) => p.label);
  assert.deepEqual(both, ["Google", "Apple"]);
  assert.deepEqual(enabledProviders({ external: { github: true } }), []);
  // Settings endpoint down or unreadable: no OAuth buttons, email sign-in still works.
  assert.deepEqual(enabledProviders(null), []);
  assert.deepEqual(enabledProviders({}), []);
});

test("reads OAuth errors from query or hash", () => {
  assert.equal(oauthErrorFromUrl("?error=access_denied&error_description=User+cancelled", ""), "User cancelled");
  assert.equal(oauthErrorFromUrl("", "#error=server_error"), "server_error");
  assert.equal(oauthErrorFromUrl("?ref=abc", "#access_token=x"), null);
});
