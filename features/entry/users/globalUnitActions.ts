"use server";

import { requireSuperadmin } from "@/features/auth/requireSuperadmin";
import { createAdminClient } from "@/lib/supabase/admin";
import { coerceString, coerceBoolean } from "@/lib/supabase/utils";
import type { UserSearchItem } from "./actions";
import { safeSearchQuery, searchProbes, textMatchScore, unitMatchScore } from "./searchMatching";
import { getCommunityUnitDetailPageData } from "@/features/entry/communities/detailQueries";
import { getUnitRelationshipsAction } from "@/features/entry/communities/unitRelationshipActions";

export type GlobalUnitResult = {
  id: string; communityId: string; communityName: string; communityCity: string;
  label: string; isActive: boolean; unitReference: string; publicReference: string;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const LIMIT = 100;

export async function searchGlobalUnitsAction(rawQuery: string): Promise<{ units: GlobalUnitResult[]; truncated: boolean; error?: string }> {
  await requireSuperadmin();
  const query = safeSearchQuery(rawQuery);
  if (query.length < 2) return { units: [], truncated: false };
  const db = createAdminClient();
  const patterns = searchProbes(query).map(probe => `%${probe}%`);
  const communitySources = await Promise.all(patterns.flatMap(pattern =>
    ["name", "city"].map(field => db.from("communities").select("id,name,city").ilike(field, pattern).limit(LIMIT + 1))
  ));
  if (communitySources.some(source => source.error)) return { units: [], truncated: false, error: "Unable to search communities." };
  const ids = [...new Set(communitySources.flatMap(source => source.data ?? [])
    .filter(c => textMatchScore(query, c.name) || textMatchScore(query, c.city)).map(c => c.id))];
  const fields = "id,community_id,house_label,unit_reference,public_reference,is_active";
  const sources = await Promise.all([
    ...patterns.flatMap(pattern => ["house_label","unit_reference","public_reference"].map(field =>
      db.from("houses").select(fields).ilike(field, pattern).order("house_label").limit(LIMIT + 1))),
    ids.length ? db.from("houses").select(fields).in("community_id", ids).order("house_label").limit(LIMIT + 1) : Promise.resolve({data: [], error: null}),
  ]);
  if (sources.some(source => source.error)) return { units: [], truncated: false, error: "Unable to search units." };
  const score = (h: { house_label: unknown; unit_reference: unknown; public_reference: unknown; community_id: string }) =>
    Math.max(unitMatchScore(query, h.house_label), unitMatchScore(query, h.unit_reference),
      unitMatchScore(query, h.public_reference), ids.includes(h.community_id) ? 10 : 0);
  const unique = [...new Map(sources.flatMap(source => source.data ?? []).map(h => [h.id,h])).values()]
    .filter(h => score(h) > 0).sort((a,b) => score(b) - score(a) || String(a.house_label).localeCompare(String(b.house_label)));
  const selected = unique.slice(0, LIMIT);
  const communityIds = [...new Set(selected.map(h => h.community_id))];
  const context = communityIds.length ? await db.from("communities").select("id,name,city").in("id", communityIds) : {data: [], error: null};
  if (context.error) return { units: [], truncated: false, error: "Unable to load unit communities." };
  const names = new Map((context.data ?? []).map(c => [c.id,c]));
  return { truncated: unique.length > LIMIT || ids.length > LIMIT || sources.some(source => (source.data?.length ?? 0) > LIMIT) || communitySources.some(source => (source.data?.length ?? 0) > LIMIT), units: selected.map(h => ({
    id: String(h.id), communityId: String(h.community_id), communityName: String(names.get(h.community_id)?.name ?? "Unknown community"),
    communityCity: String(names.get(h.community_id)?.city ?? ""), label: String(h.house_label),
    isActive: h.is_active === true, unitReference: String(h.unit_reference ?? ""), publicReference: String(h.public_reference ?? ""),
  })) };
}

export async function getGlobalUnitAction(communityId: string, unitId: string) {
  await requireSuperadmin();
  if (!UUID.test(communityId) || !UUID.test(unitId)) return null;
  const result = await getCommunityUnitDetailPageData(communityId, unitId);
  if (!result.unit || !result.community) return null;
  const relationships = await getUnitRelationshipsAction(communityId, unitId);
  return { unit: result.unit, houses: result.houses, relationships };
}

export async function getGlobalAccountByIdAction(communityId: string, userId: string): Promise<UserSearchItem | null> {
  await requireSuperadmin();
  if (!UUID.test(communityId) || !UUID.test(userId)) return null;
  const admin = createAdminClient();
  const membership = await admin
    .from("community_members")
    .select("role,is_active")
    .eq("community_id", communityId)
    .eq("user_id", userId)
    .maybeSingle();
  if (membership.error || !membership.data) return null;

  const [profile, community, primary, account] = await Promise.all([
    admin.from("profiles")
      .select("community_id,house_id,full_name,username,phone,created_at").eq("user_id", userId).maybeSingle(),
    admin.from("communities").select("name,city").eq("id", communityId).maybeSingle(),
    admin.from("house_residents").select("house_id").eq("community_id", communityId).eq("user_id", userId)
      .eq("is_active", true).eq("is_primary", true),
    admin.auth.admin.getUserById(userId),
  ]);
  if (profile.error || !profile.data || community.error || !community.data || primary.error || account.error || !account.data.user) {
    return null;
  }

  const profileHouseId = profile.data.community_id === communityId ? coerceString(profile.data.house_id) : "";
  const primaryHouseIds = (primary.data ?? []).map(assignment => coerceString(assignment.house_id));
  const houseId = profileHouseId || (primaryHouseIds.length === 1 ? primaryHouseIds[0] : "");
  const house = houseId
    ? await admin.from("houses").select("house_label").eq("id", houseId).eq("community_id", communityId).maybeSingle()
    : null;
  if (house?.error) return null;

  return {
    source: "account",
    id: userId,
    communityId,
    communityName: coerceString(community.data.name, "Unknown community"),
    communityCity: coerceString(community.data.city),
    fullName: coerceString(profile.data.full_name, "Unnamed user"),
    email: coerceString(account.data.user.email, "No email"),
    username: coerceString(profile.data.username),
    phone: coerceString(profile.data.phone),
    houseId: house?.data ? houseId : "",
    houseLabel: coerceString(house?.data?.house_label),
    createdAt: coerceString(profile.data.created_at),
    lastSignIn: coerceString(account.data.user.last_sign_in_at),
    isActive: coerceBoolean(membership.data.is_active),
    role: coerceString(membership.data.role, "Unknown"),
    isPrimary: Boolean(house?.data && primaryHouseIds.includes(houseId)),
  };
}
