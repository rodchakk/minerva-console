"use server";

import { revalidatePath } from "next/cache";
import { requireSuperadmin } from "@/features/auth/requireSuperadmin";
import { getEntryPreviewReadOnlyError } from "@/features/entry/deploymentBoundary";
import { createClient } from "@/lib/supabase/server";

export type FrequentChangeMode = "relocation" | "correction" | "repair";
type Input = {communityId:string;userId:string;sourceHouseId:string;targetHouseId:string;mode:FrequentChangeMode};
export type FrequentChangeRow = {id:string;name:string;sourceHouseId:string;sourceLabel:string;expiresAt:string|null;schedule:string;action:"preserve"|"revoke";open:boolean;conflict:boolean;historicalLink:boolean};
export type FrequentChangeReview = {success:boolean;error?:string;rows?:FrequentChangeRow[];blocked?:string|null;snapshot?:string};
type ApplyResult = {success:boolean;error?:string;preserved?:number;revoked?:number;isPrimary?:boolean;houseLabel?:string};
function rpcArgs(input:Input) {
  return {p_community_id:input.communityId,p_user_id:input.userId,p_source_house_id:input.sourceHouseId,p_target_house_id:input.targetHouseId,p_mode:input.mode};
}
export async function previewFrequentUnitChangeAction(input:Input):Promise<FrequentChangeReview> {
  await requireSuperadmin();
  const client=await createClient();
  const {data,error}=await client.rpc("sa_preview_frequent_unit_change_v1",rpcArgs(input));
  if(error) return {success:false,error:error.code==="PGRST202"?"Authorization review is not available in this environment.":error.message};
  if (!data || typeof data.snapshot!=="string" || !Array.isArray(data.rows)) return {success:false,error:"Invalid authorization review."};
  return {success:true,rows:data.rows,blocked:data.blocked,snapshot:data.snapshot};
}
export async function applyFrequentUnitChangeAction(input:Input & {snapshot:string;confirmed:boolean;reason:string}):Promise<ApplyResult> {
  await requireSuperadmin();
  const readOnly=getEntryPreviewReadOnlyError();
  if(readOnly) return {success:false,error:readOnly};
  if(!input.snapshot || !["relocation","correction","repair"].includes(input.mode)) return {success:false,error:"A current review is required."};
  if(input.mode!=="relocation" && (!input.confirmed || input.reason.trim().length<5)) return {success:false,error:"Confirm same physical unit and enter a correction reason."};
  const client=await createClient();
  const {data,error}=await client.rpc("sa_apply_frequent_unit_change_v1",{...rpcArgs(input),p_snapshot:input.snapshot,p_confirm_same_unit:input.confirmed,p_reason:input.reason.trim()});
  if(error) return {success:false,error:error.message};
  if(data?.ok!==true) return {success:false,error:"Unit change was not confirmed."};
  revalidatePath("/products/entry/users");
  revalidatePath("/products/entry/activation");
  revalidatePath(`/field/entry/communities/${input.communityId}`);
  revalidatePath(`/field/entry/communities/${input.communityId}/people`);
  revalidatePath(`/field/entry/communities/${input.communityId}/people/units/${input.sourceHouseId}`);
  revalidatePath(`/field/entry/communities/${input.communityId}/people/units/${input.targetHouseId}`);
  revalidatePath(`/products/entry/communities/${input.communityId}`);
  revalidatePath(`/products/entry/communities/${input.communityId}/users`);
  revalidatePath(`/products/entry/communities/${input.communityId}/units`);
  revalidatePath(`/products/entry/communities/${input.communityId}/units/${input.sourceHouseId}`);
  revalidatePath(`/products/entry/communities/${input.communityId}/units/${input.targetHouseId}`);
  return {success:true,preserved:Number(data.preserved),revoked:Number(data.revoked),isPrimary:data.isPrimary===true};
}
