"use client";

import { useEffect, useState } from "react";
import { previewFrequentUnitChangeAction, applyFrequentUnitChangeAction, type FrequentChangeReview } from "./frequentUnitChangeActions";

export function useReviewedUnitChange(input: {enabled:boolean;communityId:string;userId:string;sourceHouseId:string;targetHouseId:string}) {
  const {enabled,communityId,userId,sourceHouseId,targetHouseId}=input;
  const [mode,setMode]=useState<"relocation"|"correction"|null>(null);
  const [reason,setReason]=useState("");
  const [confirmed,setConfirmed]=useState(false);
  const [revision,setRevision]=useState(0);
  const [response,setResponse]=useState<{key:string;review:FrequentChangeReview}|null>(null);
  const key=JSON.stringify([communityId,userId,sourceHouseId,targetHouseId,mode,revision]);
  const review=response?.key===key ? response.review : null;
  const ready=Boolean(enabled && mode && review?.success && review.snapshot && !review.blocked &&
    (mode==="relocation" || (confirmed && reason.trim().length>=5)));
  function reset() {setMode(null);setReason("");setConfirmed(false);setResponse(null);setRevision(v=>v+1);}
  function chooseMode(next:"relocation"|"correction"){setMode(next);setReason("");setConfirmed(false);setResponse(null);}
  useEffect(()=>{
    if(!enabled||!mode||!sourceHouseId||!targetHouseId||sourceHouseId===targetHouseId) return;
    let live=true;
    previewFrequentUnitChangeAction({communityId,userId,sourceHouseId,targetHouseId,mode})
      .then(review=>{if(live)setResponse({key,review});})
      .catch(()=>{if(live)setResponse({key,review:{success:false,error:"Authorization review could not be loaded."}});});
    return ()=>{live=false;};
  },[enabled,communityId,userId,sourceHouseId,targetHouseId,mode,key]);
  async function apply() {
    if(!ready||!mode||!review?.snapshot) return {success:false,error:"Review the affected authorizations and confirm the change reason."};
    try {
      const result=await applyFrequentUnitChangeAction({communityId,userId,sourceHouseId,targetHouseId,mode,snapshot:review.snapshot,confirmed,reason:mode==="relocation"?"Resident relocation":reason});
      if(!result.success)setRevision(v=>v+1);
      return result;
    }catch{setRevision(v=>v+1);return {success:false,error:"Unit change could not be confirmed. Refresh the account before retrying."};}
  }
  return {ready,reset,apply,panel:{mode,onModeChange:chooseMode,review,reason,onReasonChange:setReason,confirmed,onConfirmedChange:setConfirmed}};
}
