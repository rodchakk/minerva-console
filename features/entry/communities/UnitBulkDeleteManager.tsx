"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, CheckCircle2, Search, ShieldCheck, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { deleteCommunityUnitsAction } from "@/features/entry/communities/unitDeletionActions";

export type BulkDeleteUnit = { id: string; label: string };
type Feedback = { kind: "success" | "error"; text: string };
const secondary = "inline-flex min-h-10 items-center justify-center gap-2 rounded-[7px] border border-[#141119] bg-[#2E2936] px-4 py-2 text-sm font-semibold text-white shadow-[0_2px_0_#141119] transition hover:bg-[#393343] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#BEB4FF] disabled:cursor-not-allowed disabled:opacity-45";
const danger = "inline-flex min-h-10 items-center justify-center gap-2 rounded-[7px] border border-[#874553] bg-[#3B252F] px-4 py-2 text-sm font-semibold text-[#FF9CAB] shadow-[0_2px_0_#1C121B] transition hover:bg-[#502B38] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF9CAB] disabled:cursor-not-allowed disabled:opacity-45";
const dialogStyle = "m-auto w-[calc(100%-1.5rem)] max-h-[calc(100dvh-1.5rem)] overflow-hidden rounded-xl border border-[#40394B] bg-[#24202B] p-0 text-[#F1EDF7] shadow-[0_28px_90px_rgba(9,7,13,0.79)] backdrop:bg-[#0F0C14]/75 backdrop:backdrop-blur-[3px] sm:w-[calc(100%-3rem)] sm:max-h-[calc(100dvh-3rem)]";

export function UnitBulkDeleteManager({
  communityId,
  communityName,
  triggerClassName,
  triggerLabel = "Manage / delete units",
  units,
  wrapperClassName,
  open: controlledOpen,
  onOpenChange,
  hideTrigger = false,
}: {
  communityId: string;
  communityName?: string;
  triggerClassName?: string;
  triggerLabel?: string;
  units: BulkDeleteUnit[];
  wrapperClassName?: string;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  hideTrigger?: boolean;
}) {
  const router = useRouter();
  const [internalOpen, setInternalOpen] = useState(false);
  const open = controlledOpen ?? internalOpen;
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [confirmation, setConfirmation] = useState<BulkDeleteUnit[] | null>(null);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [removed, setRemoved] = useState<Set<string>>(new Set());
  const [isPending, startTransition] = useTransition();
  const submitting = useRef(false);
  const mainRef = useRef<HTMLDialogElement>(null);
  const confirmRef = useRef<HTMLDialogElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const confirmCancelRef = useRef<HTMLButtonElement>(null);
  const deleteRef = useRef<HTMLButtonElement>(null);

  const setOpen = useCallback((next: boolean) => {
    if (controlledOpen === undefined) setInternalOpen(next);
    onOpenChange?.(next);
    if (!next) {
      setSelected(new Set());
      setQuery("");
      setFeedback(null);
      setConfirmation(null);
    }
  }, [controlledOpen, onOpenChange]);

  useEffect(() => {
    const dialog = mainRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
      searchRef.current?.focus();
    } else if (!open && dialog.open) dialog.close();
    return () => { if (dialog.open) dialog.close(); };
  }, [open]);

  useEffect(() => {
    const dialog = confirmRef.current;
    if (!dialog) return;
    if (open && confirmation && !dialog.open) {
      dialog.showModal();
      confirmCancelRef.current?.focus();
    } else if ((!open || !confirmation) && dialog.open) dialog.close();
    return () => { if (dialog.open) dialog.close(); };
  }, [open, confirmation]);

  const availableUnits = useMemo(() => units.filter(unit => !removed.has(unit.id)), [units, removed]);
  const filteredUnits = useMemo(() => {
    const normalized = query.trim().toLocaleLowerCase("es-GT");
    return normalized ? availableUnits.filter(unit => unit.label.toLocaleLowerCase("es-GT").includes(normalized)) : availableUnits;
  }, [query, availableUnits]);
  const allFilteredSelected = filteredUnits.length > 0 && filteredUnits.every(unit => selected.has(unit.id));

  function toggleUnit(unitId: string) {
    setSelected(current => {
      const next = new Set(current);
      if (next.has(unitId)) next.delete(unitId); else next.add(unitId);
      return next;
    });
    setFeedback(null);
  }

  function toggleAllFiltered() {
    setSelected(current => {
      const next = new Set(current);
      filteredUnits.forEach(unit => allFilteredSelected ? next.delete(unit.id) : next.add(unit.id));
      return next;
    });
    setFeedback(null);
  }

  function closeManager() {
    if (isPending || submitting.current) return;
    setOpen(false);
  }

  function cancelConfirmation() {
    if (isPending || submitting.current) return;
    setConfirmation(null);
    if (confirmRef.current?.open) confirmRef.current.close();
    deleteRef.current?.focus();
  }

  function requestDeletion() {
    if (isPending || submitting.current || !selected.size) return;
    const targets = availableUnits.filter(unit => selected.has(unit.id));
    if (targets.length !== selected.size) {
      setFeedback({ kind: "error", text: "The selection changed. Refresh and select the units again." });
      setSelected(new Set());
      return;
    }
    setConfirmation(targets.map(unit => ({ ...unit })));
  }

  function confirmDeletion() {
    if (!confirmation?.length || isPending || submitting.current) return;
    const houseIds = confirmation.map(unit => unit.id);
    if (confirmation.some(target => !availableUnits.some(unit => unit.id === target.id && unit.label === target.label))) {
      cancelConfirmation();
      setSelected(new Set());
      setFeedback({ kind: "error", text: "The selection changed. Refresh and select the units again." });
      return;
    }
    submitting.current = true;
    setConfirmation(null);
    if (confirmRef.current?.open) confirmRef.current.close();
    setFeedback(null);
    startTransition(async () => {
      try {
        const result = await deleteCommunityUnitsAction({ communityId, houseIds });
        if (!result.success) {
          setFeedback({ kind: "error", text: result.message ?? "The selected units could not be deleted." });
          return;
        }
        if (result.deletedCount !== houseIds.length) {
          setSelected(new Set());
          setFeedback({ kind: "error", text: "The deletion count could not be confirmed. Refresh the directory before retrying." });
          router.refresh();
          return;
        }
        setRemoved(current => new Set([...current, ...houseIds]));
        setSelected(new Set());
        setFeedback({ kind: "success", text: `${houseIds.length} unit${houseIds.length === 1 ? "" : "s"} deleted successfully.` });
        router.refresh();
      } catch {
        setFeedback({ kind: "error", text: "Deletion could not be confirmed. Refresh the directory before retrying." });
      } finally {
        submitting.current = false;
      }
    });
  }

  if (!open && (hideTrigger || units.length === 0)) return null;

  return (
    <div className={wrapperClassName ?? (hideTrigger ? "" : "mb-4 flex justify-end")}>
      {!hideTrigger && (triggerClassName ? (
        <button type="button" onClick={() => setOpen(true)} className={triggerClassName}>
          <Trash2 className="h-4 w-4" aria-hidden />{triggerLabel}
        </button>
      ) : (
        <Button type="button" variant="secondary" onClick={() => setOpen(true)}>
          <Trash2 className="mr-2 h-4 w-4" aria-hidden />{triggerLabel}
        </Button>
      ))}

      <dialog ref={mainRef} role="dialog" aria-modal="true" aria-labelledby="entry-delete-units-title"
        onCancel={event => { event.preventDefault(); closeManager(); }}
        className={`${dialogStyle} max-w-[780px]`}>
        <section className="flex max-h-[min(840px,calc(100dvh-1.5rem))] min-h-0 flex-col sm:max-h-[min(840px,calc(100dvh-3rem))]">
          <header className="flex shrink-0 items-start justify-between gap-4 border-b border-[#40394B] px-4 py-5 sm:px-7 sm:py-6">
            <div className="min-w-0">
              <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[#BEB4FF]">Unit management</p>
              <h2 id="entry-delete-units-title" className="mt-1.5 text-[23px] font-semibold leading-tight tracking-tight text-white">Select units to delete</h2>
              <p className="mt-2 text-[13px] leading-5 text-[#AAA3B5]">{communityName ? `${communityName} · ` : ""}Delete one or more empty units. Units with operational activity are protected.</p>
            </div>
            <button type="button" onClick={closeManager} disabled={isPending} aria-label="Close unit manager" className="grid size-[34px] shrink-0 place-items-center rounded-[7px] border border-[#141119] bg-[#2E2936] text-[#AAA3B5] shadow-[0_2px_0_#141119] hover:text-white disabled:opacity-45">
              <X className="size-4" aria-hidden />
            </button>
          </header>
          <div className="shrink-0 px-4 pb-3.5 pt-5 sm:px-7">
            <label className="flex h-11 items-center gap-2.5 rounded-[7px] border border-[#494154] bg-[#1F1B26] px-3 text-[#AAA3B5] focus-within:border-[#7553FF] focus-within:ring-1 focus-within:ring-[#7553FF]">
              <Search className="size-[17px] shrink-0" aria-hidden />
              <input ref={searchRef} value={query} disabled={isPending} onChange={event => { setQuery(event.target.value); setFeedback(null); }} placeholder="Search unit..." aria-label="Search unit" autoComplete="off" className="min-w-0 flex-1 bg-transparent text-sm text-white outline-none placeholder:text-[#8F879D]" />
            </label>
            <div className="mt-3.5 flex items-center justify-between gap-3 text-xs">
              <button type="button" disabled={isPending || !filteredUnits.length} onClick={toggleAllFiltered} className="py-1 font-semibold text-[#BEB4FF] hover:text-white disabled:opacity-45">
                {allFilteredSelected ? "Clear visible selection" : `Select all ${filteredUnits.length} shown`}
              </button>
              <span className="tabular-nums text-[#AAA3B5]">{selected.size} selected</span>
            </div>
          </div>
          <div className="min-h-0 flex-1 space-y-[7px] overflow-y-auto overscroll-contain px-4 pb-4 [scrollbar-color:#61566F_#292431] sm:px-7">
            {filteredUnits.length === 0 ? (
              <p className="px-4 py-9 text-center text-sm text-[#AAA3B5]">No units match this search.</p>
            ) : filteredUnits.map(unit => {
              const checked = selected.has(unit.id);
              return (
                <label key={unit.id} className={`flex min-h-[52px] cursor-pointer items-center gap-3 rounded-[7px] border px-3.5 py-3 transition ${checked ? "border-[#7560C2] bg-[#362B50]" : "border-[#3D3548] bg-[#2E2936] hover:bg-[#393244]"}`}>
                  <input type="checkbox" checked={checked} disabled={isPending} onChange={() => toggleUnit(unit.id)} className="size-4 shrink-0 accent-[#7553FF]" />
                  <span className="break-words text-sm font-semibold text-white">{unit.label}</span>
                </label>
              );
            })}
          </div>
          <footer className="shrink-0 border-t border-[#40394B] bg-[#292431] px-4 pb-5 pt-4 sm:px-7 sm:pb-6 sm:pt-5">
            {feedback && (
              <div role={feedback.kind === "error" ? "alert" : "status"} className={`mb-3 flex items-start gap-2 rounded-[7px] border px-3 py-2.5 text-[13px] ${feedback.kind === "success" ? "border-[#356757] bg-[#203831] text-[#72DDBB]" : "border-[#854757] bg-[#39232E] text-[#FF9CAB]"}`}>
                {feedback.kind === "success" ? <CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden /> : <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden />}
                <span>{feedback.text}</span>
              </div>
            )}
            <div className="flex items-start gap-2.5 rounded-[7px] border border-[#514456] bg-[#302938] px-3.5 py-3 text-xs leading-relaxed text-[#BFB6CA]">
              <ShieldCheck className="mt-0.5 size-[17px] shrink-0 text-[#C3A8EF]" aria-hidden />
              <div><strong className="mb-0.5 block text-[#E5DCEC]">Permanent deletion</strong>Only empty units can be deleted. Units with residents, registration history, passes, activations, reservations, alerts, financial history or logs are protected by the existing deletion checks. Only delete units you have verified.</div>
            </div>
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
              <span className="text-xs text-[#AAA3B5]">{filteredUnits.length} of {availableUnits.length} units shown</span>
              <div className="ml-auto flex flex-wrap justify-end gap-2.5">
                <button type="button" onClick={closeManager} disabled={isPending} className={secondary}>Cancel</button>
                <button ref={deleteRef} type="button" onClick={requestDeletion} disabled={!selected.size || isPending} className={danger}>
                  <Trash2 className="size-4" aria-hidden />{isPending ? "Deleting..." : `Delete selected (${selected.size})`}
                </button>
              </div>
            </div>
          </footer>
        </section>
      </dialog>

      <dialog ref={confirmRef} role="alertdialog" aria-modal="true" aria-labelledby="entry-confirm-delete-title" aria-describedby="entry-confirm-delete-description"
        onCancel={event => { event.preventDefault(); cancelConfirmation(); }}
        className={`${dialogStyle} max-w-[450px]`}>
        <section className="flex max-h-[calc(100dvh-1.5rem)] min-h-0 flex-col sm:max-h-[calc(100dvh-3rem)]">
          <header className="shrink-0 border-b border-[#40394B] px-6 py-5">
            <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[#FF9CAB]">Confirm deletion</p>
            <h2 id="entry-confirm-delete-title" className="mt-1.5 text-[23px] font-semibold leading-tight tracking-tight text-white">Delete selected units?</h2>
          </header>
          <div className="min-h-0 overflow-y-auto px-6 py-5 text-sm text-[#AAA3B5]">
            <p id="entry-confirm-delete-description">This action is permanent. The selected units will be checked for operational activity before deletion.</p>
            <ul className="mt-4 max-h-40 space-y-1 overflow-y-auto rounded-[7px] border border-[#40394B] bg-[#292431] px-5 py-3 text-[#F1EDF7]">
              {confirmation?.map(unit => <li className="list-disc break-words" key={unit.id}>{unit.label}</li>)}
            </ul>
            <p className="mt-3 text-xs">{confirmation?.length ?? 0} selected. Review every unit before confirming.</p>
          </div>
          <footer className="flex shrink-0 flex-wrap justify-end gap-2.5 border-t border-[#40394B] bg-[#292431] px-6 py-4">
            <button ref={confirmCancelRef} type="button" onClick={cancelConfirmation} disabled={isPending} className={secondary}>Cancel</button>
            <button type="button" onClick={confirmDeletion} disabled={!confirmation?.length || isPending} className={danger}>Confirm deletion</button>
          </footer>
        </section>
      </dialog>
    </div>
  );
}
