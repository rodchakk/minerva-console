"use client";

import type { FrequentChangeMode, FrequentChangeReview } from "./frequentUnitChangeActions";

export function FrequentAuthorizationReview({mode,onModeChange,review,reason,onReasonChange,confirmed,onConfirmedChange,disabled}:{
  mode:FrequentChangeMode|null;
  onModeChange?:(mode:"relocation"|"correction")=>void;
  review:FrequentChangeReview|null;
  reason:string;
  onReasonChange:(reason:string)=>void;
  confirmed:boolean;
  onConfirmedChange:(checked:boolean)=>void;
  disabled:boolean;
}) {
  const preserve=mode==="correction" || mode==="repair";
  return <div className="space-y-3">
    {mode!=="repair" ? <fieldset disabled={disabled} className="space-y-2">
      <legend className="mb-2 text-[10px] font-semibold uppercase tracking-[0.12em] text-[#A9A3B2]">Reason for change *</legend>
      {(["relocation","correction"] as const).map(option => <label key={option} className={`flex cursor-pointer items-start gap-3 rounded-md border px-3 py-2.5 ${mode===option?"border-[#A98CFF] bg-[#7553FF]/10":"border-[#51495E] bg-transparent"}`}>
        <input type="radio" name="frequent-unit-change-reason" checked={mode===option} onChange={()=>onModeChange?.(option)} className="mt-1 accent-[#A98CFF]" />
        <span><span className="block text-sm font-semibold text-white">{option==="relocation"?"Resident relocation":"Administrative correction"}</span>
          <span className="block text-xs leading-5 text-[#A9A3B2]">{option==="relocation"?"Revoke frequent authorizations from the previous unit.":"Preserve valid authorizations and reassign them to the correct unit."}</span></span>
      </label>)}
    </fieldset> : null}
    {preserve ? <div className="space-y-2 rounded-lg border border-amber-400/20 bg-amber-500/[0.07] px-3.5 py-3 text-xs leading-5 text-amber-100">
      <p>Use administrative correction only when fixing duplicate or incorrect units for the same physical residence.</p>
      <label className="flex items-start gap-2"><input type="checkbox" checked={confirmed} onChange={e=>onConfirmedChange(e.target.checked)} disabled={disabled} className="mt-1 accent-[#A98CFF]"/>I confirm that this is the same physical residence.</label>
      <label className="block">Correction reason *
        <textarea value={reason} onChange={e=>onReasonChange(e.target.value)} disabled={disabled} maxLength={500} rows={2} className="mt-1 w-full rounded-md border border-[#51495E] bg-[#2E2936] px-2 py-1.5 text-white" placeholder="Explain the duplicate or incorrect assignment." />
      </label>
    </div> : null}
    {mode ? <div className="space-y-2 border-t border-[#141119] pt-3" aria-live="polite">
      <p className="text-sm font-semibold text-white">Affected authorizations</p>
      {!review ? <p className="text-xs text-[#A9A3B2]">Reviewing authorizations...</p> : !review.success ? <p role="alert" className="text-xs text-rose-200">{review.error}</p> : <>
        <p className="text-xs text-[#A9A3B2]">{review.rows?.length ?? 0} authorization(s) affected. Access history will not be rewritten.</p>
        {review.blocked ? <p role="alert" className="rounded-md border border-amber-400/30 p-2 text-xs text-amber-100">{review.blocked}</p> : null}
        {review.rows?.map(row=><div key={row.id} className="flex items-center justify-between gap-2 rounded-md border border-[#51495E] px-3 py-2">
          <div className="min-w-0"><p className="break-words text-sm font-medium text-white">{row.name}</p><p className="text-xs text-[#A9A3B2]">{row.sourceLabel} · Frequent access · {row.expiresAt?"Limited":"Permanent"}{row.open?" · Visitor inside":""}{row.conflict?" · Duplicate at destination":""}</p></div>
          <span className={`shrink-0 rounded border px-2 py-1 text-xs ${row.action==="preserve"?"border-emerald-400/30 text-emerald-200":"border-amber-400/30 text-amber-100"}`}>{row.action==="preserve"?"Preserve":"Revoke"}</span>
        </div>)}
      </>}
    </div> : null}
  </div>;
}
