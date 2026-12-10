"use client";

import { useEffect, useState, useTransition } from "react";
import { entryButtonClass } from "@/components/ui/entryButtonStyles";
import { EntryDrawerSection } from "@/features/entry/components/EntryDrawerTabs";
import { deleteDirectoryEntityAction,getDirectoryCapabilitiesAction,getTransferCommunitiesAction,getTransferUnitsAction,transferDirectoryResidentAction,type DirectoryCapabilities,type DestinationCommunity,type DestinationUnit } from "./directoryLifecycleActions";

type Target={communityId:string;id:string;label:string;communityName:string};
export type CriticalActionAdapter = {
  capabilities: typeof getDirectoryCapabilitiesAction;
  deleteEntity: typeof deleteDirectoryEntityAction;
  communities: typeof getTransferCommunitiesAction;
  units: typeof getTransferUnitsAction;
  transfer: typeof transferDirectoryResidentAction;
};
const realAdapter:CriticalActionAdapter={capabilities:getDirectoryCapabilitiesAction,deleteEntity:deleteDirectoryEntityAction,communities:getTransferCommunitiesAction,units:getTransferUnitsAction,transfer:transferDirectoryResidentAction};
const field="h-10 w-full rounded-md border border-[#141119] bg-[#201C27] px-3 text-sm text-white outline-none focus:ring-2 focus:ring-[#7553FF]";

export function DirectoryCriticalActions({kind,target,onChanged,caps:initialCaps,adapter=realAdapter}:{kind:"unit"|"account";target:Target;onChanged:()=>void;caps?:DirectoryCapabilities;adapter?:CriticalActionAdapter}) {
  const [capabilities,setCapabilities]=useState<DirectoryCapabilities|null>(initialCaps??null);
  const [mode,setMode]=useState<"delete"|"transfer"|null>(null);
  const [confirmation,setConfirmation]=useState("");
  const [error,setError]=useState("");
  const [communities,setCommunities]=useState<DestinationCommunity[]>([]);
  const [destination,setDestination]=useState("");
  const [search,setSearch]=useState("");
  const [units,setUnits]=useState<DestinationUnit[]>([]);
  const [house,setHouse]=useState("");
  const [pending,startTransition]=useTransition();
  useEffect(()=>{
    if(initialCaps) return;
    let live=true;
    adapter.capabilities(kind,{communityId:target.communityId,id:target.id}).then(c=>{if(live)setCapabilities(c);}).catch(()=>{if(live)setCapabilities({deleteEligible:false,transferEligible:false});});
    return ()=>{live=false;};
  },[initialCaps,kind,target.communityId,target.id,adapter]);
  const caps=capabilities;
  if(!caps || (!caps.deleteEligible && !caps.transferEligible))return null;
  function openDelete(){
    setError("");setConfirmation("");setMode("delete");
  }
  function openTransfer(){
    setError("");setConfirmation("");setMode("transfer");setDestination("");setHouse("");setSearch("");setUnits([]);
    startTransition(async()=>{try{setCommunities(await adapter.communities(target));}catch{setError("Unable to load communities.");}});
  }
  function loadUnits(id:string,term:string){
    setHouse("");setUnits([]);
    if(!id)return;
    startTransition(async()=>{try{setUnits(await adapter.units(target,id,term));}catch{setError("Unable to load units.");}});
  }
  function confirm(){
    setError("");
    startTransition(async()=>{
      try{
        const result=mode==="delete"?await adapter.deleteEntity(kind,target,confirmation):await adapter.transfer(target,destination,house,confirmation);
        if(result.success){onChanged();return;}
        setError(result.error??"Operation not completed.");
        const next=await adapter.capabilities(kind,target);
        setMode(null);
        setCapabilities(next);
      }catch{setError("The result could not be confirmed. Refresh before retrying.");}
    });
  }
  const deleteLabel=kind==="unit"?"Delete unit":"Delete account";
  return <EntryDrawerSection title={kind==="unit"?"Permanent deletion":"Critical actions"}>
    <div className="space-y-3 p-3.5">
      {!mode && <>
        {caps.transferEligible && <button type="button" className={entryButtonClass("secondary","w-full justify-between")} onClick={openTransfer}>Transfer community</button>}
        {caps.deleteEligible && <button type="button" className={entryButtonClass("danger","w-full justify-between")} onClick={openDelete}>{deleteLabel}</button>}
      </>}
      {mode==="delete" && <>
        <p className="text-sm font-semibold text-white">{deleteLabel}: {target.label}</p>
        <p className="text-xs leading-5 text-[#A9A3B2]">This permanently removes this unused {kind==="unit"?"unit":"account"}. Administrative audit evidence is retained. The server checks eligibility again before deleting.</p>
        <label className="grid gap-1 text-xs text-[#A9A3B2]">Type DELETE<input value={confirmation} onChange={e=>setConfirmation(e.target.value)} className={field} disabled={pending}/></label>
      </>}
      {mode==="transfer" && <>
        <p className="text-sm font-semibold text-white">Transfer {target.label}</p>
        <p className="text-xs leading-5 text-[#A9A3B2]">From {target.communityName}. The original history and balances stay there. Old passes and sessions are revoked.</p>
        <label className="grid gap-1 text-xs text-[#A9A3B2]">Destination community<select value={destination} onChange={e=>{setDestination(e.target.value);setSearch("");loadUnits(e.target.value,"");}} disabled={pending} className={field}><option value="">Choose community</option>{communities.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
        {destination && <>
          <div className="flex gap-2"><input aria-label="Search destination units" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search units" className={field} disabled={pending}/><button type="button" disabled={pending} className={entryButtonClass()} onClick={()=>loadUnits(destination,search)}>Search</button></div>
          <label className="grid gap-1 text-xs text-[#A9A3B2]">Destination unit<select value={house} onChange={e=>setHouse(e.target.value)} className={field} disabled={pending}><option value="">Choose unit</option>{units.map(u=><option key={u.id} value={u.id}>{u.label}</option>)}</select></label>
          <p className="text-[11px] text-[#A9A3B2]">Search by unit label to refine the first 100 results.</p>
        </>}
        <label className="grid gap-1 text-xs text-[#A9A3B2]">Type TRANSFER<input value={confirmation} onChange={e=>setConfirmation(e.target.value)} disabled={pending} className={field}/></label>
      </>}
      {error && <p role="alert" className="text-xs text-rose-300">{error}</p>}
      {mode && <div className="grid grid-cols-2 gap-2"><button type="button" disabled={pending} onClick={()=>{setMode(null);setError("");setConfirmation("");}} className={entryButtonClass()}>Cancel</button><button type="button" disabled={pending||(mode==="delete"?confirmation!=="DELETE":confirmation!=="TRANSFER"||!destination||!house)} className={entryButtonClass("danger")} onClick={confirm}>{pending?"Working...":mode==="delete"?deleteLabel:"Transfer community"}</button></div>}
    </div>
  </EntryDrawerSection>;
}
