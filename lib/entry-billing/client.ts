import "server-only";

import { createClient } from "@supabase/supabase-js";

export function createEntryBillingServiceClient() {
  const url = process.env.ENTRY_BILLING_SUPABASE_URL;
  const serviceRoleKey = process.env.ENTRY_BILLING_SERVICE_ROLE_KEY;
  if (!url || !serviceRoleKey) {
    throw new Error("Entry Billing local bridge is not configured.");
  }
  const parsed = new URL(url);
  if (parsed.protocol !== "http:" || !["127.0.0.1", "localhost", "::1"].includes(parsed.hostname)) {
    throw new Error("Entry Billing bridge must use a loopback HTTP URL in this local build.");
  }
  return createClient(url, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}
