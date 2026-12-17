"use client";

import { useMemo, useRef, useState, useEffect } from "react";
import { AlertTriangle, CalendarDays, Check, CheckCircle2, ChevronLeft, ChevronRight, CircleOff, Database, Home, Lock, Pencil, Search, Settings2, ShieldCheck, Users, WalletCards } from "lucide-react";
import { setEntryBillingProjectsAction,
  linkEntryBillingCommunityAction,
  prepareEntryBillingOpeningBatchAction,
  publishEntryBillingFeeRuleAction,
  saveEntryBillingStaffAction,
  saveEntryBillingUnitsAction,
  setEntryBillingEnabledAction,
  setEntryBillingOpeningDecisionAction,
} from "@/features/entry/billing/actions";
import { BillingActionForm } from "@/features/entry/billing/BillingActionForm";

type Props = { communityId: string; entryStatus: Record<string, unknown> | null; unavailable: boolean };
type Step = "general" | "units" | "personnel" | "opening" | "review";
type EditSection = Exclude<Step, "review">;
type Row = Record<string, unknown>;
type FinancialRole = "none" | "financial_admin" | "treasurer" | "collector" | "custom";

// `label` is the short step name; `title` and `hint` are the approved assistant copy.
const steps: Array<{ id: Step; label: string; title: string; hint: string; short: string }> = [
  { id: "general", label: "General", title: "General configuration", hint: "Monthly rules", short: "1" },
  { id: "units", label: "Units", title: "Participating units", hint: "Participation & exceptions", short: "2" },
  { id: "personnel", label: "Personnel", title: "Financial personnel", hint: "Assign access", short: "3" },
  { id: "opening", label: "Opening balances", title: "Opening balances", hint: "Initial financial position", short: "4" },
  { id: "review", label: "Review & activate", title: "Review and activate", hint: "Final confirmation", short: "5" },
];
const UNITS_PAGE = 50;
const inputClass = "h-10 w-full rounded-lg border border-white/10 bg-black/20 px-3 text-sm text-white outline-none focus:border-violet-400 disabled:cursor-not-allowed disabled:opacity-60";
const buttonClass = "inline-flex min-h-10 items-center justify-center whitespace-nowrap rounded-lg bg-violet-500 px-4 text-sm font-semibold text-white hover:bg-violet-400 focus-visible:outline focus-visible:outline-2 focus-visible:outline-violet-300 disabled:cursor-not-allowed disabled:opacity-50";
const ghostButton = "inline-flex min-h-10 items-center gap-2 whitespace-nowrap rounded-lg border border-white/10 px-3 text-sm text-zinc-300 hover:bg-white/5 disabled:opacity-30";
const ROLE_LABEL: Record<FinancialRole, string> = { none: "None", financial_admin: "Financial administrator", treasurer: "Treasurer", collector: "Collector", custom: "Custom access" };
const COMMUNITY_ROLE_LABEL: Record<string, string> = { ADMIN: "Community administrator", STAFF: "Community staff", GUARD: "Security staff", RESIDENT: "Resident" };
const REQUIREMENT_LABEL: Record<string, string> = {
  general: "Set the default monthly fee, due day and first billing month.",
  units: "Choose at least one participating unit with valid terms.",
  personnel: "Assign at least one financial administrator or treasurer.",
  opening: "Choose how opening balances start; prepared balances must be approved and posted first.",
};

function rows(value: unknown): Row[] { return Array.isArray(value) ? value.filter((item): item is Row => Boolean(item) && typeof item === "object") : []; }
function record(value: unknown): Row { return value && typeof value === "object" && !Array.isArray(value) ? value as Row : {}; }
function text(value: unknown, fallback = "") { return typeof value === "string" && value.trim() ? value : fallback; }
function money(cents: unknown) { const n = Number(cents ?? 0) / 100; return `L ${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`; }
function monthLabel(value: unknown) { const v = text(value); if (!/^\d{4}-\d{2}/.test(v)) return "—"; return new Date(`${v.slice(0, 7)}-01T12:00:00Z`).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" }); }
function financialDateParts() { return Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: "America/Tegucigalpa", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date()).map((part) => [part.type, part.value])); }
const PERSONNEL_NOUN: Record<string, string> = { financial_admin: "financial admin", treasurer: "treasurer", collector: "collector", custom: "custom role" };
function badge(ok: boolean, labels: [string,string] = ["Configured","Pending setup"]) { return <span className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-1 text-[11px] font-semibold ${ok ? "bg-emerald-300/10 text-emerald-200" : "bg-amber-300/15 text-amber-200"}`}>{ok ? labels[0] : labels[1]}</span>; }

export function BillingProvisioningWorkspace({ communityId, entryStatus, unavailable }: Props) {
  const [view, setView] = useState<"overview" | "setup">("overview");
  const [step, setStep] = useState<Step>("general");
  // Keep the open view and step across saves and reloads, for this community and browser tab only.
  const navKey = `entry-finanzas-setup:${communityId}`;
  useEffect(() => { try { const saved = JSON.parse(sessionStorage.getItem(navKey) ?? "null"); if (saved?.view === "setup") setView("setup"); if (steps.some((s) => s.id === saved?.step)) setStep(saved.step); } catch { /* ignore */ } }, [navKey]);
  useEffect(() => { try { sessionStorage.setItem(navKey, JSON.stringify({ view, step })); } catch { /* ignore */ } }, [navKey, view, step]);
  const [editing, setEditing] = useState<Partial<Record<EditSection, boolean>>>({});
  const linked = entryStatus?.linked === true;
  const settings = record(entryStatus?.settings);
  const mode = typeof settings.mode === "string" ? settings.mode : "disabled";
  const active = mode === "active";
  const unitRows = rows(entryStatus?.units), feeRules = rows(entryStatus?.fee_rules), staffRows = rows(entryStatus?.staff);
  const people = rows(entryStatus?.eligible_people);
  const personnel = staffRows.filter((p) => ["financial_admin","treasurer","collector","custom"].includes(String(p.financial_role ?? "")) && Array.isArray(p.capabilities) && p.capabilities.length > 0);
  const personnelBreakdown = (["financial_admin","treasurer","collector","custom"] as const).map((r) => [r, personnel.filter((p) => p.financial_role === r).length] as const).filter(([, n]) => n > 0).map(([r, n]) => `${n} ${PERSONNEL_NOUN[r]}${n === 1 ? "" : "s"}`).join(" · ");
  const opening = record(entryStatus?.opening);
  const ledger = record(entryStatus?.ledger);
  const requirements = Array.isArray(entryStatus?.requirements) ? (entryStatus.requirements as unknown[]).map(String) : null;
  const monthlyRule = feeRules.find((rule) => rule.rule_key === "monthly" && rule.effective_to == null) ?? feeRules[0];
  const localDate = financialDateParts();
  const defaultMonth = new Date(Date.UTC(Number(localDate.year), Number(localDate.month), 1)).toISOString().slice(0,10);
  const defaultMonthInput = defaultMonth.slice(0,7), defaultDate = `${localDate.year}-${localDate.month}-${localDate.day}`;
  // A rule change only takes effect from next month on: never propose a month that ENTRY will refuse.
  const ruleMonth = text(monthlyRule?.effective_from).slice(0,7);
  const firstBillingMonth = ruleMonth > defaultMonthInput ? ruleMonth : defaultMonthInput;
  const participating = unitRows.filter((unit) => unit.included !== false && unit.billing_end == null);
  const financialStaff = staffRows.filter((person) => ["financial_admin","treasurer"].includes(String(person.financial_role ?? "")) || (Array.isArray(person.capabilities) && person.capabilities.some((c) => c === "obligations.read" || c === "obligations.manage")));
  // The server is the authority: `requirements` comes from the same check that blocks activation.
  const pending = (section: EditSection) => requirements ? requirements.includes(section) : ({
    general: !(linked && feeRules.length > 0), units: participating.length === 0, personnel: financialStaff.length === 0,
    opening: !(opening.decision || Number(ledger.opening_posted_count ?? 0) > 0),
  })[section];
  const readiness: Record<Step, boolean> = {
    general: linked && !pending("general"),
    units: !pending("units"),
    personnel: !pending("personnel"),
    opening: !pending("opening"),
    review: linked && !pending("general") && !pending("units") && !pending("personnel") && !pending("opening"),
  };
  const complete = readiness.review;
  const index = steps.findIndex((item) => item.id === step);
  const setEdit = (section: EditSection, value: boolean) => setEditing((current) => ({ ...current, [section]: value }));
  // Pending sections are editable right away; configured ones stay read-only until "Edit section".
  const isEditable = (section: EditSection) => !readiness[section] || Boolean(editing[section]);

  if (unavailable) return <section role="alert" className="flex gap-3 rounded-xl border border-amber-300/20 bg-amber-300/[0.06] p-4 text-sm text-amber-100"><AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true"/><div><p className="font-semibold">Local ENTRY Finanzas bridge unavailable</p><p className="mt-1 text-amber-100/75">No configuration or activation action is available until the isolated loopback bridge is configured.</p></div></section>;

  if (view === "overview") return <FinanceOverview communityId={communityId} active={active} linked={linked} settings={settings} readiness={readiness} participating={participating.length} totalUnits={unitRows.length} staffCount={personnel.length} staffBreakdown={personnelBreakdown} monthlyRule={monthlyRule} opening={opening} ledger={ledger} requirements={requirements} onSetup={() => setView("setup")} onSection={(next) => { setStep(next); setView("setup"); }} />;

  if (!linked) return <section className="rounded-xl border border-white/10 bg-[#24202B] p-6"><div className="flex items-center justify-between gap-4"><div><p className="text-xs font-semibold uppercase tracking-[0.16em] text-violet-300">Step 1 · General</p><h2 className="mt-1 text-lg font-semibold text-white">Link this community to ENTRY Finanzas</h2><p className="mt-1 max-w-3xl text-sm leading-6 text-zinc-400">Use synthetic IDs from the local laboratory. Linking does not activate finance or generate charges.</p></div>{badge(false)}</div><BillingActionForm action={linkEntryBillingCommunityAction} className="mt-5 grid gap-3 md:grid-cols-3" submitLabel="Link local community" pendingLabel="Linking…" buttonClassName={buttonClass} buttonContainerClassName="flex items-end"><input type="hidden" name="consoleCommunityId" value={communityId}/><label className="grid gap-1.5 text-xs text-zinc-300">ENTRY community UUID<input required name="entryCommunityId" autoComplete="off" className={inputClass}/></label><label className="grid gap-1.5 text-xs text-zinc-300">ENTRY financial ADMIN UUID<input required name="entryActorId" autoComplete="off" className={inputClass}/></label></BillingActionForm></section>;

  const current = steps[index];
  return <div className="space-y-5">
    <button type="button" onClick={() => setView("overview")} className="inline-flex min-h-9 items-center gap-2 rounded-lg px-2 text-sm font-semibold text-violet-200 hover:bg-white/5"><ChevronLeft className="size-4"/>Back to ENTRY Finanzas</button>
    <header className="flex flex-wrap items-end justify-between gap-3">
      <div><p className="text-xs font-semibold uppercase tracking-[0.16em] text-violet-300">ENTRY Finanzas setup</p><h2 className="mt-1 text-2xl font-semibold text-white">Set up ENTRY Finanzas</h2><p className="mt-1 text-sm text-zinc-400">Five steps to configure the module.</p></div>
      <div className="flex items-center gap-2"><span className="sr-only">Setup completeness</span>{badge(complete, ["Configured","Configuration pending"])}{complete || active ? badge(active,["Enabled","Disabled"]) : null}<span className="rounded-full border border-white/10 px-2.5 py-1 text-[11px] font-semibold text-zinc-300">Step {index+1} of 5</span></div>
    </header>

    <div className="grid gap-5 lg:grid-cols-[240px_minmax(0,1fr)]">
      <nav className="h-fit rounded-xl border border-white/10 bg-[#24202B] p-2" aria-label="ENTRY Finanzas setup steps">
        <ol className="space-y-1">{steps.map((item) => <li key={item.id}><button type="button" onClick={() => setStep(item.id)} aria-current={step===item.id?"step":undefined} className={`flex w-full items-start gap-3 rounded-lg px-3 py-3 text-left transition ${step===item.id ? "bg-violet-400/15 text-violet-50" : "text-zinc-300 hover:bg-white/[0.04]"}`}>
          <span className={`mt-0.5 grid size-7 shrink-0 place-items-center rounded-full border text-xs font-semibold ${readiness[item.id] ? "border-emerald-300/40 text-emerald-200" : step===item.id ? "border-violet-300 bg-violet-500 text-white" : "border-white/15 text-zinc-400"}`}>{readiness[item.id] ? <Check className="size-3.5"/> : item.short}</span>
          <span className="min-w-0"><b className="block text-sm font-semibold">{item.title}</b><small className="mt-0.5 block text-xs text-zinc-500">{item.hint}</small></span>
        </button></li>)}</ol>
      </nav>

      <div className="min-w-0 space-y-5">
        {step === "general" ? <SectionCard title={current.title} description="Define the starting rules for this community. Charges are generated manually." ready={readiness.general} editing={isEditable("general")} onEdit={() => setEdit("general",true)} onCancel={() => setEdit("general",false)}>
          {isEditable("general") ? <BillingActionForm action={publishEntryBillingFeeRuleAction} className="grid gap-4 sm:grid-cols-2" submitLabel="Save general configuration" pendingLabel="Saving…" buttonClassName={buttonClass} buttonContainerClassName="sm:col-span-2">
            <input type="hidden" name="consoleCommunityId" value={communityId}/><input type="hidden" name="housingClass" value={text(monthlyRule?.housing_class,"standard")}/><input type="hidden" name="conceptKey" value={text(monthlyRule?.concept_key,"monthly_dues")}/>
            <label className="grid gap-1.5 text-xs text-zinc-300">Currency<select disabled className={inputClass} defaultValue="HNL"><option value="HNL">HNL - Honduran lempira</option></select></label>
            <label className="grid gap-1.5 text-xs text-zinc-300">Default monthly fee<input name="grossAmount" type="number" min="0.01" step="0.01" required defaultValue={monthlyRule ? (Number(monthlyRule.gross_cents ?? 0)/100).toFixed(2) : ""} className={inputClass}/><small className="text-[11px] text-zinc-500">Monthly amount (HNL) charged to each participating unit.</small></label>
            <label className="grid gap-1.5 text-xs text-zinc-300">Payment due day<input name="dueDay" type="number" min={1} max={31} required defaultValue={String(monthlyRule?.due_day ?? 10)} className={inputClass}/></label>
            <label className="grid gap-1.5 text-xs text-zinc-300">First billing month<input name="effectiveFrom" type="month" required min={defaultMonthInput} defaultValue={firstBillingMonth} className={inputClass}/></label>
            <ToggleRow title="Automatic generation" copy="Disabled by default. Manual monthly generation remains available to authorized personnel. Automatic recurrence: disabled by policy." checked={false} note="Disabled"/>
            <ToggleRow title="Enable community projects" copy="Allow the community to manage voluntary contributions. Switch it on or off in Module controls on the Finance overview." checked={settings.projects_enabled === true} note={settings.projects_enabled === true ? "Enabled" : "Disabled"}/>
          </BillingActionForm> : <ReadGrid items={[["Currency","HNL - Honduran lempira"],["Default monthly fee",monthlyRule ? money(monthlyRule.gross_cents) : "—"],["Payment due day",String(monthlyRule?.due_day ?? "—")],["First billing month",monthLabel(monthlyRule?.effective_from)],["Automatic generation","Disabled"],["Community projects",settings.projects_enabled === true ? "Enabled" : "Managed in ENTRY Admin"]]}/>}
        </SectionCard> : null}

        {step === "units" ? <SectionCard title={current.title} description="Choose which units participate in monthly billing. Individual fees are optional." ready={readiness.units} editing={isEditable("units")} onEdit={() => setEdit("units",true)} onCancel={() => setEdit("units",false)}>
          <UnitsTable communityId={communityId} units={unitRows} editable={isEditable("units")} defaultMonth={defaultMonth} defaultFee={monthlyRule ? Number(monthlyRule.gross_cents ?? 0) : null}/>
        </SectionCard> : null}

        {step === "personnel" ? <SectionCard title={current.title} description="Assign financial access to existing authorized community users." ready={readiness.personnel} editing={isEditable("personnel")} onEdit={() => setEdit("personnel",true)} onCancel={() => setEdit("personnel",false)}>
          <PersonnelTable communityId={communityId} staff={staffRows} people={people} editable={isEditable("personnel")}/>
        </SectionCard> : null}

        {step === "opening" ? <SectionCard title={current.title} description="Choose how the community starts in ENTRY Finanzas." ready={readiness.opening} editing={isEditable("opening")} onEdit={() => setEdit("opening",true)} onCancel={() => setEdit("opening",false)}>
          <OpeningStep communityId={communityId} units={unitRows} opening={opening} ledger={ledger} editable={isEditable("opening")} defaultDate={defaultDate}/>
        </SectionCard> : null}

        {step === "review" ? <ReviewStep key={mode} communityId={communityId} active={active} mode={mode} complete={complete} readiness={readiness} requirements={requirements} monthlyRule={monthlyRule} participating={participating.length} totalUnits={unitRows.length} staffCount={staffRows.length} opening={opening} settings={settings} onSection={setStep}/> : null}

        <div className="flex items-center justify-between"><button type="button" disabled={index===0} onClick={()=>setStep(steps[Math.max(0,index-1)].id)} className={ghostButton}><ChevronLeft className="size-4"/>Back</button><p className="text-xs text-zinc-500">Step {index+1} of 5</p><button type="button" disabled={index===steps.length-1} onClick={()=>setStep(steps[Math.min(steps.length-1,index+1)].id)} className={ghostButton}>Continue<ChevronRight className="size-4"/></button></div>
      </div>
    </div>
  </div>;
}

function UnitsTable({ communityId, units, editable, defaultMonth, defaultFee }: { communityId: string; units: Row[]; editable: boolean; defaultMonth: string; defaultFee: number | null }) {
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(0);
  const [draft, setDraft] = useState<Record<string, { included?: boolean; fee?: string }>>({});
  const filtered = useMemo(() => { const q = query.trim().toLowerCase(); return q ? units.filter((u) => `${text(u.label)} ${text(u.primary_tenant_name)}`.toLowerCase().includes(q)) : units; }, [units, query]);
  const pages = Math.max(1, Math.ceil(filtered.length / UNITS_PAGE));
  const visible = filtered.slice(page * UNITS_PAGE, page * UNITS_PAGE + UNITS_PAGE);
  const includedOf = (u: Row) => draft[String(u.unit_account_id)]?.included ?? (u.included !== false && u.billing_end == null);
  const count = units.filter(includedOf).length;
  const edited = Object.entries(draft).map(([unitAccountId, change]) => ({ unitAccountId, ...change, housingClass: text(units.find((u) => u.unit_account_id === unitAccountId)?.housing_class, "standard") }));
  // Participating units without monthly terms cannot be billed; saving gives them the default terms.
  const missingTerms = units.filter((u) => includedOf(u) && !text(u.housing_class) && !(String(u.unit_account_id) in draft)).map((u) => ({ unitAccountId: String(u.unit_account_id), fee: "", housingClass: "standard" }));
  const changes = [...edited.map((c) => (!text(units.find((u) => u.unit_account_id === c.unitAccountId)?.housing_class) && c.included !== false && !("fee" in c) ? { ...c, fee: "" } : c)), ...missingTerms];
  const update = (id: string, patch: { included?: boolean; fee?: string }) => setDraft((d) => ({ ...d, [id]: { ...d[id], ...patch } }));
  return <div className="space-y-3">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <label className="relative w-full max-w-sm"><span className="sr-only">Search units</span><Search className="pointer-events-none absolute left-3 top-3 size-4 text-zinc-500"/><input value={query} onChange={(e) => { setQuery(e.target.value); setPage(0); }} placeholder="Search unit or primary tenant" className={`${inputClass} pl-9`}/></label>
      <span className="rounded-full bg-violet-300/10 px-3 py-1 text-xs font-semibold text-violet-100">{count} of {units.length} participating</span>
    </div>
    <div className="overflow-x-auto rounded-lg border border-white/10">
      <table className="w-full min-w-[560px] text-left text-sm">
        <thead className="bg-black/20 text-[11px] uppercase tracking-wider text-zinc-500"><tr><th className="px-4 py-3 font-semibold">Unit / Primary tenant</th><th className="px-4 py-3 font-semibold">Participates</th><th className="px-4 py-3 font-semibold">Individual fee (HNL)</th></tr></thead>
        <tbody className="divide-y divide-white/5">{visible.map((unit) => { const id = String(unit.unit_account_id ?? ""); const fee = draft[id]?.fee ?? (unit.override_cents != null ? (Number(unit.override_cents)/100).toFixed(2) : ""); return <tr key={id} className="hover:bg-white/[0.02]">
          <td className="px-4 py-3"><b className="block font-medium text-zinc-100">{text(unit.label, "Unnamed unit")}</b><small className="text-xs text-zinc-500">{text(unit.primary_tenant_name, "No primary tenant registered")}</small></td>
          <td className="px-4 py-3"><input type="checkbox" aria-label={`${text(unit.label)} participates`} disabled={!editable} checked={includedOf(unit)} onChange={(e) => update(id, { included: e.target.checked })} className="size-4 accent-violet-400"/></td>
          <td className="px-4 py-3"><input aria-label={`${text(unit.label)} individual fee`} disabled={!editable || !includedOf(unit)} inputMode="decimal" value={fee} placeholder={defaultFee != null ? `Default ${(defaultFee/100).toFixed(2)}` : "Default fee"} onChange={(e) => update(id, { fee: e.target.value.trim() })} className={`${inputClass} max-w-[160px] text-right`}/></td>
        </tr>; })}
        {!visible.length ? <tr><td colSpan={3} className="px-4 py-8 text-center text-sm text-zinc-500">{units.length ? "No unit matches your search." : "No financial units are linked."}</td></tr> : null}</tbody>
      </table>
    </div>
    {pages > 1 ? <div className="flex items-center justify-end gap-2 text-xs text-zinc-400"><button type="button" className={ghostButton} disabled={page===0} onClick={() => setPage(page-1)}>Previous</button>Page {page+1} of {pages}<button type="button" className={ghostButton} disabled={page>=pages-1} onClick={() => setPage(page+1)}>Next</button></div> : null}
    {missingTerms.length ? <p className="text-xs text-amber-200">{missingTerms.length} participating unit{missingTerms.length === 1 ? "" : "s"} still need monthly terms; saving applies the default fee to them.</p> : null}
    <p className="text-xs text-zinc-500">Linked units remain separate financial accounts. A relationship does not combine their fees or balances. Changes apply from {monthLabel(defaultMonth)}; existing charges are not modified.</p>
    {editable ? <BillingActionForm action={saveEntryBillingUnitsAction} className="flex flex-wrap items-center gap-3" submitLabel={changes.length ? `Save ${changes.length} unit change${changes.length === 1 ? "" : "s"}` : "No unit changes"} pendingLabel="Saving units…" buttonClassName={buttonClass}>
      <input type="hidden" name="consoleCommunityId" value={communityId}/><input type="hidden" name="effectiveMonth" value={defaultMonth}/><input type="hidden" name="changes" value={JSON.stringify(changes)}/>
    </BillingActionForm> : null}
  </div>;
}

function PersonnelTable({ communityId, staff, people, editable }: { communityId: string; staff: Row[]; people: Row[]; editable: boolean }) {
  const [draft, setDraft] = useState<Record<string, FinancialRole>>({});
  const byId = new Map<string, Row>();
  for (const person of [...people, ...staff]) byId.set(String(person.user_id), { ...byId.get(String(person.user_id)), ...person });
  const list = [...byId.values()].sort((a, b) => text(a.display_name).localeCompare(text(b.display_name)));
  const roleOf = (p: Row) => draft[String(p.user_id)] ?? ((p.financial_role as FinancialRole) || "none");
  const assignments = Object.entries(draft).filter(([id, role]) => role !== ((byId.get(id)?.financial_role as FinancialRole) || "none")).map(([userId, role]) => ({ userId, role }));
  const anyManager = list.some((p) => ["financial_admin","treasurer"].includes(roleOf(p)));
  return <div className="space-y-3">
    <div className="overflow-x-auto rounded-lg border border-white/10">
      <table className="w-full min-w-[560px] text-left text-sm">
        <thead className="bg-black/20 text-[11px] uppercase tracking-wider text-zinc-500"><tr><th className="px-4 py-3 font-semibold">User</th><th className="px-4 py-3 font-semibold">Community role</th><th className="px-4 py-3 font-semibold">Financial role</th></tr></thead>
        <tbody className="divide-y divide-white/5">{list.map((person) => { const id = String(person.user_id); const locked = person.is_link_actor === true;
          // Security staff never receive financial access (ENTRY decision 2026-12-17); ENTRY refuses it too.
          const guard = text(person.community_role) === "GUARD"; return <tr key={id}>
          <td className="px-4 py-3"><b className="block font-medium text-zinc-100">{text(person.display_name, "Unnamed user")}</b>{person.email && person.email !== person.display_name ? <small className="text-xs text-zinc-500">{String(person.email)}</small> : null}</td>
          <td className="px-4 py-3 text-zinc-300">{COMMUNITY_ROLE_LABEL[text(person.community_role)] ?? (text(person.community_role) || "Not a community member")}</td>
          <td className="px-4 py-3">{guard ? <span className="inline-flex items-center gap-1.5 text-xs text-zinc-400" data-testid="guard-no-financial-access"><Lock className="size-3.5"/>Not eligible · security staff</span> : locked ? <span className="inline-flex items-center gap-1.5 text-xs text-zinc-400"><Lock className="size-3.5"/>{ROLE_LABEL[roleOf(person)]} · linked administrator</span> : <select aria-label={`Financial role for ${text(person.display_name)}`} disabled={!editable} value={roleOf(person)} onChange={(e) => setDraft((d) => ({ ...d, [id]: e.target.value as FinancialRole }))} className={`${inputClass} max-w-[220px]`}>
            {(["none","financial_admin","treasurer","collector"] as FinancialRole[]).map((role) => <option key={role} value={role}>{ROLE_LABEL[role]}</option>)}
            {roleOf(person) === "custom" ? <option value="custom" disabled>Custom access</option> : null}
          </select>}</td>
        </tr>; })}
        {!list.length ? <tr><td colSpan={3} className="px-4 py-8 text-center text-sm text-zinc-500">No verified community user is available for financial access.</td></tr> : null}</tbody>
      </table>
    </div>
    <p className="text-xs text-zinc-500">Security staff cannot hold financial roles. Collectors register payments. Administrative verification and reconciliation require separate authorized personnel. Each role receives only the permissions it needs.</p>
    {!anyManager ? <p className="text-xs text-amber-200">Assign at least one financial administrator or treasurer.</p> : null}
    {editable ? <BillingActionForm action={saveEntryBillingStaffAction} className="flex flex-wrap items-center gap-3" submitLabel={assignments.length ? `Save ${assignments.length} role change${assignments.length === 1 ? "" : "s"}` : "No role changes"} pendingLabel="Saving roles…" buttonClassName={buttonClass}>
      <input type="hidden" name="consoleCommunityId" value={communityId}/><input type="hidden" name="assignments" value={JSON.stringify(assignments)}/>
    </BillingActionForm> : null}
  </div>;
}

function OpeningStep({ communityId, units, opening, ledger, editable, defaultDate }: { communityId: string; units: Row[]; opening: Row; ledger: Row; editable: boolean; defaultDate: string }) {
  const recorded = text(opening.decision) as "" | "zero" | "existing";
  const [choice, setChoice] = useState<"zero" | "existing">(recorded || "zero");
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  const posted = Number(opening.posted_batches ?? ledger.opening_posted_count ?? 0);
  const pendingBatches = Number(opening.pending_batches ?? 0);
  const eligible = units.filter((u) => u.has_ledger !== true);
  const total = Object.values(amounts).reduce((sum, v) => sum + (/^\d+(\.\d{1,2})?$/.test(v) ? Math.round(Number(v) * 100) : 0), 0);
  const items = Object.entries(amounts).filter(([, v]) => v !== "").map(([unitAccountId, amount]) => ({ unitAccountId, amount }));
  return <div className="space-y-4">
    {recorded ? <p className="text-xs text-zinc-400">Recorded decision: <b className="text-zinc-200">{recorded === "zero" ? "Start from zero" : `Existing balances${opening.cutoff_date ? ` · cutoff ${String(opening.cutoff_date)}` : ""}`}</b>{posted ? ` · ${posted} published batch${posted === 1 ? "" : "es"}` : ""}{pendingBatches ? ` · ${pendingBatches} awaiting approval in ENTRY Admin` : ""}</p> : null}
    <div className="grid gap-3 sm:grid-cols-2" role="radiogroup" aria-label="Opening balances">
      {([["zero","Start from zero","No existing balances will be imported."],["existing","Existing balances","Prepare outstanding amounts by unit for administrative review."]] as const).map(([value,title,copy]) => <label key={value} className={`flex cursor-pointer gap-3 rounded-lg border p-4 ${choice===value ? "border-violet-400/50 bg-violet-400/10" : "border-white/10"} ${!editable ? "cursor-not-allowed opacity-70" : ""}`}><input type="radio" name="openingChoice" value={value} checked={choice===value} disabled={!editable || (value==="zero" && posted+pendingBatches>0)} onChange={() => setChoice(value)} className="mt-1 accent-violet-400"/><span><b className="block text-sm text-zinc-100">{title}</b><small className="text-xs text-zinc-500">{copy}</small></span></label>)}
    </div>
    {choice === "zero" ? (editable ? <BillingActionForm action={setEntryBillingOpeningDecisionAction} className="flex flex-wrap items-center gap-3" submitLabel="Confirm start from zero" pendingLabel="Saving…" buttonClassName={buttonClass}><input type="hidden" name="consoleCommunityId" value={communityId}/><input type="hidden" name="decision" value="zero"/></BillingActionForm> : null) : <>
      {editable ? <BillingActionForm action={prepareEntryBillingOpeningBatchAction} className="space-y-3" submitLabel={`Prepare ${items.length} opening balance${items.length === 1 ? "" : "s"} for approval`} pendingLabel="Preparing…" buttonClassName={buttonClass}>
        <input type="hidden" name="consoleCommunityId" value={communityId}/><input type="hidden" name="items" value={JSON.stringify(items)}/>
        <div className="grid gap-3 sm:grid-cols-2"><label className="grid gap-1.5 text-xs text-zinc-300">Cutoff date<input name="cutoffDate" type="date" required defaultValue={text(opening.cutoff_date, defaultDate)} className={inputClass}/></label><label className="grid gap-1.5 text-xs text-zinc-300">Evidence reference<input name="sourceLabel" required maxLength={200} placeholder="e.g. Ledger export signed by the previous treasurer" className={inputClass}/></label></div>
        <div className="max-h-[420px] overflow-auto rounded-lg border border-white/10">
          <table className="w-full text-left text-sm"><thead className="sticky top-0 bg-[#1d1a23] text-[11px] uppercase tracking-wider text-zinc-500"><tr><th className="px-4 py-3 font-semibold">Unit</th><th className="px-4 py-3 text-right font-semibold">Opening amount (HNL)</th></tr></thead>
          <tbody className="divide-y divide-white/5">{units.map((unit) => { const id = String(unit.unit_account_id); const locked = unit.has_ledger === true; return <tr key={id}><td className="px-4 py-2.5"><b className="font-medium text-zinc-100">{text(unit.label, "Unnamed unit")}</b>{locked ? <small className="ml-2 inline-flex items-center gap-1 text-xs text-zinc-500"><Lock className="size-3"/>Published balance · protected</small> : null}</td><td className="px-4 py-2.5 text-right"><input aria-label={`${text(unit.label)} opening amount`} disabled={locked} inputMode="decimal" value={amounts[id] ?? ""} placeholder="0.00" onChange={(e) => setAmounts((a) => ({ ...a, [id]: e.target.value.trim() }))} className={`${inputClass} ml-auto max-w-[150px] text-right`}/></td></tr>; })}</tbody></table>
        </div>
        <div className="flex items-center justify-between rounded-lg bg-black/20 px-4 py-3 text-sm"><span className="text-zinc-400">Total prepared · Opening balance (HNL)</span><b className="text-white">{money(total)}</b></div>
        <p className="text-xs text-zinc-500">{eligible.length} of {units.length} units can receive an opening balance. Prepared balances need approval and posting by an independent person in ENTRY Admin; activation stays blocked until then.</p>
      </BillingActionForm> : null}
    </>}
  </div>;
}

function ReviewStep({ communityId, active, mode, complete, readiness, requirements, monthlyRule, participating, totalUnits, staffCount, opening, settings, onSection }: { communityId: string; active: boolean; mode: string; complete: boolean; readiness: Record<Step, boolean>; requirements: string[] | null; monthlyRule: Row | undefined; participating: number; totalUnits: number; staffCount: number; opening: Row; settings: Row; onSection: (step: Step) => void }) {
  const [confirmed, setConfirmed] = useState(false);
  const pendingList = steps.slice(0,4).filter((item) => !readiness[item.id]);
  const decision = text(opening.decision);
  return <section className="rounded-xl border border-white/10 bg-[#24202B] p-6">
    <div className="flex items-start gap-3"><ShieldCheck className="mt-0.5 size-5 text-violet-300"/><div><h2 className="text-lg font-semibold text-white">Review and activate</h2><p className="mt-1 text-sm text-zinc-400">Check the configuration before activating. Configuration completeness and feature state are intentionally independent.</p></div></div>
    <dl className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{([
      ["Default monthly fee", monthlyRule ? money(monthlyRule.gross_cents) : "—", "general"],
      ["Due day", String(monthlyRule?.due_day ?? "—"), "general"],
      ["First billing month", monthLabel(monthlyRule?.effective_from), "general"],
      ["Participating units", `${participating} / ${totalUnits}`, "units"],
      ["Financial personnel", String(staffCount), "personnel"],
      ["Opening balances", decision === "zero" ? "Start from zero" : decision === "existing" ? "Existing balances" : "Not chosen", "opening"],
      ["Community projects", settings.projects_enabled === true ? "Enabled" : "Disabled", "general"],
      ["Automatic generation", "Disabled", "general"],
    ] as Array<[string,string,Step]>).map(([label,value,target]) => <div key={label} className="rounded-lg border border-white/10 bg-black/10 p-4"><dt className="flex items-center justify-between gap-2 text-xs text-zinc-500">{label}{!readiness[target] ? <span className="text-amber-200">Pending</span> : null}</dt><dd className="mt-1 text-sm font-medium text-zinc-100">{value}</dd></div>)}</dl>
    {pendingList.length ? <div role="alert" className="mt-5 rounded-lg border border-amber-300/20 bg-amber-300/[0.06] p-4 text-sm text-amber-100"><p className="font-semibold">Activation is blocked until these requirements are complete:</p><ul className="mt-2 space-y-1.5">{pendingList.map((item) => <li key={item.id} className="flex flex-wrap items-center gap-2"><span>• {REQUIREMENT_LABEL[item.id]}</span><button type="button" onClick={() => onSection(item.id)} className="text-xs font-semibold text-violet-200 underline-offset-2 hover:underline">Go to {item.title}</button></li>)}</ul>{requirements ? null : <p className="mt-2 text-xs text-amber-100/70">ENTRY enforces the same requirements when activation is requested.</p>}</div> : null}
    <div className="mt-5 rounded-xl border border-violet-300/20 bg-violet-300/[0.05] p-5"><div className="flex flex-wrap items-start justify-between gap-5"><div><p className="text-xs text-zinc-400">ENTRY Finanzas state</p><p className="mt-2 flex items-center gap-2 text-lg font-semibold text-white">{active?<CheckCircle2 className="size-4 text-emerald-300"/>:<CircleOff className="size-4 text-zinc-400"/>}{active?"Enabled":mode==="settlement_only"?"Settlement only":"Disabled"}</p><p className="mt-2 max-w-2xl text-xs leading-5 text-zinc-400">Activation never generates charges. Disabling preserves balances, receipts and audit history. Automatic recurrence remains disabled.</p></div>
      <BillingActionForm action={setEntryBillingEnabledAction} className="max-w-sm space-y-3" submitLabel={active?"Disable ENTRY Finanzas":"Activate ENTRY Finanzas"} pendingLabel={active?"Disabling…":"Activating…"} buttonClassName={`h-10 whitespace-nowrap rounded-lg px-4 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-50 ${active?"border border-rose-300/20 bg-rose-300/10 text-rose-100":"bg-violet-500 text-white"}`} disabled={active ? !confirmed : !(complete && confirmed)}>
        <input type="hidden" name="consoleCommunityId" value={communityId}/><input type="hidden" name="enabled" value={String(!active)}/><input type="hidden" name="confirmation" value={active?"disable":"enable"}/>
        <label className="flex items-start gap-2 text-xs text-zinc-300"><input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} className="mt-0.5 size-4 accent-violet-400"/>{active ? "I understand that disabling hides Finance from users and keeps every balance, receipt and audit record." : "I have reviewed this configuration. No charge is generated by activation."}</label>
      </BillingActionForm></div></div>
  </section>;
}

function FinanceOverview({communityId,active,linked,settings,readiness,participating,totalUnits,staffCount,staffBreakdown,monthlyRule,opening,ledger,requirements,onSetup,onSection}:{communityId:string;active:boolean;linked:boolean;settings:Row;readiness:Record<Step,boolean>;participating:number;totalUnits:number;staffCount:number;staffBreakdown:string;monthlyRule:Row|undefined;opening:Row;ledger:Row;requirements:string[]|null;onSetup:()=>void;onSection:(step:EditSection)=>void}) {
  const configured=readiness.review;
  const [diagnostics,setDiagnostics]=useState(false);
  const decision=text(opening.decision);
  const items: Array<[typeof CalendarDays,string,string,EditSection]> = [
    [CalendarDays,"Monthly billing rules",readiness.general&&monthlyRule?`${money(monthlyRule.gross_cents)} · Manual generation`:"Default fee, due date and first period","general"],
    [Home,"Participating units",readiness.units?`${participating} of ${totalUnits} participating · Individual fees`:"Participation, exemptions and individual fees","units"],
    [Users,"Financial personnel",readiness.personnel?`${staffCount} authorized staff member${staffCount===1?"":"s"}${staffBreakdown?` · ${staffBreakdown}`:""} · residents not counted`:"Administrators, treasurer and collectors","personnel"],
    [Database,"Opening balances",readiness.opening?(decision==="existing"?"Existing balances published":"Start from zero"):"Start from zero or import existing balances","opening"],
  ];
  return <div className="space-y-5">
    <section className="rounded-xl border border-white/10 bg-[#24202B] p-6 shadow-[0_18px_50px_rgba(0,0,0,.12)]">
      <div className="flex flex-wrap items-center gap-4"><span className="grid size-11 place-items-center rounded-xl border border-violet-300/20 bg-violet-300/10 text-violet-200"><WalletCards className="size-5"/></span><div className="min-w-0 flex-1"><h2 className="text-lg font-semibold text-white">ENTRY Finanzas</h2><p className="mt-1 text-sm text-zinc-400">Financial management module · Community access</p></div>{configured || active ? badge(active,["Enabled","Disabled"]) : <span className="inline-flex whitespace-nowrap rounded-full bg-amber-300/15 px-2.5 py-1 text-[11px] font-semibold text-amber-200">Setup pending</span>}</div>
      <div className="mt-6 grid divide-y divide-white/10 rounded-xl border border-white/10 sm:grid-cols-3 sm:divide-x sm:divide-y-0"><div className="p-5"><small className="text-[11px] uppercase tracking-wider text-zinc-500">Financial setup</small><b className="mt-2 block text-xl text-white">{configured?"Complete":linked&&(readiness.general||readiness.units||readiness.personnel)?"In progress":"Not configured"}</b></div><div className="p-5"><small className="text-[11px] uppercase tracking-wider text-zinc-500">Participating units</small><b className="mt-2 block text-2xl text-white">{readiness.units?participating:"—"}</b></div><div className="p-5"><small className="text-[11px] uppercase tracking-wider text-zinc-500">Financial personnel</small><b className="mt-2 block text-2xl text-white">{readiness.personnel?staffCount:"—"}</b>{readiness.personnel&&staffBreakdown?<small className="mt-1 block text-xs text-zinc-500">{staffBreakdown}</small>:null}</div></div>
      <div className="mt-5 flex flex-wrap items-center justify-between gap-4 border-t border-white/10 pt-5"><div><b className="text-sm text-zinc-100">{active?"Module available to authorized users":configured?"Configuration retained":"Ready to configure"}</b><p className="mt-1 text-xs text-zinc-500">{active?"Disabling preserves accounts, movements and audit history.":"Finance remains unavailable until activation is complete."}</p></div><button type="button" onClick={onSetup} className={buttonClass}>{active?"Review configuration":configured?"Review and activate":"Set up ENTRY Finanzas"}<ChevronRight className="ml-1 size-4 shrink-0"/></button></div>
    </section>
    <div className="grid gap-5 lg:grid-cols-2">
      <section className="rounded-xl border border-white/10 bg-[#24202B] p-6"><h2 className="flex items-center gap-2 text-base font-semibold text-white"><Settings2 className="size-4 text-violet-300"/>Financial configuration</h2><p className="mt-1 text-xs text-zinc-500">Setup and access control.</p><div className="mt-4 divide-y divide-white/10">{items.map(([Icon,title,copy,target])=><button key={title} type="button" onClick={()=>onSection(target)} className="flex w-full items-center gap-3 py-4 text-left"><span className="grid size-9 shrink-0 place-items-center rounded-lg bg-white/[.04] text-violet-300"><Icon className="size-4"/></span><span className="min-w-0 flex-1"><span className="flex flex-wrap items-center gap-2"><b className="text-sm text-zinc-100">{title}</b>{badge(readiness[target])}</span><small className="mt-1 block text-zinc-500">{copy}</small></span><span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-xs font-semibold text-violet-300">{readiness[target]?"Review":"Set up"}<ChevronRight className="size-3.5"/></span></button>)}</div></section>
      <section className="rounded-xl border border-white/10 bg-[#24202B] p-6"><h2 className="flex items-center gap-2 text-base font-semibold text-white"><WalletCards className="size-4 text-violet-300"/>Module controls</h2><p className="mt-1 text-xs text-zinc-500">Optional capabilities and safeguards.</p><div className="mt-4 divide-y divide-white/10"><ProjectsToggle communityId={communityId} checked={settings.projects_enabled===true} editable={linked}/><ReadOnlySetting title="Automatic monthly charges" copy="Not offered in this release: fees are generated manually." value="Not available"/><ReadOnlySetting title="Receipt recognition (OCR)" copy="Future capability, not part of this release." value="Not available"/></div>
        <div className="mt-5 border-t border-white/10 pt-5"><h3 className="text-sm font-semibold text-white">Technical readiness</h3><ReadGrid items={[["Module configuration",configured?"Complete":"Pending"],["Backend certification","Not verified"],["Financial authority","Not verified"]]}/><button type="button" onClick={()=>setDiagnostics(!diagnostics)} aria-expanded={diagnostics} className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-violet-300 hover:underline">{diagnostics?"Hide diagnostics":"View diagnostics"}<ChevronRight className={`size-3.5 transition ${diagnostics?"rotate-90":""}`}/></button>
          {diagnostics?<div className="mt-3 space-y-2 rounded-lg border border-white/10 bg-black/20 p-4 text-xs text-zinc-400"><p>Bridge: {linked?"linked to ENTRY (local laboratory)":"not linked"}</p><p>Pending requirements: {requirements?(requirements.length?requirements.map((r)=>REQUIREMENT_LABEL[r]??r).join(" "):"none"):"not reported by this bridge version"}</p><p>Published opening batches: {String(opening.posted_batches ?? ledger.opening_posted_count ?? 0)} · awaiting approval: {String(opening.pending_batches ?? 0)}</p><p>Production: NO-GO. Real Auth, PostgREST and Storage are not certified.</p></div>:null}
        </div></section>
    </div>
    <div className="flex gap-3 rounded-xl border border-violet-300/15 bg-violet-300/[.04] p-4 text-xs leading-5 text-zinc-400"><ShieldCheck className="mt-0.5 size-4 shrink-0 text-violet-300"/>Minerva manages the module and access. The community manages its own payments, verification and reconciliation.</div>
  </div>;
}
/** Community projects: the existing Module controls switch, wired to the certified ENTRY contract. */
function ProjectsToggle({communityId,checked,editable}:{communityId:string;checked:boolean;editable:boolean}) {
  return <div className="py-4 sm:col-span-2"><BillingActionForm action={setEntryBillingProjectsAction} className="flex flex-wrap items-center gap-x-4 gap-y-2" submitLabel={checked?"Disable community projects":"Enable community projects"} pendingLabel="Saving…" disabled={!editable}
    buttonContainerClassName="order-2" buttonClassName={`relative inline-flex h-6 w-11 shrink-0 rounded-full overflow-hidden whitespace-nowrap border border-white/10 indent-[200%] text-transparent transition disabled:cursor-not-allowed disabled:opacity-50 ${checked?"bg-violet-500":"bg-white/10"} after:absolute after:top-0.5 after:size-5 after:rounded-full after:bg-white after:transition after:content-[''] ${checked?"after:left-[22px]":"after:left-0.5"}`}>
    <input type="hidden" name="consoleCommunityId" value={communityId}/><input type="hidden" name="enabled" value={String(!checked)}/>
    <div className="order-1 min-w-0 flex-1"><b className="block text-sm text-zinc-100">Community projects</b><p className="mt-1 text-xs text-zinc-500">Voluntary contributions, separate from maintenance.{checked?" Disabling keeps existing projects and contributions.":""}</p></div>
  </BillingActionForm></div>;
}
function ToggleRow({title,copy,checked,note}:{title:string;copy:string;checked:boolean;note?:string}) { return <div className="flex items-center gap-4 py-4 sm:col-span-2"><div className="flex-1"><b className="block text-sm text-zinc-100">{title}</b><p className="mt-1 text-xs text-zinc-500">{copy}</p></div>{note?<span className="text-[11px] font-semibold text-zinc-400">{note}</span>:null}<span role="switch" aria-checked={checked} aria-disabled="true" aria-label={title} title="Not editable from this release" className={`relative inline-flex h-6 w-11 shrink-0 cursor-not-allowed rounded-full border border-white/10 opacity-70 ${checked?"bg-violet-500":"bg-white/10"}`}><span className={`absolute top-0.5 size-5 rounded-full bg-white transition ${checked?"left-[22px]":"left-0.5"}`}/></span></div>; }
function ReadOnlySetting({title,copy,value}:{title:string;copy:string;value:string}) { return <div className="flex items-center gap-4 py-4"><div className="flex-1"><b className="block text-sm text-zinc-100">{title}</b><p className="mt-1 text-xs text-zinc-500">{copy}</p></div><span className="rounded-full bg-white/5 px-2.5 py-1 text-[11px] font-semibold text-zinc-300">{value}</span></div>; }

function SectionCard({ title, description, ready, editing, onEdit, onCancel, children }: { title:string; description:string; ready:boolean; editing:boolean; onEdit:()=>void; onCancel:()=>void; children:React.ReactNode }) {
  // A section that turns configured while open collapses to read-only; say so instead of silently closing.
  const wasPending = useRef(!ready);
  const justCompleted = wasPending.current && ready;
  return <section className="rounded-xl border border-white/10 bg-[#24202B] p-6">{justCompleted ? <p role="status" className="mb-4 rounded-lg border border-emerald-300/20 bg-emerald-300/[0.06] px-3 py-2 text-xs text-emerald-200">Saved. This section is now configured.</p> : null}<div className="flex flex-wrap items-start justify-between gap-4"><div><h2 className="text-lg font-semibold text-white">{title}</h2><p className="mt-1 text-sm leading-6 text-zinc-400">{description}</p></div><div className="flex items-center gap-2">{badge(ready)}{ready?<button type="button" onClick={editing?onCancel:onEdit} className="inline-flex min-h-9 items-center gap-2 whitespace-nowrap rounded-lg border border-white/10 px-3 text-xs font-semibold text-zinc-200 hover:bg-white/5"><Pencil className="size-3.5"/>{editing?"Finish editing":"Edit section"}</button>:null}</div></div><div className="mt-5">{children}</div></section>;
}
function ReadGrid({items}:{items:Array<[string,string]>}) { return <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{items.map(([label,value])=><div key={label} className="rounded-lg border border-white/10 bg-black/10 p-4"><dt className="text-xs text-zinc-500">{label}</dt><dd className="mt-1 break-words text-sm font-medium text-zinc-200">{value}</dd></div>)}</dl>; }
