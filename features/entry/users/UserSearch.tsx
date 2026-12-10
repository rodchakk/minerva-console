"use client";

import { consoleDateTimeFormatter } from "@/lib/consoleDateTime";
import Link from "next/link";
import { GlobalUnitDrawer } from "./GlobalUnitDrawer";
import { DirectoryCriticalActions } from "./DirectoryCriticalActions";
import { getDirectoryCapabilitiesAction, type DirectoryCapabilities } from "./directoryLifecycleActions";
import { searchGlobalUnitsAction, getGlobalUnitAction, getGlobalAccountByIdAction, type GlobalUnitResult } from "./globalUnitActions";
import { useRouter } from "next/navigation";
import {
  useActionState,
  useEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
} from "react";
import { useFormStatus } from "react-dom";
import {
  Building2,
  Check,
  ChevronRight,
  Eye,
  EyeOff,
  Home,
  KeyRound,
  Mail,
  Pencil,
  Search,
  Shield,
  ShieldCheck,
  UserCheck,
  UserX,
  UsersRound,
  X,
} from "lucide-react";
import { entryButtonClass } from "@/components/ui/entryButtonStyles";
import { ActivationResidentDrawer } from "@/features/entry/activation/ActivationResidentDrawer";
import type { ActivationQueueRow } from "@/features/entry/activation/actions";
import { getActivationResidentForUsersAction } from "@/features/entry/activation/lookupActions";
import { EntryDrawerTabs, EntryDrawerSection, EntryDrawerField } from "@/features/entry/components/EntryDrawerTabs";
import { getGlobalHouseholdMembersAction, type GlobalHouseholdMember } from "@/features/entry/users/householdActions";
import { moveResidentToUnitAction } from "@/features/entry/communities/residentMoveActions";
import { previewFrequentUnitChangeAction, applyFrequentUnitChangeAction, type FrequentChangeMode, type FrequentChangeReview } from "./frequentUnitChangeActions";
import { FrequentAuthorizationReview } from "./FrequentAuthorizationReview";
import {
  getGlobalUserManagementContextAction,
  searchUsersAction,
  setCommunityUserActiveStatusAction,
  setCommunityUserUnitAction,
  updateGlobalUserIdentityAction,
  type GlobalUserHouseOption,
  type UserSearchItem,
} from "@/features/entry/users/actions";
import {
  sendCommunityUserPasswordResetEmailAction,
  setCommunityUserPasswordAction,
  setCommunityUserRoleAction,
} from "@/features/entry/users/communityUserActions";
import {
  ENTRY_ADMIN_TEMP_PASSWORD_HELPER,
  ENTRY_ADMIN_TEMP_PASSWORD_MIN_LENGTH,
} from "@/features/entry/passwordPolicy";

type ResultFilter = "all" | "users" | "units" | "RESIDENT" | "ADMIN" | "GUARD" | "inactive" | "pending";
type ManageMode = "view" | "edit" | "role" | "unit" | "password" | "status" | "repair";
type EditableCommunityRole = "ADMIN" | "RESIDENT";
type PasswordResetMode = "quick" | "email";
const UNASSIGNED_DESTINATION = "__unassigned__";

type UserDraft = {
  fullName: string;
  phone: string;
};

function userKey(user: Pick<UserSearchItem, "communityId" | "id">) {
  return `${user.communityId}::${user.id}`;
}

function isSyntheticEmail(email: string) {
  const normalized = email.trim().toLowerCase();
  return (
    !normalized ||
    normalized.endsWith("@entry.local") ||
    normalized.endsWith("@entry.internal")
  );
}

function getRoleLabel(role: string) {
  if (!role) return "Unknown";
  if (role === "UNASSIGNED") return "Unassigned";
  return role.charAt(0).toUpperCase() + role.slice(1).toLowerCase();
}

function getIdentityLabel(user: UserSearchItem) {
  if (user.username.trim()) return `@${user.username.trim()}`;
  if (!isSyntheticEmail(user.email)) return user.email;
  return "No login identity visible";
}

function getIdentityType(user: UserSearchItem) {
  if (user.username.trim()) return "Username";
  if (!isSyntheticEmail(user.email)) return "Email";
  return "Internal account";
}

function formatDate(value: string) {
  if (!value) return "Not recorded";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;

  return consoleDateTimeFormatter("en-US", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

function initials(name: string) {
  return (
    name
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? "")
      .join("") || "U"
  );
}

function RoleBadge({ role }: { role: string }) {
  const styles =
    role === "ADMIN"
      ? "border-amber-400/20 bg-amber-500/10 text-amber-200"
      : role === "GUARD"
        ? "border-cyan-400/20 bg-cyan-500/10 text-cyan-200"
        : role === "RESIDENT"
          ? "border-sky-400/20 bg-sky-500/10 text-sky-200"
          : "border-white/10 bg-white/5 text-slate-300";
  const Icon = role === "ADMIN" ? ShieldCheck : role === "GUARD" ? Shield : Home;

  return (
    <span className={`inline-flex items-center gap-1.5 rounded-[4px] border px-2 py-1 text-[11px] font-semibold ${styles}`}>
      <Icon className="size-3.5" aria-hidden />
      {getRoleLabel(role)}
    </span>
  );
}

function StatusBadge({ isActive }: { isActive: boolean }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-[4px] border px-2 py-1 text-[11px] font-semibold ${
        isActive
          ? "border-emerald-400/20 bg-emerald-500/10 text-emerald-200"
          : "border-rose-400/20 bg-rose-500/10 text-rose-200"
      }`}
    >
      <span className={`size-1.5 rounded-sm ${isActive ? "bg-emerald-300" : "bg-rose-300"}`} />
      {isActive ? "Active" : "Inactive"}
    </span>
  );
}

function FieldLabel({ children }: { children: React.ReactNode }) {
  return (
    <span className="mb-2 block text-[10px] font-semibold uppercase tracking-[0.16em] text-[#8F879D]">
      {children}
    </span>
  );
}

function SearchButton() {
  const { pending } = useFormStatus();

  return (
    <button
      type="submit"
      disabled={pending}
      className={entryButtonClass("primary", "min-w-[112px]")}
    >
      {pending ? "Searching..." : "Search"}
    </button>
  );
}

export function UserSearch() {
  const router = useRouter();
  const [state, formAction] = useActionState(searchUsersAction, { results: [] });
  const [filter, setFilter] = useState<ResultFilter>("all");
  const [unitRevision, setUnitRevision] = useState(0);
  const [unitStack, setUnitStack] = useState<GlobalUnitResult[]>([]);
  const [openedAccount, setOpenedAccount] = useState<UserSearchItem | null>(null);
  const accountNavigationRequest = useRef(0);
  const [navigationError,setNavigationError] = useState("");
  const [unitLookup, setUnitLookup] = useState<{key:string;units:GlobalUnitResult[];truncated:boolean;error?:string} | null>(null);
  const [connectionLookup, setConnectionLookup] = useState<{key:string;links:Array<{id:string;unitId:string;label:string}>;error?:string} | null>(null);
  const selectedUnit = unitStack.at(-1);
  const lookupKey = JSON.stringify([state.query,unitRevision]);
  const currentUnitLookup = unitLookup?.key === lookupKey ? unitLookup : null;
  const unitResults = currentUnitLookup?.units ?? [];
  const unitSearchError = currentUnitLookup?.error ?? "";
  const unitSearchLoading = Boolean(state.query && !currentUnitLookup);
  const unitTruncated = currentUnitLookup?.truncated ?? false;
  useEffect(() => {
    let live = true;
    if (!state.query) return;
    searchGlobalUnitsAction(state.query).then(result => {
      if (live) setUnitLookup({key:lookupKey,...result});
    }).catch(() => { if (live) setUnitLookup({key:lookupKey,units:[],truncated:false,error:"Unable to search units."}); });
    return () => { live = false; };
  }, [state.query,lookupKey]);
  function openUnit(unit: GlobalUnitResult) {
    accountNavigationRequest.current += 1;
    setNavigationError("");
    setUnitStack([unit]);
  }
  const [overrides, setOverrides] = useState<
    Record<string, Partial<UserSearchItem>>
  >({});
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [pendingResidentRow, setPendingResidentRow] = useState<ActivationQueueRow | null>(null);
  const [activationLoading, setActivationLoading] = useState(false);
  const [activationError, setActivationError] = useState<string | null>(null);
  const [userTab, setUserTab] = useState<"account" | "household" | "operational" | "critical">("account");
  const [directoryCaps,setDirectoryCaps] = useState<{key:string;caps:DirectoryCapabilities}|null>(null);
  const [workspaceNotice,setWorkspaceNotice] = useState("");
  const [householdMembers, setHouseholdMembers] = useState<GlobalHouseholdMember[]>([]);
  const [householdLoading, setHouseholdLoading] = useState(false);
  const [householdError, setHouseholdError] = useState<string | null>(null);
  const loadRequestRef = useRef(0);
  const [manageMode, setManageMode] = useState<ManageMode>("view");
  const [draft, setDraft] = useState<UserDraft | null>(null);
  const [roleDraft, setRoleDraft] =
    useState<EditableCommunityRole>("RESIDENT");
  const [unitDraft, setUnitDraft] = useState("");
  const [unitReason, setUnitReason] = useState<"relocation" | "correction" | null>(null);
  const [correctionReason, setCorrectionReason] = useState("");
  const [sameUnitConfirmed, setSameUnitConfirmed] = useState(false);
  const [authorizationReview, setAuthorizationReview] = useState<{key:string; result:FrequentChangeReview} | null>(null);
  const [repairReview, setRepairReview] = useState<{key:string; result:FrequentChangeReview} | null>(null);
  const [reviewRevision, setReviewRevision] = useState(0);
  const [houses, setHouses] = useState<GlobalUserHouseOption[]>([]);
  const [contextLoading, setContextLoading] = useState(false);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordResetMode, setPasswordResetMode] = useState<PasswordResetMode>("quick");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const results = useMemo(
    () =>
      (state.results ?? []).map((user) => ({
        ...user,
        ...(overrides[userKey(user)] ?? {}),
      })),
    [overrides, state.results],
  );

  const filteredResults = useMemo(() => {
    if (filter === "units") return [];
    if (filter === "all" || filter === "users") return results;
    if (filter === "inactive") return results.filter((user) => user.source === "account" && !user.isActive);
    if (filter === "pending") return results.filter((user) => user.source === "activation_queue");
    return results.filter((user) => user.role === filter);
  }, [filter, results]);

  const counts = useMemo(
    () => ({
      all: results.length,
      ADMIN: results.filter((user) => user.role === "ADMIN").length,
      GUARD: results.filter((user) => user.role === "GUARD").length,
      RESIDENT: results.filter((user) => user.role === "RESIDENT").length,
      inactive: results.filter((user) => user.source === "account" && !user.isActive).length,
      pending: results.filter((user) => user.source === "activation_queue").length,
    }),
    [results],
  );

  const selectedUser = useMemo(
    () =>
      selectedKey
        ? results.find((user) => userKey(user) === selectedKey) ?? (openedAccount && userKey(openedAccount) === selectedKey ? {...openedAccount,...(overrides[selectedKey] ?? {})} : null)
        : null,
    [results, selectedKey, openedAccount, overrides],
  );

  const reviewCommunity = selectedUser?.communityId ?? "";
  const reviewUser = selectedUser?.id ?? "";
  const reviewSource = selectedUser?.houseId ?? "";
  const reviewEligible = selectedUser?.source === "account" && (selectedUser.role === "ADMIN" || selectedUser.role === "RESIDENT") && Boolean(reviewSource);
  const reviewMode: FrequentChangeMode | null = manageMode === "repair" ? "repair" : manageMode === "unit" && unitDraft !== UNASSIGNED_DESTINATION && unitDraft !== reviewSource && unitDraft ? unitReason : null;
  const reviewTarget = manageMode === "repair" ? reviewSource : unitDraft;
  const reviewKey = JSON.stringify([reviewCommunity,reviewUser,reviewSource,reviewTarget,reviewMode,reviewRevision]);
  const repairKey = JSON.stringify([reviewCommunity,reviewUser,reviewSource,reviewRevision]);
  const currentReview = authorizationReview?.key === reviewKey ? authorizationReview.result : null;
  const currentRepair = repairReview?.key === repairKey ? repairReview.result : null;
  useEffect(() => {
    if (!reviewEligible || !reviewMode || !reviewTarget) return;
    let live = true;
    previewFrequentUnitChangeAction({communityId:reviewCommunity,userId:reviewUser,sourceHouseId:reviewSource,targetHouseId:reviewTarget,mode:reviewMode})
      .then(result => {if(live) setAuthorizationReview({key:reviewKey,result});})
      .catch(() => {if(live) setAuthorizationReview({key:reviewKey,result:{success:false,error:"Unable to review affected authorizations."}});});
    return () => {live=false;};
  }, [reviewEligible,reviewMode,reviewTarget,reviewCommunity,reviewUser,reviewSource,reviewKey]);
  useEffect(() => {
    if (!reviewEligible || !selectedUser?.isActive || manageMode !== "view") return;
    let live = true;
    previewFrequentUnitChangeAction({communityId:reviewCommunity,userId:reviewUser,sourceHouseId:reviewSource,targetHouseId:reviewSource,mode:"repair"})
      .then(result => {if(live) setRepairReview({key:repairKey,result});})
      .catch(() => {if(live) setRepairReview({key:repairKey,result:{success:false,error:"Repair review unavailable."}});});
    return () => {live=false;};
  }, [reviewEligible,selectedUser?.isActive,manageMode,reviewCommunity,reviewUser,reviewSource,repairKey]);
  const correctionReady = reviewMode === "relocation" || (sameUnitConfirmed && correctionReason.trim().length >= 5);
  const reviewedChangeReady = Boolean(currentReview?.success && !currentReview.blocked && currentReview.snapshot && correctionReady);
  function resetUnitReview() {
    setUnitReason(null);
    setSameUnitConfirmed(false);
    setCorrectionReason("");
    setAuthorizationReview(null);
  }

  const selectedAccountKey=selectedUser?.source==="account"?userKey(selectedUser):"";
  const capCommunity=selectedUser?.source==="account"?selectedUser.communityId:"";
  const capId=selectedUser?.source==="account"?selectedUser.id:"";
  const capRevision=JSON.stringify([selectedAccountKey,selectedUser?.isActive,selectedUser?.role,selectedUser?.houseId,unitRevision]);
  const currentDirectoryCaps=directoryCaps?.key===capRevision?directoryCaps.caps:null;
  useEffect(()=>{
    let live=true;
    if(!capCommunity||!capId)return;
    getDirectoryCapabilitiesAction("account",{communityId:capCommunity,id:capId}).then(caps=>{
      if(live)setDirectoryCaps({key:capRevision,caps});
    }).catch(()=>{if(live)setDirectoryCaps({key:capRevision,caps:{deleteEligible:false,transferEligible:false}});});
    return()=>{live=false;};
  },[capCommunity,capId,capRevision]);
  const hasCriticalActions=Boolean(currentDirectoryCaps?.deleteEligible||currentDirectoryCaps?.transferEligible);
  function refreshAfterCriticalAction(){
    setSelectedKey(null);setOpenedAccount(null);setUnitStack([]);setOverrides({});
    setWorkspaceNotice("Directory change completed.");
    setUnitRevision(n=>n+1);
    if(state.query){const data=new FormData();data.set("query",state.query);startTransition(()=>formAction(data));}
    router.refresh();
  }

  const connectionCommunity = selectedUser?.communityId;
  const connectionHouse = selectedUser?.houseId;
  const connectionKey = JSON.stringify([connectionCommunity,connectionHouse,unitRevision]);
  const currentConnections = connectionLookup?.key === connectionKey ? connectionLookup : null;
  const householdLinks = currentConnections?.links ?? [];
  const householdLinksError = currentConnections?.error ?? "";
  useEffect(() => {
    let live = true;
    if (userTab !== "household" || !connectionCommunity || !connectionHouse) return;
    getGlobalUnitAction(connectionCommunity,connectionHouse).then(data => {
      if (!live) return;
      if (!data || data.relationships.error) { setConnectionLookup({key:connectionKey,links:[],error:"Unit connections unavailable."}); return; }
      setConnectionLookup({key:connectionKey,links:data.relationships.enabled ? data.relationships.links : []});
    }).catch(() => { if (live) setConnectionLookup({key:connectionKey,links:[],error:"Unit connections unavailable."}); });
    return () => { live = false; };
  }, [userTab,connectionCommunity,connectionHouse,connectionKey]);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape" || !selectedKey || unitStack.length) return;
      // Pending resident dialogs may display a one-time PIN or password.
      // Do not unmount the shared drawer from the global Escape handler.
      if (selectedUser?.source === "activation_queue") return;

      if (manageMode !== "view") {
        setManageMode("view");
        setError(null);
        setMessage(null);
        return;
      }

      setSelectedKey(null);
      setError(null);
      setMessage(null);
    }

    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [manageMode, selectedKey, selectedUser?.source, unitStack.length]);

  function syncUser(user: UserSearchItem, changes: Partial<UserSearchItem>) {
    setOverrides((current) => ({
      ...current,
      [userKey(user)]: {
        ...(current[userKey(user)] ?? {}),
        ...changes,
      },
    }));
  }

  function closeDrawer() {
    if (isPending) return;
    loadRequestRef.current += 1;
    setSelectedKey(null);
    setPendingResidentRow(null);
    setActivationLoading(false);
    setManageMode("view");
    setMessage(null);
    setError(null);
  }

  async function navigateAccount(communityId: string, userId: string) {
    const request = ++accountNavigationRequest.current;
    setNavigationError("");
    try {
      const user = await getGlobalAccountByIdAction(communityId,userId);
      if (request !== accountNavigationRequest.current) return;
      if (!user) { setNavigationError("Account details are unavailable."); return; }
      await openUser(user);
    } catch { if (request === accountNavigationRequest.current) setNavigationError("Unable to open this account."); }
  }

  async function openUser(user: UserSearchItem) {
    accountNavigationRequest.current += 1;
    setOpenedAccount(user);
    setUnitStack([]);
    const requestId = ++loadRequestRef.current;
    setSelectedKey(userKey(user));
    setPendingResidentRow(null);
    setActivationLoading(false);
    setActivationError(null);
    setUserTab("account");
    setHouseholdMembers([]);
    setHouseholdLoading(false);
    setHouseholdError(null);
    setManageMode("view");
    setDraft({ fullName: user.fullName, phone: user.phone });
    setRoleDraft(user.role === "ADMIN" ? "ADMIN" : "RESIDENT");
    setUnitDraft(user.houseId);
    resetUnitReview();
    setPassword("");
    setConfirmPassword("");
    setPasswordResetMode("quick");
    setShowPassword(false);
    setShowConfirmPassword(false);
    setMessage(null);
    setError(null);
    setHouses([]);

    if (user.source === "activation_queue") {
      setActivationLoading(true);
      try {
        const lookup = await getActivationResidentForUsersAction(user.communityId, user.id);
        if (requestId !== loadRequestRef.current) return;
        if (lookup.success) {
          setPendingResidentRow(lookup.row);
        } else {
          setActivationError(lookup.error);
        }
      } catch {
        if (requestId === loadRequestRef.current) setActivationError("Unable to load this activation record.");
      } finally {
        if (requestId === loadRequestRef.current) setActivationLoading(false);
      }
      return;
    }
    if (!user.communityId) return;

    setContextLoading(true);
    setHouseholdLoading(Boolean(user.houseId));
    const [context, household] = await Promise.all([
      getGlobalUserManagementContextAction(user.communityId, user.id),
      user.houseId
        ? getGlobalHouseholdMembersAction(user.communityId, user.houseId)
        : Promise.resolve({ success: true as const, members: [] as GlobalHouseholdMember[] }),
    ]);
    if (requestId !== loadRequestRef.current) return;
    setContextLoading(false);
    setHouseholdLoading(false);
    if (!context.success) {
      setError(context.error ?? "Could not load community context.");
    } else {
      setHouses(context.houses);
    }
    if (household.success) {
      setHouseholdMembers(household.members);
    } else {
      setHouseholdError(household.error);
    }
  }

  function submitEdit() {
    if (!selectedUser || !draft) return;
    setError(null);
    setMessage(null);

    if (!draft.fullName.trim()) {
      setError("Full name is required.");
      return;
    }

    startTransition(async () => {
      const result = await updateGlobalUserIdentityAction({
        communityId: selectedUser.communityId,
        fullName: draft.fullName,
        phone: draft.phone,
        userId: selectedUser.id,
      });

      if (!result.success) {
        setError(result.error ?? "Could not update this account.");
        return;
      }

      syncUser(selectedUser, {
        fullName: draft.fullName.trim(),
        phone: draft.phone.trim(),
      });
      setMessage("Account details updated.");
      setManageMode("view");
      router.refresh();
    });
  }

  function submitRoleChange() {
    if (!selectedUser) return;
    setError(null);
    setMessage(null);

    if (selectedUser.role !== "ADMIN" && selectedUser.role !== "RESIDENT") {
      setError("Only Resident and Admin accounts can be changed here.");
      return;
    }

    if (roleDraft === selectedUser.role) {
      setManageMode("view");
      return;
    }

    startTransition(async () => {
      const result = await setCommunityUserRoleAction({
        communityId: selectedUser.communityId,
        role: roleDraft,
        userId: selectedUser.id,
      });

      if (!result.success) {
        setError(result.error ?? "Could not change this account role.");
        return;
      }

      syncUser(selectedUser, { role: roleDraft });
      setMessage(
        roleDraft === "ADMIN"
          ? "User promoted to Admin."
          : "User changed to Resident.",
      );
      setManageMode("view");
      router.refresh();
    });
  }

  function submitAuthorizationRepair() {
    if (!selectedUser || manageMode !== "repair" || !reviewedChangeReady || !currentReview?.snapshot) return;
    setError(null);
    setMessage(null);
    startTransition(async () => {
      const result = await applyFrequentUnitChangeAction({
        communityId:selectedUser.communityId,userId:selectedUser.id,sourceHouseId:selectedUser.houseId,targetHouseId:selectedUser.houseId,
        mode:"repair",snapshot:currentReview.snapshot!,confirmed:sameUnitConfirmed,reason:correctionReason,
      });
      if (!result.success) {
        setError(result.error ?? "Repair failed.");
        setReviewRevision(v => v+1);
        return;
      }
      setMessage(`${result.preserved ?? 0} authorization(s) repaired. Existing QR/PIN and access history were preserved.`);
      setReviewRevision(v => v+1);
      resetUnitReview();
      setManageMode("view");
      router.refresh();
    });
  }

  function submitUnitChange() {
    if (!selectedUser) return;
    setError(null);
    setMessage(null);

    if (!unitDraft) {
      setError("Select a unit.");
      return;
    }

    if (unitDraft === UNASSIGNED_DESTINATION) {
      if (!selectedUser.houseId) {
        setError("This account is already unassigned.");
        return;
      }
      if (!window.confirm(`Unassign ${selectedUser.fullName} from ${selectedUser.houseLabel || "their current unit"}? This also deactivates the account. Historical records are preserved.`)) return;
      startTransition(async () => {
        const result = await moveResidentToUnitAction({
          communityId: selectedUser.communityId,
          sourceHouseId: selectedUser.houseId,
          targetHouseId: null,
          userId: selectedUser.id,
        });
        if (!result.success) {
          setError(result.error ?? "Could not unassign this resident.");
          return;
        }
        syncUser(selectedUser, {
          houseId: "",
          houseLabel: "",
          isPrimary: false,
          isActive: false,
          role: "UNASSIGNED",
        });
        setHouseholdMembers([]);
        setHouseholdError(null);
        setMessage("Resident unassigned and account deactivated. Historical records are preserved.");
        setManageMode("view");
        router.refresh();
      });
      return;
    }

    const selectedHouse = houses.find((house) => house.id === unitDraft);
    if (!selectedHouse || !selectedHouse.isActive) {
      setError("Selected unit is no longer available.");
      return;
    }

    if (reviewEligible && (!reviewedChangeReady || !reviewMode || !currentReview?.snapshot)) {
      setError("Review the affected authorizations and confirm the change reason.");
      return;
    }
    startTransition(async () => {
      const result = reviewEligible && reviewMode && currentReview?.snapshot
        ? await applyFrequentUnitChangeAction({
          communityId:selectedUser.communityId,userId:selectedUser.id,sourceHouseId:selectedUser.houseId,targetHouseId:unitDraft,
          mode:reviewMode,snapshot:currentReview.snapshot,confirmed:sameUnitConfirmed,reason:reviewMode==="relocation" ? "Resident relocation" : correctionReason,
        })
        : await setCommunityUserUnitAction({
          communityId: selectedUser.communityId,
          houseId: unitDraft,
          userId: selectedUser.id,
        });

      if (!result.success) {
        setError(result.error ?? "Could not change this account unit.");
        setReviewRevision(v => v+1);
        return;
      }

      const wasUnassigned = selectedUser.role === "UNASSIGNED";
      syncUser(selectedUser, {
        houseId: unitDraft,
        houseLabel: result.houseLabel ?? selectedHouse.label,
        isPrimary: result.isPrimary ?? false,
        ...(wasUnassigned ? { role: "RESIDENT", isActive: false } : {}),
      });
      setMessage(
        wasUnassigned
          ? "Resident assigned to a unit. Reactivate the account separately when authorized."
          : `Unit changed to ${result.houseLabel ?? selectedHouse.label}.`,
      );
      setReviewRevision(v => v+1);
      resetUnitReview();
      setManageMode("view");
      const members = await getGlobalHouseholdMembersAction(selectedUser.communityId, unitDraft);
      if (members.success) {
        setHouseholdMembers(members.members);
        setHouseholdError(null);
      } else {
        setHouseholdMembers([]);
        setHouseholdError(members.error);
      }
      router.refresh();
    });
  }

  function submitPassword() {
    if (!selectedUser) return;
    setError(null);
    setMessage(null);

    if (password.length < ENTRY_ADMIN_TEMP_PASSWORD_MIN_LENGTH) {
      setError(ENTRY_ADMIN_TEMP_PASSWORD_HELPER);
      return;
    }

    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    startTransition(async () => {
      const result = await setCommunityUserPasswordAction({
        communityId: selectedUser.communityId,
        password,
        userId: selectedUser.id,
      });

      if (!result.success) {
        setError(result.error ?? "Could not reset this password.");
        return;
      }

      setPassword("");
      setConfirmPassword("");
      setMessage("Password reset successfully.");
      setManageMode("view");
    });
  }

  function submitPasswordResetEmail() {
    if (!selectedUser) return;
    setError(null);
    setMessage(null);

    if (isSyntheticEmail(selectedUser.email)) {
      setError("This user has no real email. Use quick password change instead.");
      return;
    }

    startTransition(async () => {
      const result = await sendCommunityUserPasswordResetEmailAction({
        communityId: selectedUser.communityId,
        userId: selectedUser.id,
      });

      if (!result.success) {
        setError(result.error ?? "Could not send the password recovery email.");
        return;
      }

      setMessage("Password reset email requested. The current password stays valid until the user completes recovery.");
      setManageMode("view");
    });
  }

  function submitStatusChange() {
    if (!selectedUser) return;
    setError(null);
    setMessage(null);

    const nextIsActive = !selectedUser.isActive;

    startTransition(async () => {
      const result = await setCommunityUserActiveStatusAction({
        communityId: selectedUser.communityId,
        isActive: nextIsActive,
        userId: selectedUser.id,
      });

      if (!result.success) {
        setError(result.error ?? "Could not change this account status.");
        return;
      }

      syncUser(selectedUser, { isActive: nextIsActive });
      setMessage(
        nextIsActive ? "Account reactivated." : "Account deactivated.",
      );
      setManageMode("view");
      router.refresh();
    });
  }

  const hasQuery = Boolean(state.query);
  const visibleUnits = filter === "all" || filter === "units" ? unitResults : [];
  const hasResults = results.length > 0 || unitResults.length > 0 || unitSearchLoading || Boolean(unitSearchError);

  return (
    <>
      <div className="space-y-3">
        {workspaceNotice && <p role="status" className="rounded-lg border border-emerald-400/20 bg-emerald-500/10 p-3 text-xs text-emerald-100">{workspaceNotice}</p>}
        <section className="relative rounded-[10px] border border-[#141119] bg-[#24202B] p-3 before:absolute before:left-0 before:top-0 before:h-px before:w-[72px] before:bg-[#7553FF]">
          <form action={formAction}>
            <div className="flex flex-col gap-2 lg:flex-row lg:items-center">
              <label className="relative min-w-0 flex-1">
                <span className="sr-only">
                  Search name, email, username, phone, unit or community
                </span>
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#8F879D]"
                  aria-hidden
                />
                <input
                  name="query"
                  type="text"
                  defaultValue={state.query}
                  className="h-11 w-full rounded-lg border border-[#141119] bg-[rgba(0,0,32,0.20)] pl-10 pr-3 text-sm text-[#E7E5EA] shadow-[inset_0_1px_0_#141119] outline-none placeholder:text-[#8F879D] focus:shadow-[inset_0_1px_0_#141119,0_0_0_2px_#7553FF]"
                  placeholder="Search name, email, username, phone, unit or community..."
                />
              </label>
              <SearchButton />
            </div>
            {state.message ? (
              <p className="mt-2 px-1 text-xs text-rose-300">{state.message}</p>
            ) : null}
          </form>
        </section>

        {hasResults ? (
          <>
            <div className="flex flex-wrap items-center gap-2">
              {([
                ["all", "All", counts.all + unitResults.length],
                ["users", "Users", counts.all],
                ["units", "Units", unitResults.length],
                ["RESIDENT", "Residents", counts.RESIDENT],
                ["ADMIN", "Admins", counts.ADMIN],
                ["GUARD", "Guards", counts.GUARD],
                ["inactive", "Inactive", counts.inactive],
                ["pending", "Pending activation", counts.pending],
              ] as const).map(([value, label, count]) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setFilter(value)}
                  className={entryButtonClass(
                    filter === value ? "primary" : "secondary",
                    "min-w-[92px]",
                  )}
                >
                  {label}
                  <span className="text-[10px] opacity-70">{count}</span>
                </button>
              ))}
            </div>

            <section className="relative min-h-[420px] overflow-hidden rounded-[10px] border border-[#141119] bg-[#24202B] before:absolute before:left-0 before:top-0 before:h-px before:w-[72px] before:bg-[#7553FF]">
              <div className="border-b border-[#141119] px-4 py-3">
                <h2 className="text-sm font-semibold text-white">
                  {filteredResults.length + visibleUnits.length} result{filteredResults.length + visibleUnits.length === 1 ? "" : "s"} for &ldquo;{state.query}&rdquo;
                </h2>
                <p className="mt-1 text-[10px] text-[#8F879D]">
                  Select a user, pending resident or unit to manage them without leaving this workspace.
                </p>
              </div>

              <div className="overflow-auto [scrollbar-gutter:stable]">
                <table className="w-full min-w-[1120px] table-fixed border-collapse text-left text-xs">
                  <colgroup>
                    <col className="w-[27%]" />
                    <col className="w-[18%]" />
                    <col className="w-[15%]" />
                    <col className="w-[12%]" />
                    <col className="w-[11%]" />
                    <col className="w-[15%]" />
                    <col className="w-9" />
                  </colgroup>
                  <thead className="sticky top-0 z-10 border-b border-[#141119] bg-[#1F1B26] text-[#8F879D]">
                    <tr className="text-[10px] uppercase tracking-[0.13em]">
                      <th className="px-4 py-2.5 font-semibold">Result</th>
                      <th className="px-4 py-2.5 font-semibold">Community</th>
                      <th className="px-4 py-2.5 font-semibold">Unit</th>
                      <th className="px-4 py-2.5 font-semibold">Role</th>
                      <th className="px-4 py-2.5 font-semibold">Status</th>
                      <th className="px-4 py-2.5 font-semibold">Last sign-in</th>
                      <th className="px-2 py-2.5"><span className="sr-only">Open details</span></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#141119] text-[#D6D0DC]">
                    {visibleUnits.map(unit => <tr key={`unit:${unit.id}`} tabIndex={0} onClick={() => openUnit(unit)} onKeyDown={event => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); openUnit(unit); } }} className={`cursor-pointer hover:bg-white/[0.018] ${selectedUnit?.id === unit.id ? "bg-violet-500/10" : ""}`}>
                      <td className="px-4 py-2.5"><div className="flex items-center gap-3"><Home className="size-5 text-[#BEB4FF]"/><span className="font-semibold text-white">{unit.label}</span></div></td>
                      <td className="px-4 py-2.5">{unit.communityName}<p className="text-[10px] text-[#8F879D]">{unit.communityCity}</p></td>
                      <td className="px-4 py-2.5">{unit.label}</td><td className="px-4 py-2.5">Unit</td><td className="px-4 py-2.5"><StatusBadge isActive={unit.isActive}/></td><td className="px-4 py-2.5">—</td><td className="px-2"><ChevronRight className="size-4"/></td>
                    </tr>)}
                    {filteredResults.map((user) => {
                      const active = selectedKey === userKey(user);

                      return (
                        <tr
                          key={userKey(user)}
                          tabIndex={0}
                          onClick={() => void openUser(user)}
                          onKeyDown={(event) => {
                            if (event.key !== "Enter" && event.key !== " ") return;
                            event.preventDefault();
                            void openUser(user);
                          }}
                          className={`cursor-pointer outline-none transition hover:bg-white/[0.018] ${
                            active
                              ? "bg-[rgba(117,83,255,0.075)] shadow-[inset_2px_0_0_#7553FF]"
                              : ""
                          }`}
                        >
                          <td className="px-4 py-2.5 align-top">
                            <div className="flex min-w-0 items-start gap-3">
                              <span className="grid size-9 shrink-0 place-items-center rounded-[6px] border border-[rgba(117,83,255,0.20)] bg-[rgba(117,83,255,0.07)] text-[10px] font-semibold text-[#D8D1FF]">
                                {initials(user.fullName)}
                              </span>
                              <div className="min-w-0">
                                <p className="truncate font-semibold text-white" title={user.fullName}>
                                  {user.fullName}
                                </p>
                                <p className="mt-1 flex items-center gap-1.5 truncate text-[10px] text-[#A9A3B2]">
                                  <Mail className="size-3 shrink-0" aria-hidden />
                                  <span className="truncate">{getIdentityLabel(user)}</span>
                                </p>
                                {user.phone ? (
                                  <p className="mt-0.5 text-[10px] text-[#8F879D]">{user.phone}</p>
                                ) : null}
                              </div>
                            </div>
                          </td>
                          <td className="px-4 py-2.5 align-top">
                            <p className="truncate font-semibold text-white" title={user.communityName}>
                              {user.communityName || "Unknown community"}
                            </p>
                            <p className="mt-1 truncate text-[10px] text-[#8F879D]">
                              {user.communityCity || "No city"}
                            </p>
                          </td>
                          <td className="px-4 py-2.5 align-top text-[#D3CEDA]">
                            <p className="truncate" title={user.houseLabel || "No unit linked"}>
                              {user.houseLabel || "No unit linked"}
                            </p>
                            {user.isPrimary ? (
                              <p className="mt-1 text-[10px] font-semibold text-[#BEB4FF]">
                                Primary resident
                              </p>
                            ) : null}
                          </td>
                          <td className="px-4 py-2.5 align-top">
                            <RoleBadge role={user.role} />
                          </td>
                          <td className="px-4 py-2.5 align-top">
                            {user.source === "activation_queue" ? (
                              <span className="inline-flex items-center rounded-[4px] border border-violet-400/25 bg-violet-500/10 px-2 py-1 text-[11px] font-semibold text-[#D8D1FF]">
                                Pending activation
                              </span>
                            ) : (
                              <StatusBadge isActive={user.isActive} />
                            )}
                          </td>
                          <td className="px-4 py-2.5 align-top text-[#D3CEDA]">
                            {user.source === "activation_queue" ? "Not activated" : formatDate(user.lastSignIn)}
                          </td>
                          <td className="px-2 py-2.5 align-middle text-right">
                            <ChevronRight className={`ml-auto size-4 ${active ? "text-[#D8D1FF]" : "text-[#8F879D]"}`} aria-hidden />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {unitSearchLoading && <p className="p-4 text-xs text-[#A9A3B2]">Searching units...</p>}
              {unitSearchError && <p role="alert" className="p-4 text-xs text-rose-300">{unitSearchError}</p>}
              {unitTruncated && <p className="p-4 text-xs text-[#A9A3B2]">Unit results limited to 100. Refine your search.</p>}
              {filteredResults.length === 0 && visibleUnits.length === 0 && !unitSearchLoading ? (
                <div className="grid min-h-56 place-items-center px-6 text-center">
                  <div>
                    <UsersRound className="mx-auto size-8 text-[#8F879D]" aria-hidden />
                    <p className="mt-3 text-sm font-semibold text-white">
                      No results match this filter
                    </p>
                    <p className="mt-1 text-xs text-[#A9A3B2]">
                      Choose another account type or search again.
                    </p>
                  </div>
                </div>
              ) : null}
            </section>
          </>
        ) : null}

        {!hasResults && hasQuery ? (
          <section className="relative rounded-[10px] border border-dashed border-[#141119] bg-[#24202B] px-6 py-12 text-center before:absolute before:left-0 before:top-0 before:h-px before:w-[72px] before:bg-[#7553FF]">
            <Search className="mx-auto size-8 text-[#8F879D]" aria-hidden />
            <p className="mt-3 text-sm font-semibold text-white">
              No ENTRY accounts, pending activations or units matched &ldquo;{state.query}&rdquo;
            </p>
            <p className="mt-1 text-xs text-[#A9A3B2]">
              Search by name, email, username, phone, unit, community, role, or status.
            </p>
          </section>
        ) : null}
      </div>

      {selectedUnit && <GlobalUnitDrawer key={selectedUnit.id} target={selectedUnit} close={() => {accountNavigationRequest.current += 1;setUnitStack([]);}} onBack={unitStack.length > 1 ? () => {accountNavigationRequest.current += 1;setUnitStack(stack => stack.slice(0,-1));} : selectedUser ? () => {accountNavigationRequest.current += 1;setUnitStack([]);} : undefined} openUnit={(id,label) => {accountNavigationRequest.current += 1;setNavigationError("");setUnitStack(stack => [...stack, {...selectedUnit,id,label}]);}} openUser={id=>navigateAccount(selectedUnit.communityId,id)} navigationError={navigationError} onChanged={() => setUnitRevision(n => n+1)}/>}
      {selectedUser?.source === "activation_queue" && pendingResidentRow && !selectedUnit ? (
        <ActivationResidentDrawer
          key={pendingResidentRow.id}
          variant="users"
          row={pendingResidentRow}
          communityId={selectedUser.communityId}
          communityName={selectedUser.communityName}
          onClose={closeDrawer}
          onChanged={async () => {
            const updated = await getActivationResidentForUsersAction(selectedUser.communityId, selectedUser.id);
            if (updated.success) {
              setPendingResidentRow(updated.row);
            } else {
              setActivationError(updated.error);
            }
            router.refresh();
          }}
        />
      ) : null}

      {selectedUser?.source === "activation_queue" && !pendingResidentRow && !selectedUnit ? (
        <div className="pointer-events-none fixed inset-0 z-50">
          <section className="pointer-events-auto absolute bottom-5 right-5 top-[76px] w-[560px] overflow-y-auto rounded-[10px] border border-[#141119] bg-[#292431] p-5 shadow-[0_24px_70px_rgba(0,0,0,0.45)] max-xl:inset-x-0 max-xl:bottom-0 max-xl:top-[54px] max-xl:w-auto max-xl:rounded-none">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-lg font-semibold text-white">{selectedUser.fullName}</h2>
              <button type="button" onClick={closeDrawer} aria-label="Close activation details" className="text-[#B7AEBD] hover:text-white"><X className="size-5"/></button>
            </div>
            <p className="mt-4 text-[13px] text-[#B7AEBD]">
              {activationLoading ? "Loading activation details..." : activationError ?? "No activation details available."}
            </p>
            <footer className="shrink-0 border-t border-[#141119] bg-[#292431] px-4 py-3">
              <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#BEB4FF]">Navigation</p>
              <div className="mt-2 grid grid-cols-2 gap-2">
                {selectedUser.houseId ? (
                  <Link href={`/products/entry/communities/${selectedUser.communityId}/units/${selectedUser.houseId}`}
                    className={entryButtonClass("secondary", "w-full")}>
                    <Home className="size-4 text-[#BEB4FF]" aria-hidden /> Open unit
                  </Link>
                ) : (
                  <span className={entryButtonClass("secondary", "w-full opacity-40 pointer-events-none")}>
                    <Home className="size-4 text-[#BEB4FF]" aria-hidden /> Open unit
                  </span>
                )}
                <Link href={`/products/entry/communities/${selectedUser.communityId}`}
                  className={entryButtonClass("secondary", "w-full")}>
                  <Building2 className="size-4 text-[#BEB4FF]" aria-hidden /> Open community
                </Link>
              </div>
            </footer>
          </section>
        </div>
      ) : null}

      {selectedUser?.source === "account" && !selectedUnit ? (
        <div className="pointer-events-none fixed inset-0 z-50">
          <section className="pointer-events-auto absolute bottom-5 right-5 top-[76px] flex w-[560px] flex-col overflow-hidden rounded-[10px] border border-[#141119] bg-[#292431] shadow-[0_24px_70px_rgba(0,0,0,0.45)] max-xl:inset-x-0 max-xl:bottom-0 max-xl:top-[54px] max-xl:w-auto max-xl:rounded-none">
            <div className="flex shrink-0 items-start justify-between gap-4 border-b border-[#141119] px-4 py-4">
              <div className="min-w-0">
                <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#BEB4FF]">
                  User management
                </p>
                <h2 className="mt-1.5 truncate text-xl font-semibold tracking-[-0.02em] text-white">
                  {selectedUser.fullName}
                </h2>
                <div className="mt-2 flex flex-wrap gap-2">
                  <RoleBadge role={selectedUser.role} />
                  <StatusBadge isActive={selectedUser.isActive} />
                  {selectedUser.isPrimary ? (
                    <span className="inline-flex items-center gap-1.5 rounded-[4px] border border-[rgba(117,83,255,0.24)] bg-[rgba(117,83,255,0.07)] px-2 py-1 text-[11px] font-semibold text-[#D8D1FF]">
                      <Home className="size-3.5" aria-hidden />
                      Primary resident
                    </span>
                  ) : null}
                </div>
              </div>
              <button
                type="button"
                onClick={closeDrawer}
                disabled={isPending}
                className="grid size-8 shrink-0 place-items-center rounded-md border border-[#141119] bg-[#2E2936] text-[#8F879D] transition hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7553FF]"
                aria-label="Close user management"
              >
                <X className="size-4" aria-hidden />
              </button>
            </div>

            <EntryDrawerTabs
              label="User management sections"
              tabs={[
                { id: "account", label: "Account" },
                { id: "household", label: "Household" },
                { id: "operational", label: "Operational" },
                ...(hasCriticalActions || userTab==="critical" ? [{ id: "critical" as const, label: "Critical actions" }] : []),
              ]}
              value={userTab}
              onChange={(next) => {
                if (isPending) return;
                setManageMode("view");
                setUserTab(next);
                setError(null);
              }}
            />

            <div key={`${selectedUser.id}:${userTab}:${manageMode}`}
              role="tabpanel"
              className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4 [scrollbar-gutter:stable]">
              {message ? (
                <div className="mb-4 rounded-lg border border-emerald-400/20 bg-emerald-500/10 px-3.5 py-3 text-xs text-emerald-100">
                  {message}
                </div>
              ) : null}
              {error ? (
                <div className="mb-4 rounded-lg border border-rose-400/20 bg-rose-500/10 px-3.5 py-3 text-xs text-rose-100">
                  {error}
                </div>
              ) : null}

              {manageMode === "view" ? (
                <>
                  {userTab === "account" ? (
                    <div className="space-y-4">
                  <section className="overflow-hidden rounded-lg border border-[#141119] bg-white/[0.012]">
                    <div className="border-b border-[#141119] px-3.5 py-3">
                      <p className="text-xs font-semibold text-white">Account details</p>
                      <p className="mt-1 text-[10px] text-[#8F879D]">
                        Identity and ENTRY context for this account.
                      </p>
                    </div>
                    <div className="divide-y divide-white/[0.06]">
                      {[
                        ["Access identity", getIdentityLabel(selectedUser)],
                        ["Identity type", getIdentityType(selectedUser)],
                        ["Phone", selectedUser.phone || "Not provided"],
                        ["Role", getRoleLabel(selectedUser.role)],
                        ["Community", selectedUser.communityName || "Unknown"],
                        ["Unit", selectedUser.houseLabel || "No unit linked"],
                      ].map(([label, value]) => (
                        <div
                          key={label}
                          className="grid grid-cols-[145px_minmax(0,1fr)] gap-3 px-3.5 py-3"
                        >
                          <span className="text-[13px] leading-5 text-[#B7AEBD]">{label}</span>
                          <strong
                            className="break-words text-right text-[13px] font-semibold leading-5 text-white"
                            title={value}
                          >
                            {value}
                          </strong>
                        </div>
                      ))}
                    </div>
                  </section>

                  <section className="rounded-lg border border-[#141119] bg-white/[0.012] p-3.5">
                    <div>
                      <p className="text-xs font-semibold text-white">Account actions</p>
                      <p className="mt-1 text-[10px] text-[#8F879D]">
                        Resolve the account task without leaving the seeker.
                      </p>
                    </div>

                    <div className="mt-3 grid gap-2 sm:grid-cols-2">
                      <button
                        type="button"
                        onClick={() => {
                          setDraft({
                            fullName: selectedUser.fullName,
                            phone: selectedUser.phone,
                          });
                          setManageMode("edit");
                          setError(null);
                          setMessage(null);
                        }}
                        className={entryButtonClass("primary", "w-full justify-between px-3.5")}
                      >
                        <span className="flex items-center gap-2">
                          <Pencil className="size-3.5" aria-hidden />
                          Edit account
                        </span>
                        <ChevronRight className="size-3.5" aria-hidden />
                      </button>

                      {selectedUser.role === "ADMIN" || selectedUser.role === "RESIDENT" ? (
                        <button
                          type="button"
                          onClick={() => {
                            setRoleDraft(selectedUser.role as EditableCommunityRole);
                            setManageMode("role");
                            setError(null);
                            setMessage(null);
                          }}
                          className={entryButtonClass("secondary", "w-full justify-between px-3.5")}
                        >
                          <span className="flex items-center gap-2">
                            <ShieldCheck className="size-3.5 text-[#BEB4FF]" aria-hidden />
                            Change role
                          </span>
                          <ChevronRight className="size-3.5 text-[#8F879D]" aria-hidden />
                        </button>
                      ) : null}

                      {selectedUser.role !== "GUARD" ? (
                        <button
                          type="button"
                          onClick={() => {
                            setUnitDraft(selectedUser.houseId);
                            resetUnitReview();
                            setManageMode("unit");
                            setError(null);
                            setMessage(null);
                          }}
                          disabled={contextLoading || houses.length === 0}
                          className={entryButtonClass("secondary", "w-full justify-between px-3.5")}
                        >
                          <span className="flex items-center gap-2">
                            <Home className="size-3.5 text-[#BEB4FF]" aria-hidden />
                            {contextLoading ? "Loading units..." : "Change unit"}
                          </span>
                          <ChevronRight className="size-3.5 text-[#8F879D]" aria-hidden />
                        </button>
                      ) : null}

                      {currentRepair?.success && (currentRepair.rows?.length ?? 0) > 0 ? (
                        <button type="button" className={entryButtonClass("secondary","w-full justify-between px-3.5")}
                          onClick={() => {resetUnitReview();setManageMode("repair");setError(null);setMessage(null);}}>
                          <span className="flex items-center gap-2"><ShieldCheck className="size-3.5 text-[#BEB4FF]" aria-hidden /> Repair authorizations ({currentRepair.rows?.length})</span>
                          <ChevronRight className="size-3.5 text-[#8F879D]" aria-hidden />
                        </button>
                      ) : null}

                      <button
                        type="button"
                        onClick={() => {
                          setPassword("");
                          setConfirmPassword("");
                          setPasswordResetMode("quick");
                          setShowPassword(false);
                          setShowConfirmPassword(false);
                          setManageMode("password");
                          setError(null);
                          setMessage(null);
                        }}
                        className={entryButtonClass("secondary", "w-full justify-between px-3.5")}
                      >
                        <span className="flex items-center gap-2">
                          <KeyRound className="size-3.5 text-[#BEB4FF]" aria-hidden />
                          Reset password
                        </span>
                        <ChevronRight className="size-3.5 text-[#8F879D]" aria-hidden />
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setManageMode("status");
                          setError(null);
                          setMessage(null);
                        }}
                        className={entryButtonClass(
                          selectedUser.isActive ? "danger" : "secondary",
                          "w-full justify-between px-3.5 sm:col-span-2",
                        )}
                      >
                        <span className="flex items-center gap-2">
                          {selectedUser.isActive ? (
                            <UserX className="size-3.5" aria-hidden />
                          ) : (
                            <UserCheck className="size-3.5 text-[#8EE2B9]" aria-hidden />
                          )}
                          {selectedUser.isActive ? "Deactivate account" : "Reactivate account"}
                        </span>
                        <ChevronRight className="size-3.5 text-[#8F879D]" aria-hidden />
                      </button>
                    </div>
                  </section>

                    </div>
                  ) : null}
                  {userTab === "household" ? (
                    <div className="space-y-3.5">
                      <p className="text-[13px] leading-5 text-[#B7AEBD]">
                        People assigned to the same residential unit.
                      </p>
                      {householdLoading ? (
                        <p className="text-[13px] text-[#B7AEBD]">Loading household members...</p>
                      ) : householdError ? (
                        <p role="alert" className="text-[13px] text-rose-200">{householdError}</p>
                      ) : !selectedUser.houseId ? (
                        <p className="rounded-lg border border-white/10 p-4 text-[13px] text-[#B7AEBD]">
                          This account is not linked to a residential unit.
                        </p>
                      ) : (
                        <EntryDrawerSection title={`Household · ${selectedUser.houseLabel || "Selected unit"}`}>
                          {householdMembers.length > 0 ? (
                            <div className="divide-y divide-white/[0.06]">
                              {householdMembers.map((member) => (
                                <div key={member.userId} className="flex items-center gap-3 px-3.5 py-3">
                                  <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-full border border-violet-400/20 bg-violet-500/10 text-[12px] font-semibold text-[#D8D1FF]">
                                    {initials(member.fullName)}
                                  </span>
                                  <div className="min-w-0 flex-1">
                                    <p className="break-words text-sm font-semibold text-white">
                                      {member.fullName}{member.userId === selectedUser.id ? " · You are viewing" : ""}
                                    </p>
                                    <p className="mt-1 break-all text-[12px] leading-4 text-[#B7AEBD]">{member.contact}</p>
                                    <p className="mt-1 text-[12px] text-[#BEB4FF]">
                                      {member.isPrimary ? "Primary resident" : getRoleLabel(member.role)}
                                      {" · "}{member.isActive ? "Active" : "Inactive"}
                                    </p>
                                  </div>
                                </div>
                              ))}
                            </div>
                          ) : (
                            <p className="px-3.5 py-4 text-[13px] text-[#B7AEBD]">No household members found for this unit.</p>
                          )}
                        </EntryDrawerSection>
                      )}
                      {selectedUser.houseId && <EntryDrawerSection title="Unit connections" description="Administrative relationships · No impact on resident access">
                        <button type="button" className="flex w-full justify-between px-3.5 py-3 text-left text-sm text-white" onClick={() => openUnit({id:selectedUser.houseId,communityId:selectedUser.communityId,communityName:selectedUser.communityName,communityCity:selectedUser.communityCity,label:selectedUser.houseLabel,isActive:true,unitReference:"",publicReference:""})}>Open {selectedUser.houseLabel || "unit"}<ChevronRight className="size-4"/></button>
                        {householdLinksError && <p role="alert" className="p-3 text-xs text-rose-300">{householdLinksError}</p>}
                        {householdLinks.map(link => <button type="button" key={link.id} className="flex w-full justify-between border-t border-white/5 px-3.5 py-3 text-left text-sm text-white" onClick={() => openUnit({id:link.unitId,communityId:selectedUser.communityId,communityName:selectedUser.communityName,communityCity:selectedUser.communityCity,label:link.label,isActive:true,unitReference:"",publicReference:""})}>{link.label}<ChevronRight className="size-4"/></button>)}
                      </EntryDrawerSection>}
                    </div>
                  ) : null}
                  {userTab === "critical" && currentDirectoryCaps && <DirectoryCriticalActions key={capRevision} kind="account" target={{communityId:selectedUser.communityId,id:selectedUser.id,label:selectedUser.fullName,communityName:selectedUser.communityName}} caps={currentDirectoryCaps} onChanged={refreshAfterCriticalAction}/>}
                  {userTab === "operational" ? (
                    <div className="space-y-3.5">
                      <p className="text-[13px] leading-5 text-[#B7AEBD]">Account activity and access context.</p>
                      <EntryDrawerSection title="Account activity">
                        <EntryDrawerField label="Last sign-in">{formatDate(selectedUser.lastSignIn)}</EntryDrawerField>
                        <EntryDrawerField label="Account created">{formatDate(selectedUser.createdAt)}</EntryDrawerField>
                        <EntryDrawerField label="Account status">{selectedUser.isActive ? "Active" : "Inactive"}</EntryDrawerField>
                        <EntryDrawerField label="Role">{getRoleLabel(selectedUser.role)}</EntryDrawerField>
                        <EntryDrawerField label="Household role">
                          {selectedUser.houseId ? (selectedUser.isPrimary ? "Primary resident" : "Household member") : "Not assigned"}
                        </EntryDrawerField>
                      </EntryDrawerSection>
                      <div className="rounded-lg border border-[rgba(117,83,255,0.20)] bg-[rgba(117,83,255,0.05)] px-3.5 py-3.5">
                        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#BEB4FF]">Access context</p>
                        <p className="mt-2 text-[13px] leading-5 text-[#D3CEDA]">
                          {selectedUser.role === "RESIDENT"
                            ? "Resident access is tied to the assigned community unit and account activation state."
                            : selectedUser.role === "GUARD"
                              ? "Guard access is operator-level and is not tied to a residential unit."
                              : "This account has elevated community access based on its assigned role."}
                        </p>
                      </div>
                    </div>
                  ) : null}
                </>
              ) : null}

              {manageMode === "edit" && draft ? (
                <div className="space-y-4">
                  <div>
                    <p className="text-sm font-semibold text-white">Edit account</p>
                    <p className="mt-1 text-xs leading-5 text-[#A9A3B2]">
                      Update identity details without changing role, unit, or access status.
                    </p>
                  </div>
                  <label>
                    <FieldLabel>Full name *</FieldLabel>
                    <input
                      value={draft.fullName}
                      onChange={(event) =>
                        setDraft((current) =>
                          current
                            ? { ...current, fullName: event.target.value }
                            : current,
                        )
                      }
                      className="h-10 w-full rounded-md border border-[#141119] bg-[rgba(0,0,32,0.20)] px-3 text-sm text-white outline-none focus:ring-2 focus:ring-[#7553FF]"
                    />
                  </label>
                  <label>
                    <FieldLabel>Phone</FieldLabel>
                    <input
                      value={draft.phone}
                      onChange={(event) =>
                        setDraft((current) =>
                          current ? { ...current, phone: event.target.value } : current,
                        )
                      }
                      className="h-10 w-full rounded-md border border-[#141119] bg-[rgba(0,0,32,0.20)] px-3 text-sm text-white outline-none focus:ring-2 focus:ring-[#7553FF]"
                    />
                  </label>
                  <div className="flex justify-end gap-2 border-t border-[#141119] pt-4">
                    <button
                      type="button"
                      className={entryButtonClass("secondary")}
                      onClick={() => setManageMode("view")}
                      disabled={isPending}
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      className={entryButtonClass("primary")}
                      onClick={submitEdit}
                      disabled={isPending}
                    >
                      {isPending ? "Saving..." : "Save changes"}
                    </button>
                  </div>
                </div>
              ) : null}

              {manageMode === "role" ? (
                <div className="space-y-4">
                  <div>
                    <p className="text-sm font-semibold text-white">Change community role</p>
                    <p className="mt-1 text-xs leading-5 text-[#A9A3B2]">
                      Resident and Admin can be switched here. Guard accounts keep their dedicated access model.
                    </p>
                  </div>

                  <div className="grid gap-2">
                    {([
                      ["RESIDENT", "Resident", "Standard resident access tied to the assigned unit."],
                      ["ADMIN", "Admin", "Elevated administration permissions for this community."],
                    ] as const).map(([value, label, helper]) => (
                      <button
                        key={value}
                        type="button"
                        onClick={() => setRoleDraft(value)}
                        className={`rounded-lg border p-4 text-left transition ${
                          roleDraft === value
                            ? "border-[#7553FF] bg-[rgba(117,83,255,0.08)] shadow-[0_0_0_1px_rgba(117,83,255,0.24)]"
                            : "border-[#141119] bg-white/[0.012] hover:bg-white/[0.025]"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-3">
                          <span className="flex items-center gap-2.5 text-sm font-semibold text-white">
                            {value === "ADMIN" ? (
                              <ShieldCheck className="size-4 text-amber-300" aria-hidden />
                            ) : (
                              <Home className="size-4 text-sky-300" aria-hidden />
                            )}
                            {label}
                          </span>
                          {roleDraft === value ? (
                            <Check className="size-4 text-[#BEB4FF]" aria-hidden />
                          ) : null}
                        </div>
                        <p className="mt-2 text-xs leading-5 text-[#A9A3B2]">{helper}</p>
                      </button>
                    ))}
                  </div>

                  <div className="flex justify-end gap-2 border-t border-[#141119] pt-4">
                    <button
                      type="button"
                      className={entryButtonClass("secondary")}
                      onClick={() => setManageMode("view")}
                      disabled={isPending}
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      className={entryButtonClass("primary")}
                      onClick={submitRoleChange}
                      disabled={isPending || roleDraft === selectedUser.role}
                    >
                      {isPending ? "Updating..." : "Change role"}
                    </button>
                  </div>
                </div>
              ) : null}

              {manageMode === "unit" ? (
                <div className="space-y-4">
                  <div>
                    <p className="text-sm font-semibold text-white">Change unit</p>
                    <p className="mt-1 text-xs leading-5 text-[#A9A3B2]">
                      Move this account to another unit inside {selectedUser.communityName}, or leave the resident unassigned.
                    </p>
                  </div>

                  <label>
                    <FieldLabel>Unit *</FieldLabel>
                    <select
                      value={unitDraft}
                      onChange={(event) => {setUnitDraft(event.target.value);resetUnitReview();}}
                      className="h-10 w-full rounded-md border border-[#141119] bg-[#2E2936] px-3 text-sm text-white outline-none focus:ring-2 focus:ring-[#7553FF]"
                    >
                      <option value="">Select unit</option>
                      {selectedUser.houseId ? <option value={UNASSIGNED_DESTINATION}>Unassigned — No unit</option> : null}
                      {houses.map((house) => (
                        <option key={house.id} value={house.id} disabled={!house.isActive}>
                          {house.label}{house.isActive ? "" : " (inactive)"}
                        </option>
                      ))}
                    </select>
                  </label>

                  {reviewEligible && unitDraft && unitDraft !== reviewSource && unitDraft !== UNASSIGNED_DESTINATION ? (
                    <FrequentAuthorizationReview mode={unitReason} onModeChange={mode => {setUnitReason(mode);setSameUnitConfirmed(false);setCorrectionReason("");}}
                      review={currentReview} reason={correctionReason} onReasonChange={setCorrectionReason}
                      confirmed={sameUnitConfirmed} onConfirmedChange={setSameUnitConfirmed} disabled={isPending} />
                  ) : null}

                  {unitDraft === UNASSIGNED_DESTINATION ? (
                    <div className="rounded-lg border border-amber-400/20 bg-amber-500/[0.07] px-3.5 py-3 text-xs leading-5 text-amber-100">
                      Unassigning removes this account from its current unit and deactivates account access. Audit and access history remain unchanged.
                    </div>
                  ) : selectedUser.isPrimary ? (
                    <div className="rounded-lg border border-amber-400/20 bg-amber-500/[0.07] px-3.5 py-3 text-xs leading-5 text-amber-100">
                      This account is currently the Primary resident. If the destination unit already has a Primary resident, this account will become a household member; otherwise the primary relationship is preserved.
                    </div>
                  ) : null}

                  <div className="flex justify-end gap-2 border-t border-[#141119] pt-4">
                    <button
                      type="button"
                      className={entryButtonClass("secondary")}
                      onClick={() => setManageMode("view")}
                      disabled={isPending}
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      className={entryButtonClass("primary")}
                      onClick={submitUnitChange}
                      disabled={isPending || !unitDraft || unitDraft === selectedUser.houseId || (reviewEligible && unitDraft !== UNASSIGNED_DESTINATION && !reviewedChangeReady)}
                    >
                      {isPending ? "Updating..." : unitDraft === UNASSIGNED_DESTINATION ? "Unassign resident" : "Change unit"}
                    </button>
                  </div>
                </div>
              ) : null}

              {manageMode === "repair" ? (
                <div className="space-y-4">
                  <div><p className="text-sm font-semibold text-white">Repair authorizations</p>
                    <p className="mt-1 text-xs leading-5 text-[#A9A3B2]">Review authorizations left on former units. Only correct records for the same physical residence. Current unit: {selectedUser.houseLabel}.</p>
                  </div>
                  <FrequentAuthorizationReview mode="repair" review={currentReview} reason={correctionReason} onReasonChange={setCorrectionReason}
                    confirmed={sameUnitConfirmed} onConfirmedChange={setSameUnitConfirmed} disabled={isPending}/>
                  <div className="flex justify-end gap-2 border-t border-[#141119] pt-4">
                    <button type="button" className={entryButtonClass("secondary")} disabled={isPending} onClick={() => setManageMode("view")}>Cancel</button>
                    <button type="button" className={entryButtonClass("primary")} disabled={isPending || !reviewedChangeReady || !currentReview?.rows?.length} onClick={submitAuthorizationRepair}> {isPending ? "Repairing..." : "Repair authorizations"}</button>
                  </div>
                </div>
              ) : null}

              {manageMode === "password" ? (
                <div className="space-y-4">
                  <div className="grid grid-cols-2 gap-2" role="group" aria-label="Password reset method">
                    <button
                      type="button"
                      aria-pressed={passwordResetMode === "quick"}
                      disabled={isPending}
                      onClick={() => {
                        setPasswordResetMode("quick");
                        setPassword("");
                        setConfirmPassword("");
                        setError(null);
                      }}
                      className={`min-h-16 rounded-md border px-3 py-3 text-left transition ${passwordResetMode === "quick" ? "border-[#7553FF] bg-[#7553FF]/10 text-white" : "border-[#141119] bg-white/[0.02] text-[#A9A3B2] hover:text-white"}`}
                    >
                      <span className="flex items-center gap-2 text-sm font-semibold"><KeyRound className="size-4" aria-hidden /> Quick change</span>
                      <span className="mt-1 block text-xs">Set a password now</span>
                    </button>
                    <button
                      type="button"
                      aria-pressed={passwordResetMode === "email"}
                      disabled={isPending || isSyntheticEmail(selectedUser.email)}
                      onClick={() => {
                        setPasswordResetMode("email");
                        setPassword("");
                        setConfirmPassword("");
                        setError(null);
                      }}
                      className={`min-h-16 rounded-md border px-3 py-3 text-left transition disabled:cursor-not-allowed disabled:opacity-50 ${passwordResetMode === "email" ? "border-[#7553FF] bg-[#7553FF]/10 text-white" : "border-[#141119] bg-white/[0.02] text-[#A9A3B2] hover:text-white"}`}
                    >
                      <span className="flex items-center gap-2 text-sm font-semibold"><Mail className="size-4" aria-hidden /> Send email</span>
                      <span className="mt-1 block text-xs">User resets their password</span>
                    </button>
                  </div>
                  {passwordResetMode === "quick" ? (
                    <div className="space-y-4">
                      <div className="rounded-lg border border-violet-400/15 bg-violet-500/[0.06] p-3 text-xs leading-5 text-violet-100">
                        Set a new password for {selectedUser.fullName}. The previous password will stop working immediately.
                      </div>

                      <label>
                        <FieldLabel>New password *</FieldLabel>
                        <div className="flex overflow-hidden rounded-md border border-[#141119] bg-[rgba(0,0,32,0.20)] focus-within:ring-2 focus-within:ring-[#7553FF]">
                          <input
                            autoComplete="new-password"
                            type={showPassword ? "text" : "password"}
                            value={password}
                            onChange={(event) => setPassword(event.target.value)}
                            placeholder={ENTRY_ADMIN_TEMP_PASSWORD_HELPER}
                            className="h-10 min-w-0 flex-1 bg-transparent px-3 text-sm text-white outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => setShowPassword((current) => !current)}
                            className="grid size-10 place-items-center border-l border-[#141119] text-[#8F879D] hover:text-white"
                            aria-label={showPassword ? "Hide password" : "Show password"}
                          >
                            {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                          </button>
                        </div>
                      </label>

                      <label>
                        <FieldLabel>Confirm password *</FieldLabel>
                        <div className="flex overflow-hidden rounded-md border border-[#141119] bg-[rgba(0,0,32,0.20)] focus-within:ring-2 focus-within:ring-[#7553FF]">
                          <input
                            autoComplete="new-password"
                            type={showConfirmPassword ? "text" : "password"}
                            value={confirmPassword}
                            onChange={(event) => setConfirmPassword(event.target.value)}
                            className="h-10 min-w-0 flex-1 bg-transparent px-3 text-sm text-white outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => setShowConfirmPassword((current) => !current)}
                            className="grid size-10 place-items-center border-l border-[#141119] text-[#8F879D] hover:text-white"
                            aria-label={showConfirmPassword ? "Hide password" : "Show password"}
                          >
                            {showConfirmPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                          </button>
                        </div>
                      </label>

                      <div className="flex justify-end gap-2 border-t border-[#141119] pt-4">
                        <button
                          type="button"
                          className={entryButtonClass("secondary")}
                          onClick={() => setManageMode("view")}
                          disabled={isPending}
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          className={entryButtonClass("primary")}
                          onClick={submitPassword}
                          disabled={isPending}
                        >
                          {isPending ? "Updating..." : "Reset password"}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-4">
                      <div className="rounded-lg border border-violet-400/15 bg-violet-500/[0.06] p-3 text-xs leading-5 text-violet-100">
                        Send a secure password recovery email to {selectedUser.fullName}. Their existing password remains valid until they complete the reset in the ENTRY app.
                      </div>
                      <div className="rounded-md border border-[#141119] bg-white/[0.025] p-3">
                        <p className="text-[11px] uppercase tracking-[0.12em] text-[#A9A3B2]">Account email</p>
                        <p className="mt-1 break-all text-sm font-semibold text-white">{selectedUser.email}</p>
                      </div>
                      <div className="flex justify-end gap-2 border-t border-[#141119] pt-4">
                        <button type="button" className={entryButtonClass("secondary")} onClick={() => setManageMode("view")} disabled={isPending}>
                          Cancel
                        </button>
                        <button
                          type="button"
                          className={entryButtonClass("primary")}
                          onClick={submitPasswordResetEmail}
                          disabled={isPending || isSyntheticEmail(selectedUser.email)}
                        >
                          {isPending ? "Sending..." : "Send reset email"}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ) : null}

              {manageMode === "status" ? (
                <div className="space-y-4">
                  <div
                    className={`rounded-lg border p-4 text-sm ${
                      selectedUser.isActive
                        ? "border-rose-400/20 bg-rose-500/10 text-rose-100"
                        : "border-emerald-400/20 bg-emerald-500/10 text-emerald-100"
                    }`}
                  >
                    <p className="font-semibold text-white">
                      {selectedUser.isActive
                        ? `Deactivate ${selectedUser.fullName}?`
                        : `Reactivate ${selectedUser.fullName}?`}
                    </p>
                    <p className="mt-2 leading-6">
                      {selectedUser.isActive
                        ? "This blocks ENTRY access for this community. The account and unit relationship are preserved."
                        : "This restores this account access to ENTRY for this community."}
                    </p>
                  </div>

                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      className={entryButtonClass("secondary")}
                      onClick={() => setManageMode("view")}
                      disabled={isPending}
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      className={entryButtonClass(
                        selectedUser.isActive ? "danger" : "primary",
                      )}
                      onClick={submitStatusChange}
                      disabled={isPending}
                    >
                      {isPending
                        ? "Updating..."
                        : selectedUser.isActive
                          ? "Deactivate account"
                          : "Reactivate account"}
                    </button>
                  </div>
                </div>
              ) : null}
            </div>
          </section>
        </div>
      ) : null}
    </>
  );
}
