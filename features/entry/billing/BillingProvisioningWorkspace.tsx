"use client";

import { useState } from "react";
import { AlertTriangle, Check, CheckCircle2, ChevronLeft, ChevronRight, CircleOff, Pencil, ShieldCheck } from "lucide-react";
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

type Props = { communityId: string; entryStatus: Record<string, unknown> | null; unavailable: boolean };
type Step = "general" | "units" | "personnel" | "opening" | "review";
type EditSection = Exclude<Step, "review">;
type Row = Record<string, unknown>;

const steps: Array<{ id: Step; label: string; short: string }> = [
  { id: "general", label: "General", short: "1" },
  { id: "units", label: "Units", short: "2" },
  { id: "personnel", label: "Personnel", short: "3" },
  { id: "opening", label: "Opening balances", short: "4" },
  { id: "review", label: "Review & activate", short: "5" },
];
const inputClass = "h-10 w-full rounded-lg border border-white/10 bg-black/20 px-3 text-sm text-white outline-none focus:border-violet-400";
const buttonClass = "min-h-10 rounded-lg bg-violet-500 px-4 text-sm font-semibold text-white hover:bg-violet-400 focus-visible:outline focus-visible:outline-2 focus-visible:outline-violet-300 disabled:opacity-50";
const capabilityOptions = [
  ["obligations.manage", "Manage obligations"], ["obligations.read", "Read obligations"],
  ["transfers.confirm", "Verify transfers"], ["bank.reconcile", "Reconcile bank"],
  ["cash.receive", "Receive cash"], ["cash.handover", "Cash handover"],
  ["cash.reconcile", "Reconcile cash"], ["payments.read_all", "Read all payments"],
  ["config.manage", "Manage configuration"], ["audit.read", "Read audit"],
  ["opening.manage", "Prepare opening balances"], ["opening.approve", "Approve opening balances"],
  ["opening.post", "Post opening balances"],
] as const;

function rows(value: unknown): Row[] { return Array.isArray(value) ? value.filter((item): item is Row => Boolean(item) && typeof item === "object") : []; }
function financialDateParts() { return Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: "America/Tegucigalpa", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date()).map((part) => [part.type, part.value])); }
function badge(ok: boolean, labels: [string,string] = ["Configured","Pending"]) { return <span className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${ok ? "bg-emerald-300/10 text-emerald-200" : "bg-amber-300/10 text-amber-100"}`}>{ok ? labels[0] : labels[1]}</span>; }

export function BillingProvisioningWorkspace({ communityId, entryStatus, unavailable }: Props) {
  const [step, setStep] = useState<Step>("general");
  const [editing, setEditing] = useState<Partial<Record<EditSection, boolean>>>({});
  const linked = entryStatus?.linked === true;
  const settings = entryStatus?.settings && typeof entryStatus.settings === "object" ? entryStatus.settings as Row : {};
  const mode = typeof settings.mode === "string" ? settings.mode : "disabled";
  const active = mode === "active";
  const unitRows = rows(entryStatus?.units), feeRules = rows(entryStatus?.fee_rules), staffRows = rows(entryStatus?.staff);
  const ledger = entryStatus?.ledger && typeof entryStatus.ledger === "object" ? entryStatus.ledger as Row : {};
  const localDate = financialDateParts();
  const defaultMonth = new Date(Date.UTC(Number(localDate.year), Number(localDate.month), 1)).toISOString().slice(0,10);
  const defaultMonthInput = defaultMonth.slice(0,7), defaultDate = `${localDate.year}-${localDate.month}-${localDate.day}`;
  const readiness: Record<Step, boolean> = {
    general: linked && feeRules.length > 0,
    units: unitRows.length > 0,
    personnel: staffRows.length > 0,
    opening: Boolean(ledger.opening_posted_count) || Boolean(ledger.opening_balance_cents),
    review: linked && feeRules.length > 0 && unitRows.length > 0 && staffRows.length > 0,
  };
  const complete = readiness.review;
  const index = steps.findIndex((item) => item.id === step);
  const setEdit = (section: EditSection, value: boolean) => setEditing((current) => ({ ...current, [section]: value }));

  if (unavailable) return <section role="alert" className="flex gap-3 rounded-xl border border-amber-300/20 bg-amber-300/[0.06] p-4 text-sm text-amber-100"><AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true"/><div><p className="font-semibold">Local ENTRY Finanzas bridge unavailable</p><p className="mt-1 text-amber-100/75">No configuration or activation action is available until the isolated loopback bridge is configured.</p></div></section>;

  if (!linked) return <section className="rounded-xl border border-white/10 bg-[#24202B] p-6"><div className="flex items-center justify-between gap-4"><div><p className="text-xs font-semibold uppercase tracking-[0.16em] text-violet-300">Step 1 · General</p><h2 className="mt-1 text-lg font-semibold text-white">Link this community to ENTRY Finanzas</h2><p className="mt-1 max-w-3xl text-sm leading-6 text-zinc-400">Use synthetic IDs from the local laboratory. Linking does not activate finance or generate charges.</p></div>{badge(false)}</div><BillingActionForm action={linkEntryBillingCommunityAction} className="mt-5 grid gap-3 md:grid-cols-3" submitLabel="Link local community" pendingLabel="Linking…" buttonClassName={buttonClass} buttonContainerClassName="flex items-end"><input type="hidden" name="consoleCommunityId" value={communityId}/><label className="grid gap-1.5 text-xs text-zinc-300">ENTRY community UUID<input required name="entryCommunityId" autoComplete="off" className={inputClass}/></label><label className="grid gap-1.5 text-xs text-zinc-300">ENTRY financial ADMIN UUID<input required name="entryActorId" autoComplete="off" className={inputClass}/></label></BillingActionForm></section>;

  return <div className="space-y-5">
    <section className="rounded-xl border border-white/10 bg-[#24202B] p-4">
      <div className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-xs text-zinc-400">Setup completeness</p><p className="mt-1 text-base font-semibold text-white">{complete ? "Configured" : "Configuration pending"}</p></div><div className="flex items-center gap-2">{badge(complete)}{badge(active,["Enabled","Disabled"])}</div></div>
      <nav className="mt-4 grid gap-2 md:grid-cols-5" aria-label="ENTRY Finanzas setup steps">{steps.map((item) => <button key={item.id} onClick={() => setStep(item.id)} aria-current={step===item.id?"step":undefined} className={`flex min-h-12 items-center gap-2 rounded-lg border px-3 text-left text-xs font-semibold transition ${step===item.id ? "border-violet-400/40 bg-violet-400/10 text-violet-100" : "border-white/10 text-zinc-400 hover:bg-white/[0.04]"}`}><span className={`grid size-6 shrink-0 place-items-center rounded-full ${readiness[item.id]?"bg-emerald-300/15 text-emerald-200":"bg-white/5 text-zinc-400"}`}>{readiness[item.id]?<Check className="size-3.5"/>:item.short}</span>{item.label}</button>)}</nav>
    </section>

    {step === "general" ? <SectionCard title="General" description="Finance identity, currency, timezone and monthly maintenance rule." ready={readiness.general} editing={Boolean(editing.general)} onEdit={() => setEdit("general",true)} onCancel={() => setEdit("general",false)}>
      <ReadGrid items={[["ENTRY community",String(entryStatus?.entry_community_id??"")],["Currency",String(settings.currency??"HNL")],["Financial timezone",String(settings.timezone??"America/Tegucigalpa")],["Automatic recurrence:",settings.recurrence_enabled===true?"Enabled":"Disabled by policy"],["Monthly rules",String(feeRules.length)],["Community projects","Optional · managed in ENTRY Admin"]]}/>
      {editing.general ? <><BillingActionForm action={publishEntryBillingFeeRuleAction} className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-5" submitLabel="Save monthly rule" pendingLabel="Saving rule…" buttonClassName={buttonClass} buttonContainerClassName="sm:col-span-2 xl:col-span-5"><input type="hidden" name="consoleCommunityId" value={communityId}/><label className="grid gap-1.5 text-xs text-zinc-300">Housing class<input name="housingClass" required maxLength={80} defaultValue="standard" className={inputClass}/></label><label className="grid gap-1.5 text-xs text-zinc-300">Effective month<input name="effectiveFrom" type="month" required defaultValue={defaultMonthInput} className={inputClass}/></label><label className="grid gap-1.5 text-xs text-zinc-300">Monthly amount (HNL)<input name="grossAmount" type="number" min="0.01" step="0.01" required className={inputClass}/></label><label className="grid gap-1.5 text-xs text-zinc-300">Due day<input name="dueDay" type="number" min={1} max={31} defaultValue={10} required className={inputClass}/></label><label className="grid gap-1.5 text-xs text-zinc-300">Concept key<input name="conceptKey" required maxLength={120} defaultValue="monthly_dues" className={inputClass}/></label></BillingActionForm><div className="mt-4 rounded-lg border border-white/10 p-3 text-xs text-zinc-400">Automatic monthly recurrence remains unavailable. Monthly charges require an explicit preview and confirmation in ENTRY Admin.</div></> : null}
    </SectionCard> : null}

    {step === "units" ? <SectionCard title="Units" description="Participation and future monthly terms for each financial unit." ready={readiness.units} editing={Boolean(editing.units)} onEdit={() => setEdit("units",true)} onCancel={() => setEdit("units",false)}>
      <div className="space-y-3">{unitRows.map((unit,index)=>{const id=String(unit.unit_account_id??"");const included=unit.billing_end===null;return <article key={id||index} className="rounded-lg border border-white/10 p-4"><div className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-sm font-medium text-white">Unit {id.slice(0,8)}</p><p className="mt-1 text-xs text-zinc-500">Starts {String(unit.billing_start)} · {included?"Included":`Ends ${String(unit.billing_end)}`}</p></div>{badge(included,["Included","Excluded"])}</div>{editing.units?<div className="mt-4 grid gap-3 lg:grid-cols-[auto_1fr]"><BillingActionForm action={setEntryBillingUnitParticipationAction} className="flex items-end" submitLabel={included?"Exclude next month":"Include next month"} pendingLabel="Saving…" buttonClassName="min-h-10 rounded-lg border border-white/10 px-3 text-xs text-zinc-200 hover:bg-white/5 disabled:opacity-50"><input type="hidden" name="consoleCommunityId" value={communityId}/><input type="hidden" name="unitAccountId" value={id}/><input type="hidden" name="effectiveMonth" value={defaultMonth}/><input type="hidden" name="included" value={String(!included)}/></BillingActionForm><BillingActionForm action={setEntryBillingUnitTermsAction} className="grid gap-2 sm:grid-cols-3" submitLabel="Save unit terms" pendingLabel="Saving terms…" buttonClassName="min-h-9 rounded-lg border border-violet-300/20 px-3 text-xs font-semibold text-violet-100 hover:bg-violet-300/10 disabled:opacity-50" buttonContainerClassName="sm:col-span-3"><input type="hidden" name="consoleCommunityId" value={communityId}/><input type="hidden" name="unitAccountId" value={id}/><label className="grid gap-1 text-[11px] text-zinc-400">Class<input name="housingClass" required defaultValue="standard" className={inputClass}/></label><label className="grid gap-1 text-[11px] text-zinc-400">Terms month<input name="effectiveFrom" type="month" required defaultValue={defaultMonthInput} className={inputClass}/></label><label className="grid gap-1 text-[11px] text-zinc-400">Custom amount (HNL)<input name="overrideCents" type="number" min="0.01" step="0.01" className={inputClass}/></label><input type="hidden" name="reason" value="Approved synthetic community finance terms"/></BillingActionForm></div>:null}</article>})}{!unitRows.length?<p className="rounded-lg border border-dashed border-white/10 p-6 text-center text-sm text-zinc-500">No financial units are linked.</p>:null}</div>
    </SectionCard> : null}

    {step === "personnel" ? <SectionCard title="Personnel" description="Verified financial principals and explicit least-privilege capabilities." ready={readiness.personnel} editing={Boolean(editing.personnel)} onEdit={() => setEdit("personnel",true)} onCancel={() => setEdit("personnel",false)}>
      <ul className="space-y-2">{staffRows.map((person,index)=><li key={String(person.user_id??index)} className="rounded-lg border border-white/10 p-3 text-xs text-zinc-300"><span className="font-mono">{String(person.user_id)}</span><span className="mt-1 block text-zinc-500">{Array.isArray(person.capabilities)?person.capabilities.map(String).join(", "):"No active capabilities"}</span></li>)}</ul>
      {editing.personnel?<BillingActionForm action={manageEntryBillingStaffAction} className="mt-5 space-y-3" submitLabel="Save financial staff" pendingLabel="Saving authorization…" buttonClassName={buttonClass}><input type="hidden" name="consoleCommunityId" value={communityId}/><div className="grid gap-3 sm:grid-cols-2"><label className="grid gap-1.5 text-xs text-zinc-300">ENTRY financial principal UUID<input name="subjectUserId" required autoComplete="off" className={inputClass}/></label><label className="grid gap-1.5 text-xs text-zinc-300">Membership state<select name="enabled" className={inputClass}><option value="true">Active</option><option value="false">Revoke</option></select></label></div><fieldset className="grid gap-2 rounded-lg border border-white/10 p-3 sm:grid-cols-2 lg:grid-cols-3"><legend className="px-1 text-xs text-zinc-300">Explicit capabilities</legend>{capabilityOptions.map(([value,label])=><label key={value} className="flex min-h-8 items-center gap-2 text-xs text-zinc-300"><input name="capabilities" value={value} type="checkbox" className="size-4 accent-violet-400"/>{label}</label>)}</fieldset></BillingActionForm>:null}
    </SectionCard> : null}

    {step === "opening" ? <SectionCard title="Opening balances" description="Prepare a validated batch; independent approval and posting remain in ENTRY." ready={readiness.opening} editing={Boolean(editing.opening)} onEdit={() => setEdit("opening",true)} onCancel={() => setEdit("opening",false)}>
      <ReadGrid items={[["Posted opening batches",String(ledger.opening_posted_count??0)],["Opening balance",`${(Number(ledger.opening_balance_cents??0)/100).toFixed(2)} HNL`],["Approval","Independent ENTRY actor required"],["Evidence","Source label and manifest retained"]]}/>
      {editing.opening?<BillingActionForm action={prepareEntryBillingOpeningAction} className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-5" submitLabel="Validate and prepare" pendingLabel="Preparing batch…" buttonClassName={buttonClass} buttonContainerClassName="flex items-end"><input type="hidden" name="consoleCommunityId" value={communityId}/><label className="grid gap-1.5 text-xs text-zinc-300">Unit<select name="unitAccountId" required className={inputClass}>{unitRows.map((unit,index)=><option key={String(unit.unit_account_id??index)} value={String(unit.unit_account_id??"")}>Unit {String(unit.unit_account_id??"").slice(0,8)}</option>)}</select></label><label className="grid gap-1.5 text-xs text-zinc-300">Cutoff date<input name="cutoffDate" type="date" required defaultValue={defaultDate} className={inputClass}/></label><label className="grid gap-1.5 text-xs text-zinc-300">Opening balance (HNL)<input name="openingAmount" type="number" min="0.01" step="0.01" required className={inputClass}/></label><label className="grid gap-1.5 text-xs text-zinc-300">Evidence label<input name="sourceLabel" required maxLength={200} className={inputClass}/></label></BillingActionForm>:null}
    </SectionCard> : null}

    {step === "review" ? <section className="rounded-xl border border-white/10 bg-[#24202B] p-6"><div className="flex items-start gap-3"><ShieldCheck className="mt-0.5 size-5 text-violet-300"/><div><h2 className="text-lg font-semibold text-white">Review & activate</h2><p className="mt-1 text-sm text-zinc-400">Configuration completeness and feature state are intentionally independent.</p></div></div><div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{steps.slice(0,4).map((item)=><div key={item.id} className="rounded-lg border border-white/10 bg-black/10 p-4"><p className="text-xs text-zinc-400">{item.label}</p><div className="mt-2">{badge(readiness[item.id])}</div></div>)}</div><div className="mt-5 rounded-xl border border-violet-300/20 bg-violet-300/[0.05] p-5"><div className="flex flex-wrap items-start justify-between gap-5"><div><p className="text-xs text-zinc-400">ENTRY Finanzas state</p><p className="mt-2 flex items-center gap-2 text-lg font-semibold text-white">{active?<CheckCircle2 className="size-4 text-emerald-300"/>:<CircleOff className="size-4 text-zinc-400"/>}{active?"Enabled":mode==="settlement_only"?"Settlement only":"Disabled"}</p><p className="mt-2 max-w-2xl text-xs leading-5 text-zinc-400">Activation never generates charges. Disabling preserves balances, receipts and audit history. Automatic recurrence remains disabled.</p></div><BillingActionForm action={setEntryBillingEnabledAction} className="max-w-sm space-y-2" submitLabel={active?"Disable ENTRY Finanzas":"Enable ENTRY Finanzas"} pendingLabel={active?"Disabling…":"Enabling…"} buttonClassName={`h-10 rounded-lg px-4 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-50 ${active?"border border-rose-300/20 bg-rose-300/10 text-rose-100":"bg-violet-500 text-white"}`}><input type="hidden" name="consoleCommunityId" value={communityId}/><input type="hidden" name="enabled" value={String(!active)}/><input type="hidden" name="confirmation" value={active?"disable":"enable"}/>{!complete&&!active?<p className="text-xs text-amber-200">Configuration is incomplete. The backend will enforce activation requirements.</p>:null}</BillingActionForm></div></div><details className="mt-5 rounded-lg border border-white/10 bg-black/10 p-4"><summary className="cursor-pointer text-sm font-semibold text-zinc-200">ENTRY ledger summary</summary><pre className="mt-3 max-h-56 overflow-auto text-xs text-zinc-400">{JSON.stringify(ledger,null,2)}</pre></details></section> : null}

    <div className="flex items-center justify-between"><button disabled={index===0} onClick={()=>setStep(steps[Math.max(0,index-1)].id)} className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-white/10 px-3 text-sm text-zinc-300 disabled:opacity-30"><ChevronLeft className="size-4"/>Previous</button><p className="text-xs text-zinc-500">Step {index+1} of 5</p><button disabled={index===steps.length-1} onClick={()=>setStep(steps[Math.min(steps.length-1,index+1)].id)} className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-white/10 px-3 text-sm text-zinc-300 disabled:opacity-30">Next<ChevronRight className="size-4"/></button></div>
  </div>;
}

function SectionCard({ title, description, ready, editing, onEdit, onCancel, children }: { title:string; description:string; ready:boolean; editing:boolean; onEdit:()=>void; onCancel:()=>void; children:React.ReactNode }) {
  return <section className="rounded-xl border border-white/10 bg-[#24202B] p-6"><div className="flex flex-wrap items-start justify-between gap-4"><div><h2 className="text-lg font-semibold text-white">{title}</h2><p className="mt-1 text-sm leading-6 text-zinc-400">{description}</p></div><div className="flex items-center gap-2">{badge(ready)}<button onClick={editing?onCancel:onEdit} className="inline-flex min-h-9 items-center gap-2 rounded-lg border border-white/10 px-3 text-xs font-semibold text-zinc-200 hover:bg-white/5"><Pencil className="size-3.5"/>{editing?"Finish editing":"Edit section"}</button></div></div><div className="mt-5">{children}</div></section>;
}
function ReadGrid({items}:{items:Array<[string,string]>}) { return <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{items.map(([label,value])=><div key={label} className="rounded-lg border border-white/10 bg-black/10 p-4"><dt className="text-xs text-zinc-500">{label}</dt><dd className="mt-1 break-words text-sm font-medium text-zinc-200">{value}</dd></div>)}</dl>; }
