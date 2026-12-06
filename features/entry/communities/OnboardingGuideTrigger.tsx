"use client";

import { useEffect, useRef, useState } from "react";
import { CircleHelp } from "lucide-react";

export function OnboardingGuideTrigger() {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) return;

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setIsOpen(false);
      }
    }

    function handlePointerDown(event: PointerEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setIsOpen(false);
      }
    }

    document.addEventListener("keydown", handleKeyDown);
    document.addEventListener("pointerdown", handlePointerDown);

    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("pointerdown", handlePointerDown);
    };
  }, [isOpen]);

  return (
    <div ref={containerRef} className="relative inline-block">
      <button
        type="button"
        aria-expanded={isOpen}
        aria-haspopup="true"
        aria-label="Onboarding guide"
        onClick={() => setIsOpen((previous) => !previous)}
        className="inline-flex items-center gap-1.5 rounded-[7px] px-2.5 py-1.5 text-xs font-semibold text-[#BEB4FF] transition hover:bg-[rgba(117,83,255,0.08)] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7553FF]"
      >
        <CircleHelp className="size-4 shrink-0 stroke-[1.75] text-[#BEB4FF]" />
        <span>Onboarding guide</span>
      </button>

      {isOpen ? (
        <div
          role="region"
          aria-label="Onboarding instructions"
          className="absolute right-0 top-full z-50 mt-2 w-80 rounded-[10px] border border-[#141119] bg-[#24202B] p-4 shadow-[0_20px_60px_rgba(0,0,0,0.38)]"
        >
          <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[#BEB4FF]">
            Community onboarding
          </p>
          <div className="mt-3 space-y-3">
            {[
              ["1", "Details", "Identify the community and its unit naming."],
              ["2", "Features", "Choose launch features and reservable areas."],
              [
                "3",
                "Directory setup",
                "Continue with Outrider, import an XLSX/CSV file, or add units manually.",
              ],
            ].map(([number, title, description]) => (
              <div
                key={number}
                className="grid grid-cols-[24px_minmax(0,1fr)] gap-2.5"
              >
                <span className="grid size-6 place-items-center rounded-full bg-[#7553FF] text-[10px] font-semibold text-white">
                  {number}
                </span>
                <div>
                  <p className="text-xs font-semibold text-white">{title}</p>
                  <p className="mt-0.5 text-[11px] leading-4 text-[#A9A3B2]">
                    {description}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}
