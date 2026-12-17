import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { requireSuperadmin } from "@/features/auth/requireSuperadmin";
import { getCommunityWithProgress } from "@/features/entry/communities/queries";
import { createEntryBillingServiceClient } from "@/lib/entry-billing/client";
import { BillingProvisioningWorkspace } from "@/features/entry/billing/BillingProvisioningWorkspace";
import { BankAccountsPanel } from "@/features/entry/billing/BankAccountsPanel";

type BillingPageProps = { params: Promise<{ communityId: string }> };

export default async function CommunityBillingPage({ params }: BillingPageProps) {
  const { communityId } = await params;
  const [{ user }, community] = await Promise.all([
    requireSuperadmin(),
    getCommunityWithProgress(communityId),
  ]);
  if (!community) return <section className="rounded-xl border border-white/10 bg-white/[0.03] p-6 text-sm text-zinc-300">Community not found.</section>;

  let status: Record<string, unknown> | null = null;
  let unavailable = false;
  // R7-R5: receiving bank accounts; null when this bridge does not offer them yet.
  let bankAccounts: Parameters<typeof BankAccountsPanel>[0]["accounts"] = null;
  try {
    const client = createEntryBillingServiceClient();
    const args = { p_console_community_id: community.id, p_console_actor_id: user.id };
    // R7-R2 readable setup view; older bridges only expose the status read model.
    let { data, error } = await client.rpc("entry_billing_console_setup_v1", args);
    if (error && (error.code === "PGRST202" || error.code === "42883")) ({ data, error } = await client.rpc("entry_billing_console_status_v1", args));
    if (error) unavailable = true;
    else if (data && typeof data === "object" && !Array.isArray(data)) status = data as Record<string, unknown>;
    if (status?.linked === true) {
      const banks = await client.rpc("entry_billing_console_bank_accounts_v1", args);
      if (!banks.error && Array.isArray(banks.data?.accounts)) bankAccounts = banks.data.accounts;
    }
  } catch {
    unavailable = true;
  }

  return (
    <main className="mx-auto w-full max-w-6xl space-y-6 px-4 py-6 sm:px-6">
      <Link href={`/products/entry/communities/${community.id}`} className="inline-flex min-h-10 items-center gap-2 rounded-lg px-2 text-sm font-semibold text-[var(--console-text-muted)] hover:bg-white/5 hover:text-[var(--console-text)]">
        <ArrowLeft aria-hidden="true" className="h-4 w-4" /> All communities
      </Link>
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div><p className="text-xs font-semibold uppercase tracking-[0.16em] text-violet-300">MINERVA CONSOLE · ENTRY</p><h1 className="mt-1 text-3xl font-semibold text-white">{community.name}</h1><p className="mt-1 text-sm text-zinc-400">Manage community operations and product configuration.</p></div><span className="rounded-full bg-emerald-300/10 px-3 py-1.5 text-xs font-semibold text-emerald-200">Community active</span>
      </header>
      <nav className="flex gap-1 border-b border-white/10" aria-label="Community workspace"><Link href={`/products/entry/communities/${community.id}`} className="px-4 py-3 text-sm text-zinc-500">Overview</Link><span className="px-4 py-3 text-sm text-zinc-500">Setup</span><span className="px-4 py-3 text-sm text-zinc-500">Activity</span><span className="border-b-2 border-violet-400 px-4 py-3 text-sm font-semibold text-violet-200">ENTRY Finanzas</span></nav>
      <BillingProvisioningWorkspace communityId={community.id} entryStatus={status} unavailable={unavailable} />
      {!unavailable && status?.linked === true ? <BankAccountsPanel communityId={community.id} accounts={bankAccounts} /> : null}
    </main>
  );
}
