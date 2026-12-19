"use server";

import { revalidatePath } from "next/cache";
import { requireSuperadmin } from "@/features/auth/requireSuperadmin";
import {
  getEntryPreviewReadOnlyError,
  getResidentFacingBaseUrl,
} from "@/features/entry/deploymentBoundary";
import {
  decryptPatronatoReviewToken,
  encryptPatronatoReviewToken,
  timingSafeHashEqual,
} from "@/features/entry/communityRegistration/admin/campaignLinkEncryption";
import {
  createPatronatoReviewToken,
  hashPatronatoReviewToken,
  parsePatronatoReviewUrl,
} from "@/features/entry/communityRegistration/patronato/token";
import { createAdminClient } from "@/lib/supabase/admin";

const PATRONATO_LINK_DAYS = 30;

type Scope = { communityId: string; campaignId: string };
export type PatronatoLinkState =
  | { kind: "none" | "closed" | "unavailable" }
  | { kind: "ready" | "legacy" | "expired"; tokenId: string; expiresAt: string };
export type PatronatoLinkResult =
  | { success: true; data: { tokenId: string; reviewUrl: string; expiresAt: string } }
  | { success: false; error: string };

function isShareableStatus(status: unknown) {
  return status === "open" || status === "review";
}

async function loadActivePatronatoLink(scope: Scope) {
  const supabase = createAdminClient();
  const { data: campaign, error: campaignError } = await supabase
    .from("community_registration_campaigns")
    .select("id,community_id,status")
    .eq("id", scope.campaignId)
    .eq("community_id", scope.communityId)
    .maybeSingle();

  if (campaignError) return { state: { kind: "unavailable" } as PatronatoLinkState };
  if (!campaign || !isShareableStatus(campaign.status)) {
    return { state: { kind: "closed" } as PatronatoLinkState };
  }

  const { data: token, error: tokenError } = await supabase
    .from("community_registration_access_tokens")
    .select("id,token_hash,expires_at,consumed_at,revoked_at,encrypted_patronato_token_payload")
    .eq("campaign_id", scope.campaignId)
    .eq("token_type", "patronato_review")
    .eq("status", "active")
    .maybeSingle();
  if (tokenError) return { state: { kind: "unavailable" } as PatronatoLinkState };
  if (!token) return { state: { kind: "none" } as PatronatoLinkState };

  const expiresAt = String(token.expires_at ?? "");
  const tokenId = String(token.id);
  if (token.consumed_at || token.revoked_at || !expiresAt || !Number.isFinite(Date.parse(expiresAt))) {
    return { state: { kind: "unavailable" } as PatronatoLinkState };
  }
  const kind = Date.parse(expiresAt) <= Date.now()
    ? "expired"
    : token.encrypted_patronato_token_payload ? "ready" : "legacy";
  return { state: { kind, tokenId, expiresAt } as PatronatoLinkState, token };
}

export async function getPatronatoReviewLinkState(scope: Scope): Promise<PatronatoLinkState> {
  await requireSuperadmin();
  const { state } = await loadActivePatronatoLink(scope);
  // Never include hash, ciphertext or plaintext in the initial page props.
  return state;
}

function linkResult(baseUrl: string, token: string, tokenId: string, expiresAt: string): PatronatoLinkResult {
  return { success: true, data: {
    tokenId, expiresAt, reviewUrl: `${baseUrl}/entry/patronato/${encodeURIComponent(token)}`,
  }};
}

function refreshReview(scope: Scope) {
  revalidatePath(`/products/entry/communities/${scope.communityId}/registration`);
}

export async function createPatronatoReviewLink(input: Scope & {
  expectedActiveTokenId: string | null;
}): Promise<PatronatoLinkResult> {
  const auth = await requireSuperadmin();
  const previewError = getEntryPreviewReadOnlyError();
  if (previewError) return { success: false, error: previewError };
  const { state } = await loadActivePatronatoLink(input);
  if (state.kind === "closed" || state.kind === "unavailable") {
    return { success: false, error: "The Patronato review link is unavailable." };
  }
  const activeId = "tokenId" in state ? state.tokenId : null;
  if (activeId !== input.expectedActiveTokenId) {
    return { success: false, error: "The current link changed. Refresh and try again." };
  }

  const plaintextToken = createPatronatoReviewToken();
  const expiresAt = new Date(Date.now() + PATRONATO_LINK_DAYS * 24 * 60 * 60 * 1000).toISOString();
  let encryptedPayload: string;
  let baseUrl: string;
  try {
    encryptedPayload = encryptPatronatoReviewToken(plaintextToken);
    baseUrl = await getResidentFacingBaseUrl();
  } catch {
    return { success: false, error: "Secure link recovery is not configured. The current link was not changed." };
  }

  // Atomic ciphertext persistence and explicit compare-and-replace in the database.
  const { data, error } = await createAdminClient().rpc("create_community_registration_patronato_access_v2", {
    p_campaign_id: input.campaignId,
    p_actor_user_id: auth.user.id,
    p_patronato_token_hash: hashPatronatoReviewToken(plaintextToken),
    p_expires_at: expiresAt,
    p_encrypted_token_payload: encryptedPayload,
    p_expected_active_token_id: input.expectedActiveTokenId,
  });
  if (error || !data || typeof data.patronato_access_id !== "string") {
    return { success: false, error: "Could not generate the Patronato link. Refresh to check its current status." };
  }

  refreshReview(input);
  return linkResult(baseUrl, plaintextToken, data.patronato_access_id, expiresAt);
}

export async function recoverPatronatoReviewLink(scope: Scope): Promise<PatronatoLinkResult> {
  await requireSuperadmin();
  const { state, token } = await loadActivePatronatoLink(scope);
  if (state.kind !== "ready" || !token) {
    return { success: false, error: "The current link is no longer recoverable. Refresh to check its status." };
  }
  try {
    const plaintext = decryptPatronatoReviewToken(String(token.encrypted_patronato_token_payload));
    if (!timingSafeHashEqual(hashPatronatoReviewToken(plaintext), String(token.token_hash))) {
      return { success: false, error: "The current link could not be verified." };
    }
    return linkResult(await getResidentFacingBaseUrl(), plaintext, state.tokenId, state.expiresAt);
  } catch {
    return { success: false, error: "Could not recover the current link. It has not been replaced." };
  }
}

/** Migrate a legacy hash-only link by verifying the exact URL already held by the administrator. */
export async function saveExistingPatronatoReviewLink(input: Scope & {
  tokenId: string; reviewUrl: string;
}): Promise<PatronatoLinkResult> {
  await requireSuperadmin();
  const previewError = getEntryPreviewReadOnlyError();
  if (previewError) return { success: false, error: previewError };
  const { state, token } = await loadActivePatronatoLink(input);
  if (state.kind !== "legacy" || !token || state.tokenId !== input.tokenId) {
    return { success: false, error: "The active link changed. Refresh to check its status." };
  }
  try {
    const baseUrl = await getResidentFacingBaseUrl();
    const plaintext = parsePatronatoReviewUrl(input.reviewUrl, baseUrl);
    if (!plaintext || !timingSafeHashEqual(hashPatronatoReviewToken(plaintext), String(token.token_hash))) {
      return { success: false, error: "This URL does not match the current active Patronato link." };
    }
    const encryptedPayload = encryptPatronatoReviewToken(plaintext);
    const { data, error } = await createAdminClient()
      .from("community_registration_access_tokens")
      .update({ encrypted_patronato_token_payload: encryptedPayload })
      .eq("id", state.tokenId)
      .eq("campaign_id", input.campaignId)
      .eq("token_type", "patronato_review")
      .eq("token_hash", String(token.token_hash))
      .eq("status", "active")
      .gt("expires_at", new Date().toISOString())
      .is("consumed_at", null)
      .is("revoked_at", null)
      .is("encrypted_patronato_token_payload", null)
      .select("id")
      .maybeSingle();
    if (error || !data) return { success: false, error: "Could not save this link. Refresh and try again." };
    refreshReview(input);
    return linkResult(baseUrl, plaintext, state.tokenId, state.expiresAt);
  } catch {
    return { success: false, error: "Could not securely save this link. The current link has not been replaced." };
  }
}
