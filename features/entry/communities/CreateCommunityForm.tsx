"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { useFormStatus } from "react-dom";
import {
  CalendarDays,
  Check,
  ChevronDown,
  Compass,
  FileSpreadsheet,
  Home,
  MessageSquare,
  Star,
} from "lucide-react";
import { entryButtonClass } from "@/components/ui/entryButtonStyles";
import { AdvancedUnitsImport } from "@/features/entry/communities/AdvancedUnitsImport";
import { createCommunityAction } from "@/features/entry/communities/actions";
import type { AdvancedUnitsImportPayload } from "@/features/entry/communities/unitsImport";
import { cn } from "@/lib/supabase/utils";

const STEP_ITEMS = [
  { id: 1, label: "Details" },
  { id: 2, label: "Features" },
  { id: 3, label: "Directory setup" },
] as const;

const UNIT_LABEL_OPTIONS = [
  "Casas",
  "Apartamentos",
  "Condominios",
  "Oficinas",
] as const;

const FEATURE_ITEMS = [
  {
    name: "allow_frequent_access",
    title: "Frequent access",
    description: "Recurring and fast-entry workflows for residents.",
    icon: Star,
  },
  {
    name: "allow_reservations",
    title: "Reservations",
    description: "Manage community spaces and amenity reservations.",
    icon: CalendarDays,
  },
  {
    name: "allow_messages",
    title: "Messages",
    description: "Community communications and resident broadcasts.",
    icon: MessageSquare,
  },
] as const;

type DirectoryMethod = "outrider" | "file" | "manual";

const DIRECTORY_METHODS: Array<{
  id: DirectoryMethod;
  title: string;
  description: string;
  badge: string;
  icon: typeof Compass;
}> = [
  {
    id: "outrider",
    title: "Outrider onboarding",
    description:
      "Start with Minerva's guided onboarding flow and continue directory setup through the controlled intake process.",
    badge: "Recommended",
    icon: Compass,
  },
  {
    id: "file",
    title: "Import spreadsheet",
    description:
      "Upload the community's existing Excel or CSV directory. File upload only.",
    badge: "Existing directory",
    icon: FileSpreadsheet,
  },
  {
    id: "manual",
    title: "Manual units",
    description:
      "Create units directly when the community is small or resident information will be added later.",
    badge: "Small setup",
    icon: Home,
  },
];

function SubmitButton() {
  const { pending } = useFormStatus();

  return (
    <button
      type="submit"
      disabled={pending}
      className={entryButtonClass("primary", "min-w-[132px]")}
    >
      {pending ? "Creating community..." : "Create community"}
    </button>
  );
}

function Toggle({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (value: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={cn(
        "relative h-[22px] w-[38px] shrink-0 rounded-full border transition",
        checked
          ? "border-[#7553FF] bg-[#7553FF]"
          : "border-[#433A4B] bg-[#403949]",
      )}
    >
      <span
        className={cn(
          "absolute top-[2px] size-4 rounded-full bg-white shadow-sm transition-transform",
          checked ? "translate-x-[17px]" : "translate-x-[2px]",
        )}
      />
    </button>
  );
}

export function CreateCommunityForm() {
  const [state, formAction] = useActionState(createCommunityAction, {});
  const [step, setStep] = useState(1);
  const [name, setName] = useState("");
  const [city, setCity] = useState("");
  const [unitLabel, setUnitLabel] = useState("Casas");
  const [allowFrequentAccess, setAllowFrequentAccess] = useState(true);
  const [allowReservations, setAllowReservations] = useState(true);
  const [allowMessages, setAllowMessages] = useState(true);
  const [facilityNames, setFacilityNames] = useState<string[]>([]);
  const [facilityDraft, setFacilityDraft] = useState("");
  const [unitsInput, setUnitsInput] = useState("");
  const [directoryMethod, setDirectoryMethod] =
    useState<DirectoryMethod>("outrider");
  const [advancedUnitsImport, setAdvancedUnitsImport] =
    useState<AdvancedUnitsImportPayload | null>(null);
  const [clientError, setClientError] = useState("");

  const unitsMode = directoryMethod === "file" ? "advanced" : "simple";
  const manualUnitsValue = directoryMethod === "manual" ? unitsInput : "";
  const methodLabel =
    directoryMethod === "outrider"
      ? "Outrider"
      : directoryMethod === "file"
        ? "Spreadsheet import"
        : "Manual units";

  const fieldClassName =
    "h-10 w-full rounded-[8px] border border-[#141119] bg-[#2E2936] px-3 text-sm text-[#E7E5EA] outline-none transition placeholder:text-[#8F879D] focus:border-[#7553FF] focus:shadow-[0_0_0_2px_rgba(117,83,255,0.16)]";

  function advanceFromDetails() {
    if (!name.trim()) {
      setClientError("Community name is required.");
      return;
    }

    setClientError("");
    setStep(2);
  }

  function addFacility() {
    const nextName = facilityDraft.trim();
    if (!nextName) return;

    const alreadyExists = facilityNames.some(
      (facilityName) => facilityName.toLowerCase() === nextName.toLowerCase(),
    );

    if (!alreadyExists) {
      setFacilityNames((current) => [...current, nextName]);
    }

    setFacilityDraft("");
  }

  function removeFacility(index: number) {
    setFacilityNames((current) =>
      current.filter((_, facilityIndex) => facilityIndex !== index),
    );
  }

  if (state.success) {
    return (
      <section className="relative overflow-hidden rounded-[10px] border border-[#141119] bg-[#24202B] p-6 before:absolute before:left-0 before:top-0 before:h-px before:w-[74px] before:bg-[#7553FF] sm:p-7">
        <div className="flex items-center gap-3">
          <span className="grid size-10 place-items-center rounded-full border border-emerald-400/25 bg-emerald-500/10 text-emerald-300">
            <Check className="size-5 stroke-[2.2]" />
          </span>
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#BEB4FF]">
              Community created
            </p>
            <h2 className="mt-1 text-2xl font-semibold tracking-[-0.025em] text-white">
              {state.communityName}
            </h2>
          </div>
        </div>

        <p className="mt-4 max-w-3xl text-sm leading-6 text-[#A9A3B2]">
          {state.message}
        </p>

        <div className="mt-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {[
            { label: "City", value: city || "—" },
            { label: "Unit label", value: unitLabel },
            { label: "Directory method", value: methodLabel },
            { label: "Status", value: "Pending setup" },
          ].map((item) => (
            <div
              key={item.label}
              className="rounded-[8px] border border-[#141119] bg-[#2E2936] p-4"
            >
              <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[#8F879D]">
                {item.label}
              </p>
              <p className="mt-1.5 text-sm font-semibold text-white">
                {item.value}
              </p>
            </div>
          ))}
        </div>

        {state.usedAdvancedImport ? (
          <div className="mt-4 rounded-[8px] border border-emerald-400/20 bg-emerald-500/[0.06] px-4 py-3 text-xs leading-5 text-emerald-100">
            Spreadsheet processed: {state.insertedUnits ?? 0} units inserted ·{" "}
            {state.parsedResidentRows ?? 0} resident rows parsed ·{" "}
            {state.activationInserted ?? 0} activation records prepared.
          </div>
        ) : null}

        <div className="mt-6 flex flex-wrap gap-2.5 border-t border-[#141119] pt-5">
          {state.communityId ? (
            <Link
              href={"/products/entry/communities/" + state.communityId}
              className={entryButtonClass("primary")}
            >
              Open community
            </Link>
          ) : (
            <Link
              href="/products/entry/communities"
              className={entryButtonClass("primary")}
            >
              Back to communities
            </Link>
          )}

          {directoryMethod === "outrider" ? (
            <Link
              href="/products/entry/outrider"
              className={entryButtonClass("secondary")}
            >
              Continue in Outrider
            </Link>
          ) : null}

          {state.communityId && (state.activationInserted ?? 0) > 0 ? (
            <Link
              href={"/products/entry/activation?community_id=" + state.communityId}
              className={entryButtonClass("secondary")}
            >
              Activation Queue
            </Link>
          ) : null}

          <Link
            href="/products/entry/communities/new"
            className={entryButtonClass("secondary")}
          >
            Create another
          </Link>
        </div>
      </section>
    );
  }

  return (
    <form
      action={formAction}
      className="space-y-4"
      onSubmit={(event) => {
        if (step !== 3) {
          event.preventDefault();
          return;
        }

        if (directoryMethod === "file") {
          if (!advancedUnitsImport) {
            event.preventDefault();
            setClientError(
              "Preview the spreadsheet before creating the community.",
            );
            return;
          }

          if (advancedUnitsImport.errors.length > 0) {
            event.preventDefault();
            setClientError(
              "Resolve the blocking spreadsheet errors before creating the community.",
            );
            return;
          }
        }

        setClientError("");
      }}
    >
      <input type="hidden" name="name" value={name} />
      <input type="hidden" name="city" value={city} />
      <input type="hidden" name="unit_label" value={unitLabel} />
      <input type="hidden" name="units_mode" value={unitsMode} />
      <input type="hidden" name="units_input" value={manualUnitsValue} />
      <input type="hidden" name="use_registration_link" value="true" />
      <input
        type="hidden"
        name="advanced_units_payload"
        value={
          directoryMethod === "file" && advancedUnitsImport
            ? JSON.stringify(advancedUnitsImport)
            : ""
        }
      />
      <input
        type="hidden"
        name="allow_frequent_access"
        value={String(allowFrequentAccess)}
      />
      <input
        type="hidden"
        name="allow_reservations"
        value={String(allowReservations)}
      />
      <input type="hidden" name="allow_messages" value={String(allowMessages)} />
      {facilityNames.map((facilityName, index) => (
        <input
          key={"facility-" + index}
          type="hidden"
          name="facility_name"
          value={facilityName}
        />
      ))}

      <div className="rounded-[10px] border border-[#141119] bg-[#24202B] px-5 py-4">
        <div className="flex items-center">
          {STEP_ITEMS.map((item, index) => {
            const isActive = step === item.id;
            const isCompleted = step > item.id;

            return (
              <div
                key={item.id}
                className={cn(
                  "flex min-w-0 items-center",
                  index < STEP_ITEMS.length - 1 ? "flex-1" : "shrink-0",
                )}
              >
                <div className="flex items-center gap-2.5">
                  <span
                    className={cn(
                      "grid size-6 shrink-0 place-items-center rounded-full text-[11px] font-semibold transition",
                      isActive || isCompleted
                        ? "border border-[#7553FF] bg-[#7553FF] text-white"
                        : "border border-[#433A4B] bg-[#24202B] text-[#A9A3B2]",
                    )}
                  >
                    {isCompleted ? (
                      <Check className="size-3.5 stroke-[2.2]" />
                    ) : (
                      item.id
                    )}
                  </span>
                  <span
                    className={cn(
                      "hidden text-xs font-semibold sm:block",
                      isActive || isCompleted ? "text-white" : "text-[#A9A3B2]",
                    )}
                  >
                    {item.label}
                  </span>
                </div>

                {index < STEP_ITEMS.length - 1 ? (
                  <div className="mx-3 h-0.5 min-w-6 flex-1 overflow-hidden rounded-full bg-[#40394A]">
                    <div
                      className={cn(
                        "h-full rounded-full bg-[#7553FF] transition-all",
                        step >= item.id ? "w-full" : "w-0",
                      )}
                    />
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      </div>

      {step === 1 ? (
        <section className="relative overflow-hidden rounded-[10px] border border-[#141119] bg-[#24202B] p-6 before:absolute before:left-0 before:top-0 before:h-px before:w-[74px] before:bg-[#7553FF] sm:p-7">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#BEB4FF]">
              STEP 1
            </p>
            <h2 className="mt-1 text-xl font-semibold tracking-[-0.02em] text-white">
              Community details
            </h2>
            <p className="mt-1.5 text-sm leading-6 text-[#A9A3B2]">
              Start with the information Minerva uses to identify and organize
              this community.
            </p>
          </div>

          <div className="my-6 border-t border-[#141119]" />

          <div className="grid gap-5 md:grid-cols-2">
            <div className="space-y-1.5">
              <label
                className="block text-[10px] font-semibold uppercase tracking-[0.14em] text-[#A9A3B2]"
                htmlFor="name"
              >
                Community name
              </label>
              <input
                id="name"
                value={name}
                onChange={(event) => {
                  setName(event.target.value);
                  if (clientError) setClientError("");
                }}
                required
                className={fieldClassName}
                placeholder="Residencial Las Flores"
              />
            </div>

            <div className="space-y-1.5">
              <label
                className="block text-[10px] font-semibold uppercase tracking-[0.14em] text-[#A9A3B2]"
                htmlFor="city"
              >
                City
              </label>
              <input
                id="city"
                value={city}
                onChange={(event) => setCity(event.target.value)}
                className={fieldClassName}
                placeholder="San Pedro Sula"
              />
            </div>

            <div className="space-y-1.5 md:col-span-2">
              <label
                className="block text-[10px] font-semibold uppercase tracking-[0.14em] text-[#A9A3B2]"
                htmlFor="unit_label"
              >
                Unit label
              </label>
              <div className="relative">
                <select
                  id="unit_label"
                  value={unitLabel}
                  onChange={(event) => setUnitLabel(event.target.value)}
                  className={cn(fieldClassName, "appearance-none pr-10")}
                >
                  {UNIT_LABEL_OPTIONS.map((option) => (
                    <option
                      key={option}
                      value={option}
                      className="bg-[#24202B] text-white"
                    >
                      {option}
                    </option>
                  ))}
                </select>
                <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-[#8F879D]">
                  <ChevronDown className="size-4 stroke-[1.75]" />
                </span>
              </div>
              <p className="text-[11px] text-[#8F879D]">
                Used across the directory, resident records and operational
                views.
              </p>
            </div>
          </div>

          <div className="mt-6 flex items-center gap-2.5 border-t border-[#141119] pt-5">
            <button
              type="button"
              disabled
              className={entryButtonClass("secondary")}
            >
              Back
            </button>
            <button
              type="button"
              onClick={advanceFromDetails}
              className={entryButtonClass("primary")}
            >
              Continue
            </button>
          </div>
        </section>
      ) : null}

      {step === 2 ? (
        <section className="relative overflow-hidden rounded-[10px] border border-[#141119] bg-[#24202B] p-6 before:absolute before:left-0 before:top-0 before:h-px before:w-[74px] before:bg-[#7553FF] sm:p-7">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#BEB4FF]">
              STEP 2
            </p>
            <h2 className="mt-1 text-xl font-semibold tracking-[-0.02em] text-white">
              Community features
            </h2>
            <p className="mt-1.5 text-sm leading-6 text-[#A9A3B2]">
              Choose the operational tools this community should launch with.
            </p>
          </div>

          <div className="my-6 border-t border-[#141119]" />

          <div className="grid gap-3 xl:grid-cols-3">
            {FEATURE_ITEMS.map((item) => {
              const Icon = item.icon;
              const checked =
                item.name === "allow_frequent_access"
                  ? allowFrequentAccess
                  : item.name === "allow_reservations"
                    ? allowReservations
                    : allowMessages;
              const onChange =
                item.name === "allow_frequent_access"
                  ? setAllowFrequentAccess
                  : item.name === "allow_reservations"
                    ? setAllowReservations
                    : setAllowMessages;

              return (
                <div
                  key={item.name}
                  className={cn(
                    "flex items-center justify-between gap-3 rounded-[9px] border bg-[#2E2936] p-4 transition",
                    checked
                      ? "border-[rgba(117,83,255,0.30)]"
                      : "border-[#141119]",
                  )}
                >
                  <div className="flex min-w-0 items-start gap-3">
                    <span
                      className={cn(
                        "grid size-9 shrink-0 place-items-center rounded-[8px] border",
                        checked
                          ? "border-[rgba(117,83,255,0.30)] bg-[rgba(117,83,255,0.08)] text-[#D3CAFF]"
                          : "border-[#433A4B] bg-[#292531] text-[#8F879D]",
                      )}
                    >
                      <Icon className="size-4 stroke-[1.75]" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-white">
                        {item.title}
                      </p>
                      <p className="mt-0.5 text-[11px] leading-5 text-[#A9A3B2]">
                        {item.description}
                      </p>
                    </div>
                  </div>
                  <Toggle
                    checked={checked}
                    onChange={onChange}
                    label={item.title}
                  />
                </div>
              );
            })}
          </div>

          <div
            className={cn(
              "mt-6 border-t border-[#141119] pt-5 transition-opacity",
              allowReservations ? "opacity-100" : "opacity-45",
            )}
          >
            <h3 className="text-base font-semibold text-white">
              Reservable areas
            </h3>
            <p className="mt-1 text-xs leading-5 text-[#A9A3B2]">
              Add the real spaces residents can reserve in this community.
            </p>

            <div className="mt-3 flex flex-col gap-2.5 sm:flex-row">
              <input
                value={facilityDraft}
                disabled={!allowReservations}
                onChange={(event) => setFacilityDraft(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    addFacility();
                  }
                }}
                className={cn(fieldClassName, "min-w-0 flex-1")}
                placeholder="Add area name"
              />
              <button
                type="button"
                disabled={!allowReservations}
                onClick={addFacility}
                className={entryButtonClass("secondary", "shrink-0")}
              >
                Add area
              </button>
            </div>

            {facilityNames.length > 0 ? (
              <div className="mt-3 flex flex-wrap gap-2">
                {facilityNames.map((facilityName, index) => (
                  <span
                    key={facilityName + "-" + index}
                    className="inline-flex items-center gap-2 rounded-[6px] border border-[#433A4B] bg-[#292531] px-2.5 py-1.5 text-xs text-[#D8D3E7]"
                  >
                    {facilityName}
                    <button
                      type="button"
                      onClick={() => removeFacility(index)}
                      className="text-[#8F879D] transition hover:text-white"
                      aria-label={"Remove " + facilityName}
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
            ) : null}
          </div>

          <div className="mt-6 flex items-center gap-2.5 border-t border-[#141119] pt-5">
            <button
              type="button"
              onClick={() => setStep(1)}
              className={entryButtonClass("secondary")}
            >
              Back
            </button>
            <button
              type="button"
              onClick={() => {
                setClientError("");
                setStep(3);
              }}
              className={entryButtonClass("primary")}
            >
              Continue
            </button>
          </div>
        </section>
      ) : null}

      {step === 3 ? (
        <section className="relative overflow-hidden rounded-[10px] border border-[#141119] bg-[#24202B] p-6 before:absolute before:left-0 before:top-0 before:h-px before:w-[74px] before:bg-[#7553FF] sm:p-7">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#BEB4FF]">
              STEP 3
            </p>
            <h2 className="mt-1 text-xl font-semibold tracking-[-0.02em] text-white">
              Directory setup
            </h2>
            <p className="mt-1.5 text-sm leading-6 text-[#A9A3B2]">
              Choose how the initial units and resident directory will be built.
            </p>
          </div>

          <div className="my-6 border-t border-[#141119]" />

          <div className="grid gap-3 xl:grid-cols-3">
            {DIRECTORY_METHODS.map((method) => {
              const Icon = method.icon;
              const selected = directoryMethod === method.id;

              return (
                <button
                  key={method.id}
                  type="button"
                  onClick={() => {
                    setDirectoryMethod(method.id);
                    setClientError("");
                  }}
                  className={cn(
                    "relative min-h-[164px] rounded-[10px] border bg-[#2E2936] p-4 text-left transition hover:bg-[#342F3D]",
                    selected
                      ? "border-[#7553FF] shadow-[inset_3px_0_0_#7553FF]"
                      : "border-[#141119]",
                  )}
                >
                  <span
                    className={cn(
                      "absolute right-3 top-3 grid size-5 place-items-center rounded-full border text-xs",
                      selected
                        ? "border-[#7553FF] bg-[#7553FF] text-white"
                        : "border-[#433A4B] text-transparent",
                    )}
                  >
                    <Check className="size-3 stroke-[2.2]" />
                  </span>

                  <span className="grid size-9 place-items-center rounded-[8px] border border-[#433A4B] bg-[#292531] text-[#D3CAFF]">
                    <Icon className="size-4 stroke-[1.75]" />
                  </span>

                  <span
                    className={cn(
                      "mt-3 inline-flex rounded-[5px] border px-2 py-0.5 text-[9px] font-semibold uppercase tracking-[0.08em]",
                      method.id === "outrider"
                        ? "border-[rgba(117,83,255,0.28)] bg-[rgba(117,83,255,0.08)] text-[#D3CAFF]"
                        : "border-[#433A4B] bg-[#292531] text-[#A9A3B2]",
                    )}
                  >
                    {method.badge}
                  </span>

                  <h3 className="mt-3 text-sm font-semibold text-white">
                    {method.title}
                  </h3>
                  <p className="mt-1 text-[11px] leading-5 text-[#A9A3B2]">
                    {method.description}
                  </p>
                </button>
              );
            })}
          </div>

          <div className="mt-5 border-t border-[#141119] pt-5">
            {directoryMethod === "outrider" ? (
              <div className="grid gap-3 rounded-[9px] border border-[rgba(117,83,255,0.22)] bg-[rgba(117,83,255,0.055)] p-4 sm:grid-cols-[42px_minmax(0,1fr)_auto] sm:items-center">
                <span className="grid size-[42px] place-items-center rounded-[9px] border border-[rgba(117,83,255,0.24)] bg-[rgba(117,83,255,0.08)] text-[#D3CAFF]">
                  <Compass className="size-5 stroke-[1.75]" />
                </span>
                <div>
                  <p className="text-sm font-semibold text-white">
                    Outrider will continue the onboarding
                  </p>
                  <p className="mt-1 text-[11px] leading-5 text-[#A9A3B2]">
                    Create the community first, then continue with its secure
                    intake workflow in Outrider.
                  </p>
                </div>
                <Link
                  href="/products/entry/outrider"
                  className={entryButtonClass("secondary")}
                >
                  View Outrider
                </Link>
              </div>
            ) : null}

            {directoryMethod === "file" ? (
              <AdvancedUnitsImport
                value={advancedUnitsImport}
                onChange={setAdvancedUnitsImport}
              />
            ) : null}

            {directoryMethod === "manual" ? (
              <div>
                <p className="mb-2 text-xs leading-5 text-[#A9A3B2]">
                  One unit per line. Useful when only the property list is known.
                </p>
                <textarea
                  rows={8}
                  value={unitsInput}
                  onChange={(event) => setUnitsInput(event.target.value)}
                  className="w-full rounded-[8px] border border-[#141119] bg-[#2E2936] p-3 text-sm text-[#E7E5EA] outline-none transition placeholder:text-[#8F879D] focus:border-[#7553FF] focus:shadow-[0_0_0_2px_rgba(117,83,255,0.16)]"
                  placeholder={"Casa 1\nCasa 2\nCasa 3"}
                />
              </div>
            ) : null}
          </div>

          <div className="mt-6 flex items-center gap-2.5 border-t border-[#141119] pt-5">
            <button
              type="button"
              onClick={() => setStep(2)}
              className={entryButtonClass("secondary")}
            >
              Back
            </button>
            <SubmitButton />
          </div>
        </section>
      ) : null}

      {clientError ? (
        <p className="rounded-[8px] border border-rose-400/20 bg-rose-500/10 px-4 py-3 text-xs font-medium text-rose-200">
          {clientError}
        </p>
      ) : null}

      {!state.success && state.message ? (
        <p className="rounded-[8px] border border-rose-400/20 bg-rose-500/10 px-4 py-3 text-xs font-medium text-rose-200">
          {state.message}
        </p>
      ) : null}
    </form>
  );
}
