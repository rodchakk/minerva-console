"use client";

import { useState } from "react";
import { Landmark, Pencil, Plus } from "lucide-react";
import { saveEntryBillingBankAccountAction } from "@/features/entry/billing/actions";
import { BillingActionForm } from "@/features/entry/billing/BillingActionForm";
import { HONDURAN_BANKS, bankName } from "@/features/entry/billing/bankCatalog";

type Account = {
  treasury_account_id: string;
  bank_code: string | null;
  label: string;
  holder_name: string | null;
  account_number: string | null;
  account_type: "savings" | "checking" | null;
  currency: string;
  active: boolean;
  display_order: number;
  receiving_ready: boolean;
};
type Props = { communityId: string; accounts: Account[] | null };

const inputClass = "h-10 w-full rounded-lg border border-white/10 bg-black/20 px-3 text-sm text-white outline-none focus:border-violet-400";
const buttonClass = "inline-flex min-h-10 items-center justify-center whitespace-nowrap rounded-lg bg-violet-500 px-4 text-sm font-semibold text-white hover:bg-violet-400 focus-visible:outline focus-visible:outline-2 focus-visible:outline-violet-300 disabled:cursor-not-allowed disabled:opacity-50";
const ghostButton = "inline-flex min-h-9 items-center gap-2 whitespace-nowrap rounded-lg border border-white/10 px-3 text-sm text-zinc-300 hover:bg-white/5";
const TYPE: Record<string, string> = { savings: "Savings", checking: "Checking" };
const last4 = (n: string | null) => (n ?? "").replace(/\D/g, "").slice(-4);

/**
 * Receiving bank accounts residents see on the transfer screen. Only active,
 * fully described accounts are shown to residents; nothing is shown when none
 * is configured. Balances and internal treasury data never leave ENTRY.
 */
export function BankAccountsPanel({ communityId, accounts }: Props) {
  const [editing, setEditing] = useState<string | "new" | null>(null);
  if (accounts === null) {
    return <section className="rounded-xl border border-amber-300/20 bg-amber-300/[0.06] p-4 text-sm text-amber-100">Receiving bank accounts are unavailable on this ENTRY bridge.</section>;
  }
  const visible = accounts.filter((a) => a.active && a.receiving_ready).length;
  return (
    <section className="rounded-xl border border-white/10 bg-[#24202B] p-5" aria-labelledby="bank-accounts-title">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="bank-accounts-title" className="text-lg font-semibold text-white">Receiving bank accounts</h2>
          <p className="mt-1 max-w-2xl text-sm text-zinc-400">Residents see active accounts when they report a transfer. {visible === 0 ? "None is visible yet." : `${visible} visible to residents.`}</p>
        </div>
        {editing === null ? <button type="button" className={ghostButton} onClick={() => setEditing("new")}><Plus className="size-4" aria-hidden="true" />Add account</button> : null}
      </div>

      {accounts.length ? (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead className="text-xs uppercase tracking-wide text-zinc-500"><tr><th className="py-2 pr-3 font-semibold">Bank</th><th className="py-2 pr-3 font-semibold">Holder</th><th className="py-2 pr-3 font-semibold">Account</th><th className="py-2 pr-3 font-semibold">Type</th><th className="py-2 pr-3 font-semibold">Status</th><th className="py-2" /></tr></thead>
            <tbody>{accounts.map((a) => (
              <tr key={a.treasury_account_id} className="border-t border-white/10 hover:bg-white/[0.03]">
                <td className="py-3 pr-3 text-white"><span className="inline-flex items-center gap-2"><Landmark className="size-4 text-violet-300" aria-hidden="true" />{a.bank_code ? bankName(a.bank_code) : a.label}</span></td>
                <td className="max-w-[220px] truncate py-3 pr-3 text-zinc-300">{a.holder_name ?? "—"}</td>
                <td className="py-3 pr-3 text-zinc-300">{a.account_number ? `•••• ${last4(a.account_number)}` : "—"}</td>
                <td className="py-3 pr-3 text-zinc-300">{a.account_type ? TYPE[a.account_type] : "—"}</td>
                <td className="py-3 pr-3">{!a.receiving_ready ? <span className="rounded-full bg-amber-300/15 px-2.5 py-1 text-[11px] font-semibold text-amber-200">Details missing</span> : a.active ? <span className="rounded-full bg-emerald-300/10 px-2.5 py-1 text-[11px] font-semibold text-emerald-200">Visible</span> : <span className="rounded-full bg-white/5 px-2.5 py-1 text-[11px] font-semibold text-zinc-400">Inactive</span>}</td>
                <td className="py-3 text-right"><button type="button" className={ghostButton} onClick={() => setEditing(a.treasury_account_id)} aria-label={`Edit ${a.label}`}><Pencil className="size-3.5" aria-hidden="true" />Edit</button></td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      ) : <p className="mt-4 rounded-lg border border-dashed border-white/10 p-4 text-sm text-zinc-400">No receiving account yet. Residents will be asked to confirm the bank details with the administration.</p>}

      {editing !== null ? <AccountForm communityId={communityId} account={accounts.find((a) => a.treasury_account_id === editing) ?? null} onClose={() => setEditing(null)} /> : null}
    </section>
  );
}

function AccountForm({ communityId, account, onClose }: { communityId: string; account: Account | null; onClose: () => void }) {
  return (
    <div className="mt-5 rounded-xl border border-white/10 bg-black/20 p-4">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h3 className="text-sm font-semibold text-white">{account ? "Edit bank account" : "Add bank account"}</h3>
        <button type="button" className="text-sm text-zinc-400 hover:text-white" onClick={onClose}>Cancel</button>
      </div>
      {account ? <p className="mb-3 text-xs text-zinc-500">Changing the bank or the number keeps the current account in history and creates a new one.</p> : null}
      <BillingActionForm action={saveEntryBillingBankAccountAction} className="grid gap-3 sm:grid-cols-2" submitLabel={account ? "Save account" : "Add account"} pendingLabel="Saving…" buttonClassName={buttonClass} buttonContainerClassName="sm:col-span-2">
        <input type="hidden" name="consoleCommunityId" value={communityId} />
        <input type="hidden" name="treasuryAccountId" value={account?.treasury_account_id ?? ""} />
        <label className="grid gap-1.5 text-xs text-zinc-300">Bank
          <select required name="bankCode" defaultValue={account?.bank_code ?? ""} className={inputClass}>
            <option value="" disabled>Choose a bank</option>
            {HONDURAN_BANKS.map((b) => <option key={b.code} value={b.code}>{b.name}</option>)}
          </select>
        </label>
        <label className="grid gap-1.5 text-xs text-zinc-300">Internal name
          <input required name="label" maxLength={120} defaultValue={account?.label ?? ""} placeholder="e.g. Main collections account" className={inputClass} />
        </label>
        <label className="grid gap-1.5 text-xs text-zinc-300">Account holder
          <input required name="holderName" maxLength={120} defaultValue={account?.holder_name ?? ""} autoComplete="off" className={inputClass} />
        </label>
        <label className="grid gap-1.5 text-xs text-zinc-300">Account number
          <input required name="accountNumber" maxLength={40} inputMode="numeric" defaultValue={account?.account_number ?? ""} autoComplete="off" className={inputClass} />
        </label>
        <label className="grid gap-1.5 text-xs text-zinc-300">Account type
          <select required name="accountType" defaultValue={account?.account_type ?? "savings"} className={inputClass}><option value="savings">Savings</option><option value="checking">Checking</option></select>
        </label>
        <label className="grid gap-1.5 text-xs text-zinc-300">Display order
          <input name="displayOrder" type="number" min={0} max={99} defaultValue={account?.display_order ?? 0} className={inputClass} />
        </label>
        <label className="grid gap-1.5 text-xs text-zinc-300">Visibility
          <select name="active" defaultValue={account && !account.active ? "false" : "true"} className={inputClass}><option value="true">Visible to residents</option><option value="false">Inactive (kept in history)</option></select>
        </label>
        <p className="self-end text-xs text-zinc-500">Currency: HNL</p>
      </BillingActionForm>
    </div>
  );
}
