export const SITE_NAME = "MyFinanceTracker";

// sessionStorage key: this tab opened a password-reset link (set in main.tsx).
export const RECOVERY_FLAG = "mft:password-recovery";

const normalizeSiteUrl = (raw: string) => raw.replace(/\/$/, "");

export const SITE_URL = normalizeSiteUrl(
  import.meta.env.VITE_SITE_URL || "https://myfinancetracker.us.com"
);

export const DEFAULT_OG_IMAGE = `${SITE_URL}/screenshots/dashboard-wide.png`;

export const buildCanonicalUrl = (path = "/") => {
  if (!path) return SITE_URL;
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  return `${SITE_URL}${normalizedPath}`;
};
