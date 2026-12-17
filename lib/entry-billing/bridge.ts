/**
 * Where Console may reach ENTRY Finanzas. Off unless the server is configured.
 *
 * - Isolated laboratory: a loopback HTTP address, as before.
 * - Hosted (staging or, after the director's GO, production): HTTPS only, and
 *   ENTRY_BILLING_HOSTED_ORIGIN must name exactly the same origin, so copying
 *   one variable can never point the service key at another project.
 */
export function entryBillingBridgeUrl(env: Record<string, string | undefined> = process.env): string | null {
  const value = env.ENTRY_BILLING_SUPABASE_URL;
  if (!value || !env.ENTRY_BILLING_SERVICE_ROLE_KEY) return null;
  let url: URL;
  try { url = new URL(value); } catch { return null; }
  if (url.username || url.password || url.search || url.hash) return null;
  if (url.protocol === "http:" && ["127.0.0.1", "localhost", "::1", "[::1]"].includes(url.hostname))
    return env.VERCEL_ENV === "production" ? null : value;
  if (url.protocol === "https:" && env.ENTRY_BILLING_HOSTED_ORIGIN === url.origin) return value;
  return null;
}

export const entryBillingConfigured = (env?: Record<string, string | undefined>) => entryBillingBridgeUrl(env) !== null;
