"use server";

import { requireSuperadmin } from "@/features/auth/requireSuperadmin";
import { getEntryPreviewReadOnlyError } from "@/features/entry/deploymentBoundary";
import { createClient } from "@/lib/supabase/server";
import { revalidatePath } from "next/cache";

type Kind = "unit" | "account";
type Target = {communityId:string;id:string};
export type DirectoryCapabilities = {deleteEligible:boolean;transferEligible:boolean};
export type DestinationCommunity = {id:string;name:string};
export type DestinationUnit = {id:string;label:string};
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function labEnabled() {
  if (process.env.ENTRY_DIRECTORY_LIFECYCLE_LAB !== "1" || getEntryPreviewReadOnlyError() || process.env.VERCEL_ENV === "production") return false;
  try {
    const url = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "");
    return ["127.0.0.1","localhost","[::1]"].includes(url.hostname) && !url.username && !url.password;
  } catch { return false; }
}
function validTarget(target:Target) { return UUID.test(target.id) && UUID.test(target.communityId); }
async function allowed(target:Target) {
  await requireSuperadmin();
  return labEnabled() && validTarget(target);
}
const none:DirectoryCapabilities = {deleteEligible:false,transferEligible:false};

export async function getDirectoryCapabilitiesAction(kind:Kind,target:Target):Promise<DirectoryCapabilities> {
  if (!await allowed(target) || !["unit","account"].includes(kind)) return none;
  const db=await createClient();
  const deletion=kind==="unit"
    ? db.rpc("entry_directory_unit_delete_eligible_v3",{p_community_id:target.communityId,p_house_id:target.id})
    : db.rpc("entry_directory_user_delete_eligible_v3",{p_community_id:target.communityId,p_user_id:target.id});
  const transfer=kind==="account"
    ? db.rpc("entry_directory_transfer_eligible_lab_v3",{p_community_id:target.communityId,p_user_id:target.id})
    : Promise.resolve({data:false,error:null});
  const [d,t]=await Promise.all([deletion,transfer]);
  return {deleteEligible:!d.error && d.data===true,transferEligible:!t.error && t.data===true};
}
export async function deleteDirectoryEntityAction(kind:Kind,target:Target,confirmation:string) {
  if (!await allowed(target) || !["unit","account"].includes(kind) || confirmation!=="DELETE") return {success:false,error:"This operation is not available."};
  const db=await createClient();
  const result=kind==="unit"
    ? await db.rpc("entry_directory_delete_unit_v3",{p_community_id:target.communityId,p_house_id:target.id,p_confirmation:confirmation})
    : await db.rpc("entry_directory_delete_user_v3",{p_community_id:target.communityId,p_user_id:target.id,p_confirmation:confirmation});
  if (result.error || result.data!==true) return {success:false,error:"Deletion could not be completed. The record was not confirmed deleted; refresh before retrying."};
  revalidatePath("/products/entry/users");
  revalidatePath(`/products/entry/communities/${target.communityId}`);
  revalidatePath(`/products/entry/communities/${target.communityId}/units`);
  revalidatePath(`/products/entry/communities/${target.communityId}/users`);
  return {success:true};
}
export async function getTransferCommunitiesAction(target:Target):Promise<DestinationCommunity[]> {
  if (!await allowed(target)) return [];
  const caps=await getDirectoryCapabilitiesAction("account",target);
  if (!caps.transferEligible) return [];
  const db=await createClient();
  const {data,error}=await db.from("communities").select("id,name").eq("is_active",true).neq("id",target.communityId).order("name").limit(500);
  return error?[]:(data??[]).map(row=>({id:String(row.id),name:String(row.name)}));
}
export async function getTransferUnitsAction(target:Target,destination:string,search:string):Promise<DestinationUnit[]> {
  if (!await allowed(target) || !UUID.test(destination) || destination===target.communityId) return [];
  const caps=await getDirectoryCapabilitiesAction("account",target);
  if (!caps.transferEligible) return [];
  const db=await createClient();
  let query=db.from("houses").select("id,house_label").eq("community_id",destination).eq("is_active",true);
  const term=search.trim().replace(/[%_\\]/g," ").slice(0,80);
  if(term) query=query.ilike("house_label",`%${term}%`);
  const {data,error}=await query.order("house_label").limit(100);
  return error?[]:(data??[]).map(row=>({id:String(row.id),label:String(row.house_label)}));
}
export async function transferDirectoryResidentAction(target:Target,destination:string,houseId:string,confirmation:string) {
  if (!await allowed(target) || !UUID.test(destination) || !UUID.test(houseId) || destination===target.communityId || confirmation!=="TRANSFER") return {success:false,error:"This operation is not available."};
  const db=await createClient();
  const {data,error}=await db.rpc("entry_directory_transfer_resident_lab_v3",{p_origin:target.communityId,p_destination:destination,p_house_id:houseId,p_user_id:target.id,p_confirmation:confirmation});
  if (error || data!==true) return {success:false,error:error?.message??"Transfer not confirmed. Refresh before retrying."};
  revalidatePath("/products/entry/users");
  for(const id of [target.communityId,destination]){
    revalidatePath(`/products/entry/communities/${id}`);
    revalidatePath(`/products/entry/communities/${id}/users`);
    revalidatePath(`/products/entry/communities/${id}/units`);
  }
  return {success:true};
}
