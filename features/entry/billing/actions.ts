"use server";

import { revalidatePath } from "next/cache";
import { requireSuperadmin } from "@/features/auth/requireSuperadmin";
import { getCommunityWithProgress } from "@/features/entry/communities/queries";
import { createEntryBillingServiceClient } from "@/lib/entry-billing/client";
import { BANK_CODES } from "@/features/entry/billing/bankCatalog";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export type BillingConsoleActionState = {
  ok: boolean | null;
  message: string;
};

export type BillingConsoleAction = (
  previousState: BillingConsoleActionState,
  formData: FormData,
) => Promise<BillingConsoleActionState>;

function uuid(value: FormDataEntryValue | null, label: string) {
  if (typeof value !== "string" || !UUID.test(value)) throw new Error(`${label} is invalid.`);
  return value;
}

function requiredText(formData: FormData, key: string, label: string, max = 200) {
  const value = formData.get(key);
  if (typeof value !== "string" || !value.trim() || value.trim().length > max) throw new Error(`${label} is invalid.`);
  return value.trim();
}

function month(value: FormDataEntryValue | null) {
  const normalized =
    typeof value === "string" && /^\d{4}-\d{2}$/.test(value)
      ? `${value}-01`
      : value;
  if (typeof normalized !== "string" || !/^\d{4}-\d{2}-01$/.test(normalized) || Number.isNaN(Date.parse(`${normalized}T00:00:00Z`))) {
    throw new Error("Effective month must be the first day of a calendar month.");
  }
  return normalized;
}

function integer(
  formData: FormData,
  key: string,
  label: string,
  minimum: number,
  maximum: number,
) {
  const raw = requiredText(formData, key, label, 30);
  if (!/^-?\d+$/.test(raw)) throw new Error(`${label} must be a whole number.`);
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value < minimum || value > maximum) {
    throw new Error(`${label} is outside the allowed range.`);
  }
  return value;
}

function moneyToCents(formData: FormData, key: string, label: string) {
  const raw = requiredText(formData, key, label, 30);
  if (!/^\d{1,13}(?:\.\d{1,2})?$/.test(raw)) {
    throw new Error(`${label} must use up to two decimal places.`);
  }
  const [whole, fraction = ""] = raw.split(".");
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  if (!Number.isSafeInteger(cents) || cents <= 0 || cents > 9_000_000_000_000_000) {
    throw new Error(`${label} is outside the allowed range.`);
  }
  return cents;
}

function actionErrorMessage(error: unknown) {
  const detail = error instanceof Error ? error.message : "";
  const messages: Array<[string, string]> = [
    ["entry_financial_admin_required", "The selected ENTRY identity is not an active financial administrator with configuration authority."],
    ["billing_configuration_incomplete", "Billing cannot be enabled until every participating unit has valid terms and a matching monthly rule."],
    ["billing_financial_staff_required", "Billing cannot be enabled until at least one active financial staff member can manage or read obligations."],
    ["billing_community_link_required", "Link this Console community to its ENTRY community before changing Billing."],
    ["community_already_provisioned", "This community already has a financial configuration."],
    ["issuer_verified_identity_required", "The selected person needs an issuer-verified financial identity before access can be granted."],
    ["billing_opening_pending", "Activation is blocked: choose how opening balances start, and post or discard any prepared opening batch first."],
    ["billing_units_required", "Activation is blocked until at least one unit participates in billing."],
    ["opening_balances_exist", "Opening balances were already prepared or published for this community; it cannot start from zero."],
    ["invalid_fee_rule", "Monthly rules take effect from next month onward. Choose a later first billing month; existing charges are not changed."],
    ["opening_cutoff_required", "Existing balances need a cutoff date."],
    ["opening_unit_already_has_ledger", "One of the units already has published balances. Published balances cannot be replaced."],
    ["active_verified_financial_principal_required", "This person needs a verified financial identity before a financial role can be assigned."],
    ["guard_financial_access_forbidden", "Security staff cannot hold financial roles in ENTRY Finanzas. No change was made."],
    ["financial_capability_required", "The linked ENTRY administrator is not allowed to assign financial roles."],
    ["Entry Billing local bridge is not configured", "The isolated ENTRY Billing bridge is unavailable. No change was made."],
    ["fetch failed", "The isolated ENTRY Billing bridge could not be reached. No change was confirmed."],
  ];
  return messages.find(([token]) => detail.includes(token))?.[1]
    ?? "ENTRY rejected the request. Review the financial prerequisites and try again.";
}

async function actionResult(
  successMessage: string,
  mutation: () => Promise<unknown>,
): Promise<BillingConsoleActionState> {
  try {
    await mutation();
    return { ok: true, message: successMessage };
  } catch (error) {
    return { ok: false, message: actionErrorMessage(error) };
  }
}

async function entryBridgeAction(formData: FormData, rpc: string, args: Record<string, unknown>) {
  const consoleCommunityId = uuid(formData.get("consoleCommunityId"), "Console community");
  const { user } = await requireConsoleCommunity(consoleCommunityId);
  const client = createEntryBillingServiceClient();
  const { data, error } = await client.rpc(rpc, {
    p_console_community_id: consoleCommunityId,
    p_console_actor_id: user.id,
    ...args,
  });
  if (error) throw new Error(`ENTRY rejected the request (${error.code ?? "unknown"}).`);
  if (data && typeof data === "object" && "ok" in data && data.ok === false) {
    const code = typeof data.code === "string" ? data.code : "validation_failed";
    throw new Error(`ENTRY rejected the request (${code}).`);
  }
  revalidatePath(`/products/entry/communities/${consoleCommunityId}/billing`);
  return data;
}

async function requireConsoleCommunity(communityId: string) {
  const { user } = await requireSuperadmin();
  const community = await getCommunityWithProgress(communityId);
  if (!community) throw new Error("Community not found or unavailable.");
  return { community, user };
}

async function linkEntryBillingCommunityMutation(formData: FormData) {
  const consoleCommunityId = uuid(formData.get("consoleCommunityId"), "Console community");
  const entryCommunityId = uuid(formData.get("entryCommunityId"), "ENTRY community");
  const entryActorId = uuid(formData.get("entryActorId"), "ENTRY financial admin");
  const { user } = await requireConsoleCommunity(consoleCommunityId);
  const client = createEntryBillingServiceClient();
  const { error } = await client.rpc("entry_billing_console_link_v1", {
    p_console_community_id: consoleCommunityId,
    p_entry_community_id: entryCommunityId,
    p_console_actor_id: user.id,
    p_entry_actor_id: entryActorId,
  });
  if (error) throw new Error(`ENTRY rejected the community link (${error.code ?? "unknown"}).`);
  revalidatePath(`/products/entry/communities/${consoleCommunityId}/billing`);
}

async function setEntryBillingEnabledMutation(formData: FormData) {
  const consoleCommunityId = uuid(formData.get("consoleCommunityId"), "Console community");
  const enabledValue = formData.get("enabled");
  if (enabledValue !== "true" && enabledValue !== "false") throw new Error("Billing state is invalid.");
  const expectedConfirmation = enabledValue === "true" ? "enable" : "disable";
  if (formData.get("confirmation") !== expectedConfirmation) {
    throw new Error("Billing state confirmation is required.");
  }
  const { user } = await requireConsoleCommunity(consoleCommunityId);
  const client = createEntryBillingServiceClient();
  const { error } = await client.rpc("entry_billing_console_set_enabled_v1", {
    p_console_community_id: consoleCommunityId,
    p_console_actor_id: user.id,
    p_enabled: enabledValue === "true",
  });
  if (error) throw new Error(`ENTRY rejected the Billing state change (${error.code ?? "unknown"}).`);
  revalidatePath(`/products/entry/communities/${consoleCommunityId}/billing`);
}

async function publishEntryBillingFeeRuleMutation(formData: FormData) {
  await entryBridgeAction(formData, "entry_billing_console_publish_fee_rule_v1", {
    p_housing_class: requiredText(formData, "housingClass", "Housing class", 80),
    p_effective_from: month(formData.get("effectiveFrom")),
    p_gross_cents: moneyToCents(formData, "grossAmount", "Monthly amount"),
    p_due_day: integer(formData, "dueDay", "Due day", 1, 31),
    p_concept_key: requiredText(formData, "conceptKey", "Concept key", 120),
    p_request_id: crypto.randomUUID(),
  });
}

async function setEntryBillingUnitParticipationMutation(formData: FormData) {
  const includedValue = formData.get("included");
  if (includedValue !== "true" && includedValue !== "false") throw new Error("Participation state is invalid.");
  await entryBridgeAction(formData, "entry_billing_console_set_unit_participation_v1", {
    p_unit_account_id: uuid(formData.get("unitAccountId"), "Unit"),
    p_included: includedValue === "true",
    p_effective_month: month(formData.get("effectiveMonth")),
  });
}

async function setEntryBillingUnitTermsMutation(formData: FormData) {
  const override = formData.get("overrideCents");
  const overrideCents = override === "" || override === null
    ? null
    : moneyToCents(formData, "overrideCents", "Custom monthly amount");
  await entryBridgeAction(formData, "entry_billing_console_set_unit_terms_v1", {
    p_unit_account_id: uuid(formData.get("unitAccountId"), "Unit"),
    p_housing_class: requiredText(formData, "housingClass", "Housing class", 80),
    p_effective_from: month(formData.get("effectiveFrom")),
    p_effective_to: null,
    p_override_cents: overrideCents,
    p_discount_cents: 0,
    p_exempt: false,
    p_reason: formData.get("reason")?.toString() ?? null,
    p_request_id: crypto.randomUUID(),
  });
}

async function manageEntryBillingStaffMutation(formData: FormData) {
  const enabledValue = formData.get("enabled");
  if (enabledValue !== "true" && enabledValue !== "false") throw new Error("Staff state is invalid.");
  const capabilities = formData.getAll("capabilities").map((value) => {
    if (typeof value !== "string") throw new Error("Capability is invalid.");
    return value;
  });
  const allowed = new Set([
    "obligations.manage", "obligations.read", "cash.receive", "cash.handover", "cash.reconcile",
    "transfers.confirm", "payments.read_all", "bank.reconcile", "config.manage", "audit.read",
    "opening.manage", "opening.approve", "opening.post",
  ]);
  if (capabilities.some((capability) => !allowed.has(capability))) throw new Error("A requested financial capability is not allowed.");
  await entryBridgeAction(formData, "entry_billing_console_manage_staff_v1", {
    p_subject_user_id: uuid(formData.get("subjectUserId"), "Financial principal"),
    p_capabilities: capabilities,
    p_enabled: enabledValue === "true",
  });
}

async function prepareEntryBillingOpeningMutation(formData: FormData) {
  const cutoffDate = requiredText(formData, "cutoffDate", "Cutoff date", 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(cutoffDate) || Number.isNaN(Date.parse(`${cutoffDate}T00:00:00Z`))) throw new Error("Cutoff date is invalid.");
  const unitAccountId = uuid(formData.get("unitAccountId"), "Unit");
  const amountCents = moneyToCents(formData, "openingAmount", "Opening balance");
  const items = [{ unit_account_id: unitAccountId, amount_cents: amountCents, concept_key: "opening_balance", due_date: cutoffDate }];
  const sourceLabel = requiredText(formData, "sourceLabel", "Source label", 200);
  const preview = await entryBridgeAction(formData, "entry_billing_console_preview_opening_v1", {
    p_cutoff_date: cutoffDate, p_source_label: sourceLabel, p_items: items,
  });
  if (!preview || typeof preview !== "object" || !("manifest_sha256" in preview)) throw new Error("Opening preview did not return a manifest.");
  await entryBridgeAction(formData, "entry_billing_console_prepare_opening_v1", {
    p_cutoff_date: cutoffDate, p_source_label: sourceLabel, p_items: items, p_request_id: crypto.randomUUID(),
  });
}

export const linkEntryBillingCommunityAction: BillingConsoleAction = async (
  _previousState,
  formData,
) => actionResult(
  "Community linked. Billing starts disabled and automatic recurrence remains off.",
  () => linkEntryBillingCommunityMutation(formData),
);
export const setEntryBillingEnabledAction: BillingConsoleAction = async (
  _previousState,
  formData,
) => {
  const enabled = formData.get("enabled") === "true";
  return actionResult(
    enabled
      ? "Billing enabled. No monthly charge was generated automatically."
      : "Billing disabled. Posted balances, receipts, and audit history were preserved.",
    () => setEntryBillingEnabledMutation(formData),
  );
};

export const publishEntryBillingFeeRuleAction: BillingConsoleAction = async (
  _previousState,
  formData,
) => actionResult(
  "Monthly fee rule saved. Charges still require explicit generation in ENTRY Admin.",
  () => publishEntryBillingFeeRuleMutation(formData),
);

export const setEntryBillingUnitParticipationAction: BillingConsoleAction = async (
  _previousState,
  formData,
) => actionResult(
  "Future unit participation updated. Existing obligations were not changed.",
  () => setEntryBillingUnitParticipationMutation(formData),
);

export const setEntryBillingUnitTermsAction: BillingConsoleAction = async (
  _previousState,
  formData,
) => actionResult(
  "Unit terms saved for future monthly generation.",
  () => setEntryBillingUnitTermsMutation(formData),
);

export const manageEntryBillingStaffAction: BillingConsoleAction = async (
  _previousState,
  formData,
) => actionResult(
  "Financial staff authorization updated and recorded for audit.",
  () => manageEntryBillingStaffMutation(formData),
);

export const prepareEntryBillingOpeningAction: BillingConsoleAction = async (
  _previousState,
  formData,
) => actionResult(
  "Opening balance batch prepared. Independent approval and posting are still required in ENTRY Admin.",
  () => prepareEntryBillingOpeningMutation(formData),
);
// ---------------------------------------------------------------------------
// R7-R2 setup assistant: batch saves from the tables, explicit opening
// decision and least-privilege financial roles. Each change still goes
// through the existing ENTRY bridge RPCs (same validation, audit and
// idempotency); nothing here writes to ENTRY directly.

const FINANCIAL_ROLE_CAPABILITIES = {
  financial_admin: ["config.manage", "obligations.manage", "obligations.read", "payments.read_all", "audit.read", "opening.manage"],
  treasurer: ["obligations.read", "transfers.confirm", "bank.reconcile", "cash.reconcile", "payments.read_all", "audit.read", "opening.approve", "opening.post"],
  collector: ["cash.receive", "cash.handover"],
} as const;
type FinancialRole = keyof typeof FINANCIAL_ROLE_CAPABILITIES | "none";

function jsonList(formData: FormData, key: string, max: number): Array<Record<string, unknown>> {
  const raw = formData.get(key);
  if (typeof raw !== "string" || raw.length > 200_000) throw new Error("Change list is invalid.");
  const parsed: unknown = JSON.parse(raw);
  if (!Array.isArray(parsed) || parsed.length > max) throw new Error("Change list is invalid.");
  return parsed.filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === "object");
}

function centsFromText(value: unknown, label: string) {
  if (typeof value !== "string" || !/^\d{1,13}(?:\.\d{1,2})?$/.test(value)) throw new Error(`${label} must use up to two decimal places.`);
  const [whole, fraction = ""] = value.split(".");
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  if (!Number.isSafeInteger(cents) || cents <= 0) throw new Error(`${label} is outside the allowed range.`);
  return cents;
}

async function saveEntryBillingUnitsMutation(formData: FormData) {
  const effectiveMonth = month(formData.get("effectiveMonth"));
  const changes = jsonList(formData, "changes", 2000);
  if (!changes.length) throw new Error("No unit changes to save.");
  for (const change of changes) {
    const unitAccountId = uuid(typeof change.unitAccountId === "string" ? change.unitAccountId : null, "Unit");
    if (typeof change.included === "boolean") {
      await entryBridgeAction(formData, "entry_billing_console_set_unit_participation_v1", {
        p_unit_account_id: unitAccountId, p_included: change.included, p_effective_month: effectiveMonth,
      });
    }
    if ("fee" in change) {
      const overrideCents = change.fee === "" || change.fee === null ? null : centsFromText(change.fee, "Individual fee");
      await entryBridgeAction(formData, "entry_billing_console_set_unit_terms_v1", {
        p_unit_account_id: unitAccountId,
        p_housing_class: typeof change.housingClass === "string" && change.housingClass.trim() ? change.housingClass.trim().slice(0, 80) : "standard",
        p_effective_from: effectiveMonth, p_effective_to: null, p_override_cents: overrideCents,
        p_discount_cents: 0, p_exempt: false, p_reason: "Individual fee set in Minerva Console", p_request_id: crypto.randomUUID(),
      });
    }
  }
}

async function saveEntryBillingStaffMutation(formData: FormData) {
  const assignments = jsonList(formData, "assignments", 500);
  if (!assignments.length) throw new Error("No personnel changes to save.");
  for (const assignment of assignments) {
    const subject = uuid(typeof assignment.userId === "string" ? assignment.userId : null, "User");
    const role = assignment.role as FinancialRole;
    if (role !== "none" && !(role in FINANCIAL_ROLE_CAPABILITIES)) throw new Error("Financial role is invalid.");
    await entryBridgeAction(formData, "entry_billing_console_manage_staff_v1", {
      p_subject_user_id: subject,
      p_capabilities: role === "none" ? [] : [...FINANCIAL_ROLE_CAPABILITIES[role]],
      p_enabled: role !== "none",
    });
  }
}

async function setEntryBillingOpeningDecisionMutation(formData: FormData) {
  const decision = formData.get("decision");
  if (decision !== "zero" && decision !== "existing") throw new Error("Opening decision is invalid.");
  const cutoffDate = decision === "existing" ? requiredText(formData, "cutoffDate", "Cutoff date", 10) : null;
  if (cutoffDate && (!/^\d{4}-\d{2}-\d{2}$/.test(cutoffDate) || Number.isNaN(Date.parse(`${cutoffDate}T00:00:00Z`)))) throw new Error("Cutoff date is invalid.");
  await entryBridgeAction(formData, "entry_billing_console_set_opening_decision_v1", {
    p_decision: decision, p_cutoff_date: cutoffDate,
  });
}

async function prepareEntryBillingOpeningBatchMutation(formData: FormData) {
  const cutoffDate = requiredText(formData, "cutoffDate", "Cutoff date", 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(cutoffDate) || Number.isNaN(Date.parse(`${cutoffDate}T00:00:00Z`))) throw new Error("Cutoff date is invalid.");
  const evidence = requiredText(formData, "sourceLabel", "Evidence reference", 200);
  const rows = jsonList(formData, "items", 100);
  const items = rows.filter((row) => typeof row.amount === "string" && row.amount !== "").map((row) => ({
    unit_account_id: uuid(typeof row.unitAccountId === "string" ? row.unitAccountId : null, "Unit"),
    amount_cents: centsFromText(row.amount, "Opening balance"),
    concept_key: "opening_balance",
    due_date: cutoffDate,
  }));
  if (!items.length) throw new Error("Enter at least one opening balance.");
  await entryBridgeAction(formData, "entry_billing_console_set_opening_decision_v1", { p_decision: "existing", p_cutoff_date: cutoffDate });
  const preview = await entryBridgeAction(formData, "entry_billing_console_preview_opening_v1", {
    p_cutoff_date: cutoffDate, p_source_label: evidence, p_items: items,
  });
  if (!preview || typeof preview !== "object" || !("manifest_sha256" in preview)) throw new Error("Opening preview did not return a manifest.");
  await entryBridgeAction(formData, "entry_billing_console_prepare_opening_v1", {
    p_cutoff_date: cutoffDate, p_source_label: evidence, p_items: items, p_request_id: crypto.randomUUID(),
  });
}

// Community projects switch (Module controls). Goes through the certified
// ENTRY contract entry_billing_console_set_projects_enabled_v1: the linked
// administrator needs config.manage; ENTRY records the change and its audit.
// Disabling keeps existing projects and contributions.
async function setEntryBillingProjectsMutation(formData: FormData) {
  const enabled = formData.get("enabled");
  if (enabled !== "true" && enabled !== "false") throw new Error("Projects switch is invalid.");
  await entryBridgeAction(formData, "entry_billing_console_set_projects_enabled_v1", { p_enabled: enabled === "true" });
}
export const setEntryBillingProjectsAction: BillingConsoleAction = async (_previousState, formData) => actionResult(
  formData.get("enabled") === "true" ? "Community projects enabled." : "Community projects disabled. Existing projects and contributions are kept.",
  () => setEntryBillingProjectsMutation(formData),
);
export const saveEntryBillingUnitsAction: BillingConsoleAction = async (_previousState, formData) => actionResult(
  "Participating units saved for future monthly generation. Existing obligations were not changed.",
  () => saveEntryBillingUnitsMutation(formData),
);
export const saveEntryBillingStaffAction: BillingConsoleAction = async (_previousState, formData) => actionResult(
  "Financial personnel updated with least-privilege roles and recorded for audit.",
  () => saveEntryBillingStaffMutation(formData),
);
export const setEntryBillingOpeningDecisionAction: BillingConsoleAction = async (_previousState, formData) => actionResult(
  "Opening decision recorded. No balance was imported.",
  () => setEntryBillingOpeningDecisionMutation(formData),
);
export const prepareEntryBillingOpeningBatchAction: BillingConsoleAction = async (_previousState, formData) => actionResult(
  "Opening balances prepared. An independent person must approve and post them in ENTRY Admin before activation.",
  () => prepareEntryBillingOpeningBatchMutation(formData),
);

// Receiving bank accounts (R7-R5). ENTRY keeps history: a changed bank or number
// creates a new account and retires the old one, so past verifications keep their
// destination. Only the account's last four digits reach the audit trail.
const BANK_ERRORS: Array<[string, string]> = [
  ["bank_code_invalid", "Choose a bank from the list."],
  ["bank_label_invalid", "Enter a short internal name for the account (up to 120 characters)."],
  ["bank_holder_invalid", "Enter the account holder exactly as the bank shows it."],
  ["bank_account_number_invalid", "Enter a valid account number (digits, spaces or dashes)."],
  ["bank_account_type_invalid", "Choose savings or checking."],
  ["bank_display_order_invalid", "Display order must be between 0 and 99."],
  ["bank_account_not_found", "This account no longer exists in ENTRY. Reload the page."],
  ["bank_account_replaced", "This account was already replaced. Reload the page to edit the current one."],
  ["entry_financial_admin_required", "The linked ENTRY identity is not an active financial administrator with configuration authority."],
];
async function saveEntryBillingBankAccountMutation(formData: FormData) {
  const consoleCommunityId = uuid(formData.get("consoleCommunityId"), "Console community");
  const idValue = formData.get("treasuryAccountId");
  const treasuryAccountId = typeof idValue === "string" && idValue ? uuid(idValue, "Bank account") : null;
  const bankCode = requiredText(formData, "bankCode", "Bank", 40);
  if (!BANK_CODES.has(bankCode)) throw new Error("bank_code_invalid");
  const accountType = requiredText(formData, "accountType", "Account type", 20);
  const order = Number(formData.get("displayOrder") ?? 0);
  const { user } = await requireConsoleCommunity(consoleCommunityId);
  const client = createEntryBillingServiceClient();
  const { data, error } = await client.rpc("entry_billing_console_save_bank_account_v1", {
    p_console_community_id: consoleCommunityId,
    p_console_actor_id: user.id,
    p_treasury_account_id: treasuryAccountId,
    p_bank_code: bankCode,
    p_label: requiredText(formData, "label", "Internal name", 120),
    p_holder_name: requiredText(formData, "holderName", "Account holder", 120),
    p_account_number: requiredText(formData, "accountNumber", "Account number", 40),
    p_account_type: accountType,
    p_active: formData.get("active") === "true",
    p_display_order: Number.isInteger(order) ? order : -1,
  });
  if (error) throw new Error(error.message || "ENTRY rejected the request.");
  revalidatePath(`/products/entry/communities/${consoleCommunityId}/billing`);
  return data;
}
export const saveEntryBillingBankAccountAction: BillingConsoleAction = async (_previousState, formData) => {
  try {
    const result = (await saveEntryBillingBankAccountMutation(formData)) as { action?: string } | null;
    const message = result?.action === "bank_account_replaced"
      ? "Bank account updated. The previous number is kept in history for past verifications."
      : result?.action === "bank_account_updated" ? "Bank account saved." : "Bank account added.";
    return { ok: true, message };
  } catch (error) {
    const detail = error instanceof Error ? error.message : "";
    return { ok: false, message: BANK_ERRORS.find(([token]) => detail.includes(token))?.[1] ?? actionErrorMessage(error) };
  }
};
