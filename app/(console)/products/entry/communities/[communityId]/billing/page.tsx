import Link from "next/link";
import { ArrowLeft, WalletCards } from "lucide-react";
import { requireSuperadmin } from "@/features/auth/requireSuperadmin";
import { getCommunityWithProgress } from "@/features/entry/communities/queries";
import { createEntryBillingServiceClient } from "@/lib/entry-billing/client";
import { BillingProvisioningWorkspace } from "@/features/entry/billing/BillingProvisioningWorkspace";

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
  try {
    const client = createEntryBillingServiceClient();
    const { data, error } = await client.rpc("entry_billing_console_status_v1", {
      p_console_community_id: community.id,
      p_console_actor_id: user.id,
    });
    if (error) unavailable = true;
    else if (data && typeof data === "object" && !Array.isArray(data)) status = data as Record<string, unknown>;
  } catch {
    unavailable = true;
  }

  return (
    <main className="mx-auto w-full max-w-6xl space-y-6 px-4 py-6 sm:px-6">
      <Link href={`/products/entry/communities/${community.id}`} className="inline-flex min-h-10 items-center gap-2 rounded-lg px-2 text-sm font-semibold text-[var(--console-text-muted)] hover:bg-white/5 hover:text-[var(--console-text)]">
        <ArrowLeft aria-hidden="true" className="h-4 w-4" /> Community operations
      </Link>
      <header className="flex items-start gap-4">
        <span className="grid size-11 shrink-0 place-items-center rounded-xl border border-violet-400/20 bg-violet-400/10 text-violet-200"><WalletCards aria-hidden="true" className="size-5" /></span>
        <div><p className="text-xs font-semibold uppercase tracking-[0.16em] text-violet-300">ENTRY Finanzas</p><h1 className="mt-1 text-2xl font-semibold text-white">{community.name}</h1><p className="mt-1 text-sm text-zinc-400">Five-step finance setup. Configuration completeness is separate from activation; the ENTRY ledger remains authoritative.</p></div>
      </header>
      <BillingProvisioningWorkspace communityId={community.id} entryStatus={status} unavailable={unavailable} />
    </main>
  );
}
