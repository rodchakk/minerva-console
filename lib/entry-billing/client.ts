import "server-only";

import { createClient } from "@supabase/supabase-js";
import { entryBillingBridgeUrl } from "@/lib/entry-billing/bridge";

export function createEntryBillingServiceClient() {
  const serviceRoleKey = process.env.ENTRY_BILLING_SERVICE_ROLE_KEY;
  if (!process.env.ENTRY_BILLING_SUPABASE_URL || !serviceRoleKey) {
    throw new Error("Entry Billing local bridge is not configured.");
  }
  // http://127.0.0.1 in the laboratory, or the exactly named hosted project.
  const url = entryBillingBridgeUrl();
  if (!url) {
    throw new Error("Entry Billing bridge must use a loopback HTTP URL or the approved hosted origin.");
  }
  return createClient(url, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}
