// To offer another provider, add it here and enable it in Supabase > Authentication > Providers.
export const OAUTH_PROVIDERS = [
  { id: "google", label: "Google" },
  { id: "apple", label: "Apple" },
  // { id: "github", label: "GitHub" },
  // { id: "discord", label: "Discord" },
] as const;

export type OAuthProviderId = (typeof OAUTH_PROVIDERS)[number]["id"];

// Picks the providers switched on in Supabase, from the public GET /auth/v1/settings response.
export function enabledProviders(settings: unknown) {
  const external = (settings as { external?: Record<string, boolean> } | null)?.external ?? {};
  return OAUTH_PROVIDERS.filter((p) => external[p.id] === true);
}

// A failed or cancelled OAuth login comes back with ?error_description=... (or in the #hash).
export function oauthErrorFromUrl(search: string, hash: string) {
  for (const part of [search, hash.replace(/^#/, "")]) {
    const params = new URLSearchParams(part);
    const message = params.get("error_description") || params.get("error");
    if (message) return message.replace(/\+/g, " ");
  }
  return null;
}
