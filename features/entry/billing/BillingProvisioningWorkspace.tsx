import { AlertTriangle, CheckCircle2, CircleOff, ShieldCheck } from "lucide-react";
import {
  linkEntryBillingCommunityAction,
  manageEntryBillingStaffAction,
  prepareEntryBillingOpeningAction,
  publishEntryBillingFeeRuleAction,
  setEntryBillingEnabledAction,
  setEntryBillingUnitParticipationAction,
  setEntryBillingUnitTermsAction,
} from "@/features/entry/billing/actions";
import { BillingActionForm } from "@/features/entry/billing/BillingActionForm";

type BillingProvisioningWorkspaceProps = {
  communityId: string;
  entryStatus: Record<string, unknown> | null;
  unavailable: boolean;
};

function count(value: unknown) {
  return Array.isArray(value) ? value.length : 0;
}
function rows(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value) ? value.filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === "object") : [];
}

const inputClass = "h-10 w-full rounded-lg border border-white/10 bg-black/20 px-3 text-sm text-white outline-none focus:border-violet-400";
const buttonClass = "min-h-10 rounded-lg bg-violet-500 px-4 text-sm font-semibold text-white hover:bg-violet-400 focus-visible:outline focus-visible:outline-2 focus-visible:outline-violet-300";
const capabilityOptions = [
  ["obligations.manage", "Manage obligations"], ["obligations.read", "Read obligations"],
  ["transfers.confirm", "Verify transfers"], ["bank.reconcile", "Reconcile bank"],
  ["cash.receive", "Receive cash"], ["cash.handover", "Cash handover"],
  ["cash.reconcile", "Reconcile cash"], ["payments.read_all", "Read all payments"],
  ["config.manage", "Manage configuration"], ["audit.read", "Read audit"],
  ["opening.manage", "Prepare opening balances"], ["opening.approve", "Approve opening balances"],
  ["opening.post", "Post opening balances"],
] as const;

function financialDateParts() {
  return Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Tegucigalpa",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(new Date()).map((part) => [part.type, part.value]),
  );
}

export function BillingProvisioningWorkspace({ communityId, entryStatus, unavailable }: BillingProvisioningWorkspaceProps) {
  const linked = entryStatus?.linked === true;
  const settings = entryStatus?.settings && typeof entryStatus.settings === "object" ? entryStatus.settings as Record<string, unknown> : {};
  const mode = typeof settings.mode === "string" ? settings.mode : "disabled";
  const active = mode === "active";
  const units = count(entryStatus?.units);
  const rules = count(entryStatus?.fee_rules);
  const staff = count(entryStatus?.staff);
  const unitRows = rows(entryStatus?.units);
  const staffRows = rows(entryStatus?.staff);
  const localDate = financialDateParts();
  const effectiveMonth = new Date(Date.UTC(Number(localDate.year), Number(localDate.month), 1));
  const defaultMonth = effectiveMonth.toISOString().slice(0, 10);
  const defaultMonthInput = defaultMonth.slice(0, 7);
  const defaultDate = `${localDate.year}-${localDate.month}-${localDate.day}`;
  const ledger = entryStatus?.ledger && typeof entryStatus.ledger === "object" ? entryStatus.ledger as Record<string, unknown> : {};

  return (
    <div className="space-y-4">
      {unavailable ? (
        <section role="alert" className="flex gap-3 rounded-xl border border-amber-300/20 bg-amber-300/[0.06] p-4 text-sm text-amber-100"><AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" /><div><p className="font-semibold">Local ENTRY Billing bridge unavailable</p><p className="mt-1 text-amber-100/75">This page is not connected to a local ENTRY service-role bridge. No activation action is available until the loopback bridge is configured.</p></div></section>
      ) : null}

      {!linked && !unavailable ? (
        <section className="rounded-xl border border-white/10 bg-[#24202B] p-5">
          <h2 className="text-base font-semibold text-white">Link this community to ENTRY</h2>
          <p className="mt-1 max-w-3xl text-sm leading-6 text-zinc-400">Use only synthetic IDs from the local ENTRY laboratory. The selected ENTRY identity must already be an active ADMIN with financial configuration authority in that community.</p>
          <BillingActionForm action={linkEntryBillingCommunityAction} className="mt-4 grid gap-3 md:grid-cols-3" submitLabel="Link local community" pendingLabel="Linking…" buttonClassName={buttonClass} buttonContainerClassName="flex items-end">
            <input type="hidden" name="consoleCommunityId" value={communityId} />
            <label className="grid gap-1.5 text-xs text-zinc-300">ENTRY community UUID<input required name="entryCommunityId" autoComplete="off" className="h-10 rounded-lg border border-white/10 bg-black/20 px-3 font-mono text-xs text-white outline-none focus:border-violet-400" /></label>
            <label className="grid gap-1.5 text-xs text-zinc-300">ENTRY financial ADMIN UUID<input required name="entryActorId" autoComplete="off" className="h-10 rounded-lg border border-white/10 bg-black/20 px-3 font-mono text-xs text-white outline-none focus:border-violet-400" /></label>
          </BillingActionForm>
        </section>
      ) : null}

      {linked ? (
        <>
          <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <article className="rounded-xl border border-white/10 bg-[#24202B] p-4"><p className="text-xs text-zinc-400">Billing mode</p><p className="mt-2 flex items-center gap-2 text-lg font-semibold text-white">{active ? <CheckCircle2 className="size-4 text-emerald-300" aria-hidden="true" /> : <CircleOff className="size-4 text-zinc-400" aria-hidden="true" />}{active ? "Active" : mode === "settlement_only" ? "Settlement only" : "Disabled"}</p></article>
            <article className="rounded-xl border border-white/10 bg-[#24202B] p-4"><p className="text-xs text-zinc-400">Included units</p><p className="mt-2 text-lg font-semibold text-white">{units}</p></article>
            <article className="rounded-xl border border-white/10 bg-[#24202B] p-4"><p className="text-xs text-zinc-400">Monthly fee rules</p><p className="mt-2 text-lg font-semibold text-white">{rules}</p></article>
            <article className="rounded-xl border border-white/10 bg-[#24202B] p-4"><p className="text-xs text-zinc-400">Financial staff</p><p className="mt-2 text-lg font-semibold text-white">{staff}</p></article>
          </section>

          <section className="rounded-xl border border-white/10 bg-[#24202B] p-5">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div><h2 className="text-base font-semibold text-white">Feature toggle</h2><p className="mt-1 max-w-3xl text-sm leading-6 text-zinc-400">Disabling blocks new ordinary financial operations but preserves posted ledger history and evidence. Recurring generation is controlled separately.</p><p className="mt-2 text-xs text-zinc-500">Automatic recurrence: {settings.recurrence_enabled === true ? "enabled independently" : "disabled"}</p></div>
              <BillingActionForm action={setEntryBillingEnabledAction} className="max-w-sm space-y-2" submitLabel={active ? "Disable Billing" : "Enable Billing"} pendingLabel={active ? "Disabling…" : "Enabling…"} buttonClassName={`h-10 rounded-lg px-4 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-50 ${active ? "border border-rose-300/20 bg-rose-300/10 text-rose-100 hover:bg-rose-300/15" : "bg-violet-500 text-white hover:bg-violet-400"}`}>
                <input type="hidden" name="consoleCommunityId" value={communityId} />
                <input type="hidden" name="enabled" value={String(!active)} />
                <input type="hidden" name="confirmation" value={active ? "disable" : "enable"} />
                <p className="text-xs leading-5 text-zinc-400">{active ? "New ordinary Billing operations will stop; balances and history remain available." : "Activation does not generate charges. Monthly fees still require an explicit preview and confirmation in ENTRY Admin."}</p>
              </BillingActionForm>
            </div>
          </section>

          <section className="rounded-xl border border-white/10 bg-[#24202B] p-5">
            <div className="flex items-start gap-3"><ShieldCheck className="mt-0.5 size-4 text-violet-300" aria-hidden="true"/><div><h2 className="text-base font-semibold text-white">Monthly fee rule</h2><p className="mt-1 text-sm leading-6 text-zinc-400">Saved through the canonical ENTRY fee rule RPC. Configuration can be prepared while the feature is disabled.</p></div></div>
            <BillingActionForm action={publishEntryBillingFeeRuleAction} className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-5" submitLabel="Save monthly rule" pendingLabel="Saving rule…" buttonClassName={buttonClass} buttonContainerClassName="sm:col-span-2 xl:col-span-5">
              <input type="hidden" name="consoleCommunityId" value={communityId}/>
              <label className="grid gap-1.5 text-xs text-zinc-300">Housing class<input name="housingClass" required maxLength={80} defaultValue="standard" className={inputClass}/></label>
              <label className="grid gap-1.5 text-xs text-zinc-300">Effective month<input name="effectiveFrom" type="month" required defaultValue={defaultMonthInput} className={inputClass}/></label>
              <label className="grid gap-1.5 text-xs text-zinc-300">Monthly amount (HNL)<input name="grossAmount" type="number" min="0.01" step="0.01" inputMode="decimal" required className={inputClass}/></label>
              <label className="grid gap-1.5 text-xs text-zinc-300">Due day<input name="dueDay" type="number" min={1} max={31} defaultValue={10} required className={inputClass}/></label>
              <label className="grid gap-1.5 text-xs text-zinc-300">Concept key<input name="conceptKey" required maxLength={120} defaultValue="monthly_dues" className={inputClass}/></label>
            </BillingActionForm>
            <ul className="mt-4 space-y-1 text-xs text-zinc-400">{rows(entryStatus?.fee_rules).map((rule, index) => <li key={String(rule.id ?? index)}>{String(rule.housing_class)} · {String(rule.effective_from)} · {(Number(rule.gross_cents ?? 0) / 100).toFixed(2)} HNL · day {String(rule.due_day)}</li>)}</ul>
          </section>

          <section className="rounded-xl border border-white/10 bg-[#24202B] p-5">
            <h2 className="text-base font-semibold text-white">Participating units and monthly terms</h2>
            <p className="mt-1 text-sm leading-6 text-zinc-400">Participation changes only affect future months and are rejected if existing obligations conflict. Terms are versioned by the ENTRY engine.</p>
            <div className="mt-4 space-y-3">{unitRows.map((unit, index) => {
              const unitId = String(unit.unit_account_id ?? "");
              const included = unit.billing_end === null;
              return <article key={unitId || index} className="grid gap-3 rounded-lg border border-white/10 p-3 md:grid-cols-[1fr_1fr_2fr] md:items-center">
                <div><p className="text-sm font-medium text-white">Unit {unitId.slice(0, 8)}</p><p className="text-xs text-zinc-500">Billing starts {String(unit.billing_start)}{included ? " · included" : ` · ends ${String(unit.billing_end)}`}</p></div>
                <BillingActionForm action={setEntryBillingUnitParticipationAction} className="flex flex-wrap items-end gap-2" submitLabel={included ? "Exclude next month" : "Include next month"} pendingLabel="Saving…" buttonClassName="min-h-10 rounded-lg border border-white/10 px-3 text-xs text-zinc-200 hover:bg-white/5 disabled:opacity-50">
                  <input type="hidden" name="consoleCommunityId" value={communityId}/><input type="hidden" name="unitAccountId" value={unitId}/><input type="hidden" name="effectiveMonth" value={defaultMonth}/><input type="hidden" name="included" value={String(!included)}/>
                </BillingActionForm>
                <BillingActionForm action={setEntryBillingUnitTermsAction} className="grid gap-2 sm:grid-cols-3" submitLabel="Save unit terms" pendingLabel="Saving terms…" buttonClassName="min-h-9 rounded-lg border border-violet-300/20 px-3 text-xs font-semibold text-violet-100 hover:bg-violet-300/10 disabled:opacity-50" buttonContainerClassName="sm:col-span-3">
                  <input type="hidden" name="consoleCommunityId" value={communityId}/><input type="hidden" name="unitAccountId" value={unitId}/>
                  <label className="grid gap-1 text-[11px] text-zinc-400">Class<input name="housingClass" required defaultValue="standard" className={inputClass}/></label>
                  <label className="grid gap-1 text-[11px] text-zinc-400">Terms month<input name="effectiveFrom" type="month" required defaultValue={defaultMonthInput} className={inputClass}/></label>
                  <label className="grid gap-1 text-[11px] text-zinc-400">Custom amount (HNL, optional)<input name="overrideCents" type="number" min="0.01" step="0.01" inputMode="decimal" className={inputClass}/></label>
                  <input type="hidden" name="reason" value="Approved synthetic community billing terms"/>
                </BillingActionForm>
              </article>;
            })}</div>
          </section>

          <section className="rounded-xl border border-white/10 bg-[#24202B] p-5">
            <h2 className="text-base font-semibold text-white">Financial staff and capabilities</h2>
            <p className="mt-1 text-sm leading-6 text-zinc-400">Only active, verified financial principals can be assigned. `grants.manage`, resident roles, and physical access roles are not assignable here.</p>
            <BillingActionForm action={manageEntryBillingStaffAction} className="mt-4 space-y-3" submitLabel="Save financial staff" pendingLabel="Saving authorization…" buttonClassName={buttonClass}>
              <input type="hidden" name="consoleCommunityId" value={communityId}/>
              <div className="grid gap-3 sm:grid-cols-2"><label className="grid gap-1.5 text-xs text-zinc-300">ENTRY financial principal UUID<input name="subjectUserId" required autoComplete="off" className={inputClass}/></label><label className="grid gap-1.5 text-xs text-zinc-300">Membership state<select name="enabled" className={inputClass}><option value="true">Active</option><option value="false">Revoke</option></select></label></div>
              <fieldset className="grid gap-2 rounded-lg border border-white/10 p-3 sm:grid-cols-2 lg:grid-cols-3"><legend className="px-1 text-xs text-zinc-300">Explicit capabilities</legend>{capabilityOptions.map(([value,label])=><label key={value} className="flex min-h-8 items-center gap-2 text-xs text-zinc-300"><input name="capabilities" value={value} type="checkbox" className="size-4 accent-violet-400"/>{label}</label>)}</fieldset>
            </BillingActionForm>
            <ul className="mt-4 space-y-1 text-xs text-zinc-400">{staffRows.map((person,index)=><li key={String(person.user_id ?? index)}>{String(person.user_id)} · {Array.isArray(person.capabilities) ? person.capabilities.map(String).join(", ") : "no active capabilities"}</li>)}</ul>
          </section>

          <section className="rounded-xl border border-white/10 bg-[#24202B] p-5">
            <h2 className="text-base font-semibold text-white">Opening balance preparation</h2>
            <p className="mt-1 text-sm leading-6 text-zinc-400">This prepares a validated batch only. Approval and posting remain separate ENTRY actions requiring independent authorized actors.</p>
            <BillingActionForm action={prepareEntryBillingOpeningAction} className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-5" submitLabel="Validate and prepare" pendingLabel="Preparing batch…" buttonClassName={buttonClass} buttonContainerClassName="flex items-end">
              <input type="hidden" name="consoleCommunityId" value={communityId}/>
              <label className="grid gap-1.5 text-xs text-zinc-300">Unit<select name="unitAccountId" required className={inputClass}>{unitRows.map((unit,index)=><option key={String(unit.unit_account_id ?? index)} value={String(unit.unit_account_id ?? "")}>Unit {String(unit.unit_account_id ?? "").slice(0,8)}</option>)}</select></label>
              <label className="grid gap-1.5 text-xs text-zinc-300">Cutoff date<input name="cutoffDate" type="date" required defaultValue={defaultDate} className={inputClass}/></label>
              <label className="grid gap-1.5 text-xs text-zinc-300">Opening balance (HNL)<input name="openingAmount" type="number" min="0.01" step="0.01" inputMode="decimal" required className={inputClass}/></label>
              <label className="grid gap-1.5 text-xs text-zinc-300">Evidence label<input name="sourceLabel" required maxLength={200} className={inputClass}/></label>
            </BillingActionForm>
          </section>

          <section className="rounded-xl border border-white/10 bg-[#24202B] p-5">
            <div className="flex items-start gap-3"><ShieldCheck className="mt-0.5 size-4 text-violet-300" aria-hidden="true"/><div><h2 className="text-base font-semibold text-white">ENTRY ledger summary</h2><p className="mt-1 text-sm leading-6 text-zinc-400">Monetary balances are served by the existing ENTRY ledger read model; this Console page does not store balances or generate obligations when toggled.</p></div></div>
            <p className="mt-4 text-xs text-zinc-500">ENTRY community: <code className="text-zinc-300">{String(entryStatus?.entry_community_id ?? "")}</code></p>
            <pre className="mt-3 max-h-56 overflow-auto rounded-lg bg-black/20 p-3 text-xs text-zinc-300" aria-label="ENTRY ledger totals">{JSON.stringify(ledger, null, 2)}</pre>
          </section>
        </>
      ) : null}
    </div>
  );
}
