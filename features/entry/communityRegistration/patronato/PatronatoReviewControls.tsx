"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import {
  createPatronatoReviewLink,
  recoverPatronatoReviewLink,
  saveExistingPatronatoReviewLink,
  type PatronatoLinkResult,
  type PatronatoLinkState,
} from "@/features/entry/communityRegistration/patronato/adminActions";

type LinkData = Extract<PatronatoLinkResult, { success: true }>["data"];

export function PatronatoReviewControls({
  campaignId, campaignStatus, communityId, confirmedCount, processedCount, reviewedCount, linkState,
}: {
  campaignId: string;
  campaignStatus: string;
  communityId: string;
  confirmedCount: number;
  processedCount: number;
  reviewedCount: number;
  linkState: PatronatoLinkState;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [revealed, setRevealed] = useState<LinkData | null>(null);
  const [confirmReplace, setConfirmReplace] = useState(false);
  const [saveOpen, setSaveOpen] = useState(false);
  const [savedUrl, setSavedUrl] = useState("");
  const scope = { campaignId, communityId };
  const canShare = ["open", "review"].includes(campaignStatus) && linkState.kind !== "closed" && linkState.kind !== "unavailable";
  const hasToken = "tokenId" in linkState;
  const tokenId = hasToken ? linkState.tokenId : null;
  const visibleUrl = linkState.kind === "ready" && revealed && revealed.tokenId === tokenId ? revealed.reviewUrl : null;

  function resetFeedback() {
    setError(null);
    setMessage(null);
  }

  function retrieve(mode: "view" | "copy" | "open") {
    resetFeedback();
    let opened: Window | null = null;
    if (mode === "open") {
      opened = window.open("about:blank", "_blank");
      if (!opened) {
        setError("The browser blocked the Patronato page. Use View link or Copy link.");
        return;
      }
      opened.opener = null;
    }
    startTransition(async () => {
      try {
        const result = await recoverPatronatoReviewLink(scope);
        if (!result.success) {
          opened?.close();
          setRevealed(null);
          setError(result.error);
          router.refresh();
          return;
        }
        if (mode === "copy") {
          try {
            await navigator.clipboard.writeText(result.data.reviewUrl);
            setMessage("Patronato link copied.");
          } catch {
            setRevealed(result.data);
            setError("Could not access the clipboard. Copy the displayed link manually.");
          }
        } else if (opened) {
          opened.location.href = result.data.reviewUrl;
        } else {
          setRevealed(result.data);
        }
      } catch {
        opened?.close();
        setError("Could not recover the current Patronato link. No link was replaced.");
      }
    });
  }

  function generateOrReplace() {
    resetFeedback();
    startTransition(async () => {
      try {
        const result = await createPatronatoReviewLink({ ...scope, expectedActiveTokenId: tokenId });
        if (!result.success) {
          setError(result.error);
          router.refresh();
          return;
        }
        setConfirmReplace(false);
        setSaveOpen(false);
        setSavedUrl("");
        setRevealed(result.data);
        setMessage(tokenId ? "Replacement created. The previous link is no longer valid." : "Patronato link created and saved securely.");
        router.refresh();
      } catch {
        setError("Could not generate the link. Refresh to check its current status.");
      }
    });
  }

  function saveExisting() {
    if (!tokenId || !savedUrl.trim()) return;
    resetFeedback();
    startTransition(async () => {
      try {
        const result = await saveExistingPatronatoReviewLink({ ...scope, tokenId, reviewUrl: savedUrl });
        if (!result.success) { setError(result.error); return; }
        setSavedUrl("");
        setSaveOpen(false);
        setRevealed(result.data);
        setMessage("Current Patronato link saved. Its URL and expiration are unchanged.");
        router.refresh();
      } catch {
        setError("Could not save the current link.");
      }
    });
  }

  const statusLabel = linkState.kind === "ready" ? "Active · recoverable"
    : linkState.kind === "legacy" ? "Active · original URL not saved"
      : linkState.kind === "expired" ? "Expired"
        : linkState.kind === "none" ? "Not generated" : "Unavailable";

  return (
    <section className="relative overflow-hidden rounded-[10px] border border-[#141119] bg-[#24202B] before:absolute before:left-0 before:top-0 before:h-px before:w-[72px] before:bg-[#7553FF]">
      <div className="flex flex-col gap-4 px-4 py-3.5 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#BEB4FF]">Patronato review</span>
            <span className="text-[11px] text-[#8F879D]">{reviewedCount} waiting · {confirmedCount} approved · {processedCount} in Activation Queue</span>
          </div>
          <div className="mt-1.5 flex flex-wrap items-center gap-2">
            <h2 className="text-sm font-semibold text-white">Mobile approval link</h2>
            <span className={`rounded-md border px-2 py-1 text-[10px] font-semibold ${linkState.kind === "ready" ? "border-emerald-400/20 bg-emerald-500/10 text-emerald-200" : "border-white/10 bg-white/5 text-[#D3CEDA]"}`}>{statusLabel}</span>
            {"expiresAt" in linkState ? <span className="text-xs text-[#A9A3B2]">Expires {new Date(linkState.expiresAt).toLocaleDateString()}</span> : null}
          </div>
          <p className="mt-1 text-xs text-[#A9A3B2]">Only Ready for Patronato units are shared. Copying or opening the link does not replace it.</p>
        </div>

        {canShare ? (
          <div className="flex flex-wrap items-center gap-2">
            {linkState.kind === "ready" ? (
              <>
                <Button type="button" variant="secondary" disabled={pending} onClick={() => visibleUrl ? setRevealed(null) : retrieve("view")}>{visibleUrl ? "Hide link" : "View link"}</Button>
                <Button type="button" variant="secondary" disabled={pending} onClick={() => retrieve("copy")}>Copy link</Button>
                <Button type="button" disabled={pending} onClick={() => retrieve("open")}>Open Patronato</Button>
              </>
            ) : null}
            {linkState.kind === "legacy" ? (
              <Button type="button" variant="secondary" disabled={pending} onClick={() => { setConfirmReplace(false); setSaveOpen(!saveOpen); resetFeedback(); }}>Save existing link</Button>
            ) : null}
            {hasToken ? (
              <Button type="button" variant="secondary" disabled={pending} onClick={() => { setSaveOpen(false); setSavedUrl(""); setConfirmReplace(!confirmReplace); resetFeedback(); }}>Replace link</Button>
            ) : (
              <Button type="button" disabled={pending} onClick={generateOrReplace}>{pending ? "Generating..." : "Generate Patronato link"}</Button>
            )}
          </div>
        ) : null}
      </div>

      {canShare && linkState.kind === "legacy" ? (
        <p className="mx-4 mb-3 text-xs text-amber-100/80">This older link only has a verification hash. Paste the original active URL to save it without changing access, or explicitly replace it if you no longer have it.</p>
      ) : null}

      {saveOpen && canShare && linkState.kind === "legacy" ? (
        <form className="mx-4 mb-4 rounded-lg border border-white/10 p-3" onSubmit={(event) => { event.preventDefault(); saveExisting(); }}>
          <label className="block text-xs font-semibold text-white" htmlFor="existing-patronato-url">Original active Patronato link</label>
          <input id="existing-patronato-url" type="url" autoComplete="off" spellCheck={false} value={savedUrl} disabled={pending}
            onChange={(event) => setSavedUrl(event.target.value)} required className="mt-2 h-9 w-full rounded-lg border border-[#141119] bg-[rgba(0,0,32,0.20)] px-3 text-xs text-white" />
          <div className="mt-3 flex justify-end gap-2">
            <Button type="button" variant="secondary" disabled={pending} onClick={() => { setSaveOpen(false); setSavedUrl(""); }}>Cancel</Button>
            <Button type="submit" disabled={pending || !savedUrl.trim()}>{pending ? "Saving..." : "Verify and save link"}</Button>
          </div>
        </form>
      ) : null}
      {confirmReplace && canShare && hasToken ? (
        <div className="mx-4 mb-4 rounded-lg border border-amber-400/20 bg-amber-500/[0.06] p-3">
          <p className="text-sm font-semibold text-white">Replace the Patronato link?</p>
          <p className="mt-1 text-xs text-amber-100/90">This will invalidate the previous link and you will need to share the new one. Resident registration and approvals are not changed.</p>
          <div className="mt-3 flex justify-end gap-2">
            <Button type="button" variant="secondary" disabled={pending} onClick={() => setConfirmReplace(false)}>Cancel</Button>
            <Button type="button" disabled={pending} onClick={generateOrReplace}>{pending ? "Replacing..." : "Confirm replacement"}</Button>
          </div>
        </div>
      ) : null}

      {visibleUrl ? (
        <div className="mx-4 mb-4 rounded-lg border border-emerald-400/20 bg-emerald-500/[0.05] p-3">
          <label className="block text-xs text-white" htmlFor="patronato-review-url">Current Patronato link</label>
          <input id="patronato-review-url" readOnly value={visibleUrl} className="mt-2 h-9 w-full rounded-lg border border-[#141119] bg-[rgba(0,0,32,0.20)] px-3 text-xs text-white" />
        </div>
      ) : null}
      {error ? <p role="alert" className="mx-4 mb-4 rounded-lg border border-rose-400/20 bg-rose-500/10 px-3 py-2 text-sm text-rose-100">{error}</p> : null}
      {message ? <p role="status" className="mx-4 mb-4 text-xs text-emerald-100">{message}</p> : null}
    </section>
  );
}
