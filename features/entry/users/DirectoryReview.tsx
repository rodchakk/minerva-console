"use client";

import { useState, useMemo } from "react";
import { Search, Home, UserRound, ChevronRight, X, RotateCcw } from "lucide-react";
import { EntryDrawerTabs, EntryDrawerSection, EntryDrawerField } from "@/features/entry/components/EntryDrawerTabs";
import { entryButtonClass } from "@/components/ui/entryButtonStyles";
import { DirectoryCriticalActions, type CriticalActionAdapter } from "./DirectoryCriticalActions";

type Role="RESIDENT"|"GUARD"|"ADMIN";
type Unit={id:string;communityId:string;label:string;active:boolean;links:string[];responsible:string[];history:boolean;pending:number};
type Account={id:string;communityId:string;name:string;username:string;role:Role;unitId:string;active:boolean;history:boolean;balance:number};
type Archive={label:string;detail:string};
type RecordKey={kind:"unit"|"account";id:string};
const communities=[{id:"demo-a",name:"La Florida · Demo"},{id:"demo-b",name:"Búfalo Villa · Demo"},{id:"demo-c",name:"Paradis · Demo"}];
const communityName=(id:string)=>communities.find(c=>c.id===id)?.name??"Unknown";
const initialUnits:Unit[]=[
  {id:"u1",communityId:"demo-a",label:"Casa 1399",active:true,links:["u2"],responsible:["r1"],history:true,pending:0},
  {id:"u2",communityId:"demo-a",label:"Apartamento 04",active:true,links:["u1"],responsible:[],history:false,pending:0},
  {id:"u3",communityId:"demo-a",label:"Casa 999 · Error",active:true,links:[],responsible:[],history:false,pending:0},
  {id:"u4",communityId:"demo-a",label:"Casa 1300",active:true,links:[],responsible:[],history:true,pending:0},
  {id:"u5",communityId:"demo-b",label:"Casa B-12",active:true,links:[],responsible:[],history:false,pending:0},
  {id:"u6",communityId:"demo-b",label:"Casa B-15",active:true,links:[],responsible:[],history:false,pending:0},
  {id:"u7",communityId:"demo-c",label:"Casa P-02",active:true,links:[],responsible:[],history:false,pending:1},
];
const initialAccounts:Account[]=[
  {id:"r1",communityId:"demo-a",name:"Eren · Demo",username:"eren@example.test",role:"RESIDENT",unitId:"u1",active:true,history:true,balance:450},
  {id:"r2",communityId:"demo-a",name:"Mika · Demo",username:"mika@example.test",role:"RESIDENT",unitId:"u1",active:true,history:false,balance:0},
  {id:"g3",communityId:"demo-a",name:"Guard 03 · Unused",username:"guard.demo03",role:"GUARD",unitId:"",active:false,history:false,balance:0},
  {id:"g4",communityId:"demo-a",name:"Guard 04 · Unused",username:"guard.demo04",role:"GUARD",unitId:"",active:false,history:false,balance:0},
  {id:"g1",communityId:"demo-a",name:"Guard 01 · History",username:"guard.demo01",role:"GUARD",unitId:"",active:false,history:true,balance:0},
  {id:"a1",communityId:"demo-b",name:"Admin · Demo",username:"admin@example.test",role:"ADMIN",unitId:"",active:true,history:true,balance:0},
];
const status=(active:boolean)=> <span className={`rounded border px-2 py-1 text-[11px] ${active?"border-emerald-400/20 text-emerald-200":"border-white/10 text-[#A9A3B2]"}`}>{active?"Active":"Inactive"}</span>;
export function DirectoryReview(){
  const [units,setUnits]=useState(initialUnits);
  const [accounts,setAccounts]=useState(initialAccounts);
  const [archive,setArchive]=useState<Archive[]>([]);
  const [query,setQuery]=useState("");
  const [filter,setFilter]=useState<"all"|"users"|"units"|"GUARD"|"RESIDENT"|"ADMIN"|"inactive">("all");
  const [stack,setStack]=useState<RecordKey[]>([]);
  const [tab,setTab]=useState("overview");
  const [notice,setNotice]=useState("");
  const [revision,setRevision]=useState(0);
  const selected=stack.at(-1);
  const unit=selected?.kind==="unit"?units.find(u=>u.id===selected.id):undefined;
  const account=selected?.kind==="account"?accounts.find(u=>u.id===selected.id):undefined;
  const members=(id:string)=>accounts.filter(a=>a.unitId===id);
  const unitLabel=(id:string)=>units.find(u=>u.id===id)?.label??"Not assigned";
  const caps=(kind:"unit"|"account",id:string,communityId:string)=>{
    const u=units.find(u=>u.id===id&&u.communityId===communityId);
    const a=accounts.find(a=>a.id===id&&a.communityId===communityId);
    return {deleteEligible:kind==="unit"?Boolean(u&&!u.history&&!u.pending&&!u.links.length&&!u.responsible.length&&!members(id).length):Boolean(a&&!a.active&&!a.history&&!a.unitId&&a.role!=="ADMIN"),transferEligible:kind==="account"&&Boolean(a?.role==="RESIDENT"&&a.active)};
  };
  const adapter:CriticalActionAdapter={
    capabilities:async(kind,target)=>caps(kind,target.id,target.communityId),
    communities:async(target)=>communities.filter(c=>c.id!==target.communityId),
    units:async(_,destination,term)=>units.filter(u=>u.active&&u.communityId===destination&&u.label.toLowerCase().includes(term.toLowerCase())).map(u=>({id:u.id,label:u.label})),
    deleteEntity:async(kind,target,confirmation)=>{
      if(confirmation!=="DELETE"||!caps(kind,target.id,target.communityId).deleteEligible)return {success:false,error:"Record is not eligible."};
      const label=kind==="unit"?unitLabel(target.id):accounts.find(a=>a.id===target.id)?.name??target.id;
      setArchive(old=>[...old,{label,detail:"Deleted unused record · administrative audit retained"}]);
      if(kind==="unit")setUnits(old=>old.filter(u=>u.id!==target.id));else setAccounts(old=>old.filter(a=>a.id!==target.id));
      setNotice(label+" deleted (demo only).");return {success:true};
    },
    transfer:async(target,destination,house,confirmation)=>{
      const a=accounts.find(a=>a.id===target.id&&a.communityId===target.communityId);
      const h=units.find(u=>u.id===house&&u.communityId===destination&&u.active);
      if(!a||!h||destination===target.communityId||confirmation!=="TRANSFER"||!caps("account",target.id,target.communityId).transferEligible)return {success:false,error:"Invalid destination or account."};
      if(units.some(u=>u.responsible.includes(a.id)))return {success:false,error:"End active unit responsibilities before transfer."};
      if(archive.some(x=>x.label===a.name&&x.detail.startsWith("Origin: "+communityName(destination))))return {success:false,error:"Destination already has membership history."};
      setArchive(old=>[...old,{label:a.name,detail:"Origin: "+communityName(a.communityId)+" · "+unitLabel(a.unitId)+" · historical balance L "+a.balance+" · access history retained"}]);
      setAccounts(old=>old.map(x=>x.id===a.id?{...x,communityId:destination,unitId:house,history:false,balance:0}:x));
      setNotice(a.name+" transferred (demo only). Identity unchanged.");return {success:true};
    }
  };
  function open(kind:RecordKey["kind"],id:string,push=false){setStack(old=>push?[...old,{kind,id}]:[{kind,id}]);setTab(kind==="unit"?"overview":"account");}
  function back(){const prev=stack.at(-2);setStack(old=>old.slice(0,-1));setTab(prev?.kind==="unit"?"overview":"account");}
  function changed(){setStack([]);setRevision(n=>n+1);}
  const match=(...terms:string[])=>terms.join(" ").toLowerCase().includes(query.toLowerCase().trim());
  const matchingUnits=units.filter(u=>match(u.label,communityName(u.communityId)));
  const matchingAccounts=accounts.filter(a=>match(a.name,a.username,communityName(a.communityId),unitLabel(a.unitId),a.role));
  const visibleUnits=filter==="all"||filter==="units"?matchingUnits:[];
  const visibleAccounts=matchingAccounts.filter(a=>filter==="all"||filter==="users"||filter===a.role||(filter==="inactive"&&!a.active));
  const tabs=unit?[{id:"overview",label:"Overview"},{id:"household",label:"Household"},{id:"operational",label:"Operational"},{id:"connections",label:"Unit connections"},{id:"actions",label:"Actions"}]:[{id:"account",label:"Account"},{id:"household",label:"Household"},{id:"operational",label:"Operational"},...(account&&(caps("account",account.id,account.communityId).deleteEligible||caps("account",account.id,account.communityId).transferEligible)?[{id:"critical",label:"Critical actions"}]:[])];
  function unlink(a:string,b:string){setUnits(old=>old.map(u=>u.id===a?{...u,links:u.links.filter(id=>id!==b)}:u.id===b?{...u,links:u.links.filter(id=>id!==a)}:u));setArchive(old=>[...old,{label:unitLabel(a),detail:"Administrative relationship ended: "+unitLabel(b)}]);setRevision(n=>n+1);}
  return <div className="space-y-3 text-[#D6D0DC]">
    <div className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-xs font-semibold tracking-widest text-[#BEB4FF]">ENTRY / DIRECTORY</p><h1 className="text-2xl font-semibold text-white">Global Search · V3 review</h1></div><button type="button" className={entryButtonClass("secondary")} onClick={()=>{setUnits(initialUnits);setAccounts(initialAccounts);setArchive([]);setStack([]);setNotice("");setQuery("");setFilter("all");setRevision(n=>n+1);}}><RotateCcw className="size-4"/>Reset demo</button></div>
    <div className="rounded-lg border border-violet-400/25 bg-violet-500/10 p-3 text-xs text-[#D8D1FF]"><strong>SYNTHETIC REVIEW · NO DATABASE WRITES.</strong> UI uses Console drawer components and the actual Critical actions component with a browser-only adapter. All records are fictional. Refresh resets the demo.</div>
    {notice&&<p role="status" className="rounded border border-emerald-400/20 bg-emerald-500/10 p-3 text-xs text-emerald-100">{notice}</p>}
    <section className="rounded-[10px] border border-[#141119] bg-[#24202B] p-3"><label className="relative block"><Search className="absolute left-3 top-3.5 size-4 text-[#8F879D]"/><input aria-label="Global search" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search name, email, username, unit or community..." className="h-11 w-full rounded-lg border border-[#141119] bg-[#201C27] pl-10 pr-3 text-sm text-white outline-none focus:ring-2 focus:ring-[#7553FF]"/></label></section>
    <div className="flex flex-wrap gap-2">{(["all","users","units","RESIDENT","ADMIN","GUARD","inactive"] as const).map(f=><button key={f} type="button" onClick={()=>setFilter(f)} className={entryButtonClass(filter===f?"primary":"secondary")}>{({all:"All",users:"Users",units:"Units",RESIDENT:"Residents",ADMIN:"Admins",GUARD:"Guards",inactive:"Inactive"})[f]} <span className="opacity-70">{f==="all"?matchingUnits.length+matchingAccounts.length:f==="units"?matchingUnits.length:matchingAccounts.filter(a=>f==="users"||a.role===f||(f==="inactive"&&!a.active)).length}</span></button>)}</div>
    <section className="rounded-[10px] border border-[#141119] bg-[#24202B]"><div className="border-b border-[#141119] p-4"><h2 className="text-sm font-semibold text-white">{visibleUnits.length+visibleAccounts.length} results</h2><p className="mt-1 text-xs text-[#8F879D]">Select a user or unit to manage without leaving the workspace.</p></div><div className="overflow-auto"><table className="w-full min-w-[720px] text-left text-xs"><thead className="bg-[#1F1B26] text-[#8F879D]"><tr>{["Result","Community","Unit","Role","Status",""].map((l,i)=><th key={i} className="px-4 py-3 uppercase tracking-wider">{l}</th>)}</tr></thead><tbody className="divide-y divide-[#141119]">{visibleUnits.map(u=><tr key={u.id} onClick={()=>open("unit",u.id)} tabIndex={0} onKeyDown={e=>{if(e.key==="Enter")open("unit",u.id)}} className="cursor-pointer hover:bg-white/[0.03]"><td className="px-4 py-3 font-semibold text-white"><span className="flex items-center gap-2"><Home className="size-5 text-[#BEB4FF]"/>{u.label}</span></td><td className="px-4">{communityName(u.communityId)}</td><td className="px-4">{u.label}</td><td className="px-4">Unit</td><td className="px-4">{status(u.active)}</td><td className="px-3"><ChevronRight className="size-4"/></td></tr>)}{visibleAccounts.map(a=><tr key={a.id} onClick={()=>open("account",a.id)} tabIndex={0} onKeyDown={e=>{if(e.key==="Enter")open("account",a.id)}} className="cursor-pointer hover:bg-white/[0.03]"><td className="px-4 py-3"><div className="flex items-center gap-2"><UserRound className="size-5 text-[#BEB4FF]"/><div><p className="font-semibold text-white">{a.name}</p><p className="text-[10px] text-[#A9A3B2]">{a.username}</p></div></div></td><td className="px-4">{communityName(a.communityId)}</td><td className="px-4">{unitLabel(a.unitId)}</td><td className="px-4">{a.role}</td><td className="px-4">{status(a.active)}</td><td className="px-3"><ChevronRight className="size-4"/></td></tr>)}</tbody></table></div></section>
    <div className="flex flex-wrap gap-2">{[["unit","u1","Linked household"],["unit","u2","Blocked unit"],["unit","u3","Empty unit"],["account","g3","Unused guard"],["account","g1","Guard with history"],["account","r2","Transfer resident"]].map(([kind,id,label])=><button key={id} type="button" disabled={!(kind==="unit"?units:accounts).some(x=>x.id===id)} className={entryButtonClass("secondary")} onClick={()=>open(kind as RecordKey["kind"],id)}>{label}</button>)}</div>
    <EntryDrawerSection title="Demo audit trail">{archive.length?archive.map((a,i)=><EntryDrawerField key={i} label={a.label}>{a.detail}</EntryDrawerField>):<p className="p-4 text-xs text-[#A9A3B2]">No demo changes yet.</p>}</EntryDrawerSection>
    {(unit||account)&&<aside aria-label={unit?"Unit management":"User management"} className={`fixed bottom-5 right-5 top-[76px] z-50 flex ${unit?"w-[440px]":"w-[560px]"} flex-col overflow-hidden rounded-[10px] border border-[#141119] bg-[#292431] shadow-[0_24px_70px_rgba(0,0,0,0.45)] max-xl:inset-x-0 max-xl:bottom-0 max-xl:top-[54px] max-xl:w-auto max-xl:rounded-none`}>
      <header className="flex justify-between border-b border-[#141119] p-4"><div>{stack.length>1&&<button onClick={back} className="mb-2 text-xs text-[#BEB4FF]">‹ Back</button>}<p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#BEB4FF]">{unit?"Unit management":"User management"}</p><h2 className="mt-2 text-lg font-semibold text-white">{unit?.label??account?.name}</h2><p className="text-xs text-[#A9A3B2]">{communityName(unit?.communityId??account!.communityId)}</p><div className="mt-3 flex gap-2">{account&&<span className="rounded border border-violet-400/20 px-2 py-1 text-[11px] text-[#D8D1FF]">{account.role}</span>}{status(unit?.active??account!.active)}</div></div><button type="button" aria-label="Close drawer" onClick={()=>setStack([])} className="grid size-8 place-items-center rounded border border-[#141119] bg-[#2E2936] text-[#A9A3B2]"><X className="size-4"/></button></header>
      <EntryDrawerTabs label="Directory sections" tabs={tabs} value={tab} onChange={setTab}/>
      <div className="min-h-0 flex-1 space-y-3.5 overflow-y-auto p-3.5">
        {unit&&tab==="overview"&&<><EntryDrawerSection title="Unit information"><EntryDrawerField label="Unit">{unit.label}</EntryDrawerField><EntryDrawerField label="Status">{unit.active?"Active":"Inactive"}</EntryDrawerField><EntryDrawerField label="Resident count">{members(unit.id).length}</EntryDrawerField></EntryDrawerSection><EntryDrawerSection title="Access summary"><EntryDrawerField label="Last access">{unit.history?"Nov 27, 2026":"No access recorded"}</EntryDrawerField><EntryDrawerField label="Pending activation">{unit.pending}</EntryDrawerField></EntryDrawerSection><EntryDrawerSection title="Unit connections"><EntryDrawerField label="Linked units">{unit.links.length}</EntryDrawerField><EntryDrawerField label="Responsible people">{unit.responsible.length}</EntryDrawerField></EntryDrawerSection></>}
        {account&&tab==="account"&&<><EntryDrawerSection title="Account details"><EntryDrawerField label="Access identity">{account.username}</EntryDrawerField><EntryDrawerField label="Role">{account.role}</EntryDrawerField><EntryDrawerField label="Community">{communityName(account.communityId)}</EntryDrawerField><EntryDrawerField label="Unit">{unitLabel(account.unitId)}</EntryDrawerField></EntryDrawerSection><EntryDrawerSection title="Account actions"><div className="p-3"><button className={entryButtonClass(account.active?"danger":"secondary","w-full")} onClick={()=>{setAccounts(old=>old.map(a=>a.id===account.id?{...a,active:!a.active}:a));setRevision(n=>n+1);}}>{account.active?"Deactivate account":"Reactivate account"}</button><p className="mt-2 text-xs text-[#A9A3B2]">Existing account-edit controls are available in the real read-only Console preview.</p></div></EntryDrawerSection></>}
        {tab==="household"&&<><EntryDrawerSection title="Household">{(unit?members(unit.id):account?.unitId?members(account.unitId):[]).map(a=><button key={a.id} onClick={()=>open("account",a.id,true)} className="flex w-full items-center justify-between border-b border-white/5 px-4 py-3 text-left text-sm text-white">{a.name}<ChevronRight className="size-4"/></button>)}{!(unit?members(unit.id):account?.unitId?members(account.unitId):[]).length&&<p className="p-4 text-xs text-[#A9A3B2]">No residents linked.</p>}</EntryDrawerSection>{account?.unitId&&<EntryDrawerSection title="Unit connections"><button onClick={()=>open("unit",account.unitId,true)} className="w-full p-3 text-left text-sm text-white">Open {unitLabel(account.unitId)}</button>{units.find(u=>u.id===account.unitId)?.links.map(id=><button key={id} onClick={()=>open("unit",id,true)} className="w-full border-t border-white/5 p-3 text-left text-sm text-white">{unitLabel(id)}</button>)}</EntryDrawerSection>}</>}
        {unit&&tab==="operational"&&<EntryDrawerSection title="Operational context"><EntryDrawerField label="Activation queue">{unit.pending?unit.pending+" pending":"Queue clear"}</EntryDrawerField><EntryDrawerField label="Access activity">{unit.history?"Nov 27, 2026":"No access recorded"}</EntryDrawerField><EntryDrawerField label="Unit status">{unit.active?"Active":"Inactive"}</EntryDrawerField></EntryDrawerSection>}
        {account&&tab==="operational"&&<><EntryDrawerSection title="Account activity"><EntryDrawerField label="Last sign-in">{account.history?"Nov 27, 2026":"Not recorded"}</EntryDrawerField><EntryDrawerField label="Account created">Sep 16, 2026</EntryDrawerField><EntryDrawerField label="Account status">{account.active?"Active":"Inactive"}</EntryDrawerField><EntryDrawerField label="Role">{account.role}</EntryDrawerField><EntryDrawerField label="Household role">{account.unitId?"Resident":"Not assigned"}</EntryDrawerField></EntryDrawerSection><div className="rounded-lg border border-violet-400/20 bg-violet-500/5 p-3 text-xs text-[#D3CEDA]"><strong>Access context</strong><p className="mt-2">{account.role==="RESIDENT"?"Resident access is tied to the assigned community unit and account activation state.":"Operator access is not tied to a residential unit."}</p></div></>}
        {unit&&tab==="connections"&&<><EntryDrawerSection title="Related units">{unit.links.map(id=><div key={id} className="flex items-center justify-between gap-2 p-3"><button onClick={()=>open("unit",id,true)} className="text-sm text-white hover:underline">{unitLabel(id)}</button><button className={entryButtonClass("secondary")} onClick={()=>unlink(unit.id,id)}>Remove</button></div>)}{!unit.links.length&&<p className="p-3 text-xs text-[#A9A3B2]">No related units.</p>}</EntryDrawerSection><EntryDrawerSection title="Responsible contacts">{unit.responsible.map(id=><div key={id} className="flex items-center justify-between gap-2 p-3"><button className="text-sm text-white hover:underline" onClick={()=>open("account",id,true)}>{accounts.find(a=>a.id===id)?.name}</button><button className={entryButtonClass("secondary")} onClick={()=>{setUnits(old=>old.map(u=>u.id===unit.id?{...u,responsible:u.responsible.filter(r=>r!==id)}:u));setRevision(n=>n+1);}}>Remove</button></div>)}{!unit.responsible.length&&<p className="p-3 text-xs text-[#A9A3B2]">No responsible contacts.</p>}</EntryDrawerSection></>}
        {unit&&tab==="actions"&&<><EntryDrawerSection title="Unit actions"><div className="p-3"><button className={entryButtonClass(unit.active?"danger":"secondary","w-full")} onClick={()=>{setUnits(old=>old.map(u=>u.id===unit.id?{...u,active:!u.active}:u));setRevision(n=>n+1);}}>{unit.active?"Deactivate unit":"Reactivate unit"}</button></div></EntryDrawerSection><DirectoryCriticalActions key={unit.id+revision} kind="unit" target={{id:unit.id,communityId:unit.communityId,label:unit.label,communityName:communityName(unit.communityId)}} caps={caps("unit",unit.id,unit.communityId)} adapter={adapter} onChanged={changed}/></>}
        {account&&tab==="critical"&&<DirectoryCriticalActions key={account.id+revision} kind="account" target={{id:account.id,communityId:account.communityId,label:account.name,communityName:communityName(account.communityId)}} caps={caps("account",account.id,account.communityId)} adapter={adapter} onChanged={changed}/>}
      </div><footer className="border-t border-[#141119] p-3"><p className="text-[10px] text-[#8F879D]">Synthetic data · No production mutations</p></footer>
    </aside>}
  </div>;
}
