"use client";

import { useRef, useState } from "react";
import { Download, Upload } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { entryButtonClass } from "@/components/ui/entryButtonStyles";
import {
  type AdvancedUnitsImportPayload,
  downloadAdvancedUnitsTemplate,
  parseAdvancedUnitsFile,
} from "@/features/entry/communities/unitsImport";

type AdvancedUnitsImportProps = {
  onChange: (value: AdvancedUnitsImportPayload | null) => void;
  value: AdvancedUnitsImportPayload | null;
};

export function AdvancedUnitsImport({
  onChange,
  value,
}: AdvancedUnitsImportProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [statusMessage, setStatusMessage] = useState(
    "Choose an XLSX or CSV file, then preview it before creating the community.",
  );
  const [isParsing, setIsParsing] = useState(false);
  const fileName = file?.name ?? null;

  async function handleParse() {
    if (!file) {
      setStatusMessage("Choose a spreadsheet file before previewing the import.");
      onChange(null);
      return;
    }

    setIsParsing(true);

    try {
      const nextValue = await parseAdvancedUnitsFile(file);
      onChange(nextValue);
      setStatusMessage(
        "Preview ready. " +
          nextValue.uniqueUnitLabels.length +
          " unique units and " +
          nextValue.parsedResidentRows +
          " resident rows prepared.",
      );
    } catch (error) {
      onChange(null);
      setStatusMessage(
        error instanceof Error
          ? "We could not parse this import: " + error.message
          : "We could not parse this import. Try the Minerva template file.",
      );
    } finally {
      setIsParsing(false);
    }
  }

  function clearImport() {
    setFile(null);
    setStatusMessage(
      "Choose an XLSX or CSV file, then preview it before creating the community.",
    );
    onChange(null);

    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  }

  return (
    <div className="space-y-5">
      <div>
        <h3 className="text-base font-semibold text-white">
          Import spreadsheet
        </h3>
        <p className="mt-1 text-xs leading-5 text-[#A9A3B2]">
          Upload the community directory as an XLSX or CSV file. Unit-only rows
          create units without activation records.
        </p>
      </div>

      <div className="rounded-[9px] border border-[#141119] bg-[#2E2936] p-5">
        <input
          ref={fileInputRef}
          id="units_import_file"
          type="file"
          accept=".xlsx,.csv"
          onChange={(event) => {
            const nextFile = event.target.files?.[0] ?? null;
            setFile(nextFile);
            onChange(null);

            setStatusMessage(
              nextFile
                ? nextFile.name +
                    " selected. Preview the file to validate its units and resident rows."
                : "Choose an XLSX or CSV file, then preview it before creating the community.",
            );
          }}
          className="sr-only"
        />

        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="w-full rounded-[10px] border border-dashed border-[#51485B] bg-white/[0.012] px-5 py-7 text-center transition hover:border-[#7553FF] hover:bg-[rgba(117,83,255,0.04)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7553FF]"
        >
          <span className="mx-auto grid size-11 place-items-center rounded-[9px] border border-[#433A4B] bg-[#292531] text-[#D3CAFF]">
            <Upload className="size-5 stroke-[1.75]" />
          </span>
          <p className="mt-3 text-xs font-semibold text-white">
            {fileName ?? "Choose spreadsheet file"}
          </p>
          <p className="mt-1 text-[10px] text-[#A9A3B2]">
            {fileName
              ? "Click to choose a different file"
              : "XLSX or CSV · use the Minerva template for the cleanest import"}
          </p>
        </button>

        <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-[11px] text-[#8F879D]">
            Accepted formats: .xlsx and .csv
          </p>
          <button
            type="button"
            onClick={downloadAdvancedUnitsTemplate}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#BEB4FF] transition hover:text-white"
          >
            <Download className="size-3.5 stroke-[1.75]" />
            Download template
          </button>
        </div>

        <div className="mt-5 flex flex-col gap-3 border-t border-[#141119] pt-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="min-w-0 text-xs leading-5 text-[#A9A3B2]">
            {statusMessage}
          </p>
          <div className="flex shrink-0 gap-2">
            {file ? (
              <button
                type="button"
                onClick={clearImport}
                className={entryButtonClass("ghost")}
              >
                Clear
              </button>
            ) : null}
            <button
              type="button"
              onClick={handleParse}
              disabled={!file || isParsing}
              className={entryButtonClass("primary", "min-w-[112px]")}
            >
              {isParsing ? "Parsing..." : "Preview import"}
            </button>
          </div>
        </div>
      </div>

      {value ? (
        <div className="overflow-hidden rounded-[9px] border border-[#141119] bg-[#2E2936]">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#141119] px-4 py-3.5">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h4 className="text-sm font-semibold text-white">
                  Import preview
                </h4>
                <Badge tone={value.errors.length > 0 ? "warning" : "success"}>
                  {value.errors.length > 0 ? "Needs review" : "Ready"}
                </Badge>
              </div>
              <p className="mt-1 text-[11px] text-[#A9A3B2]">
                Review the detected units and resident records before creating
                the community.
              </p>
            </div>
            <p className="text-[11px] text-[#8F879D]">
              Source: {value.sourceName}
            </p>
          </div>

          <div className="grid sm:grid-cols-3">
            {[
              {
                label: "Units detected",
                value: value.uniqueUnitLabels.length,
                tone: "text-white",
              },
              {
                label: "Resident rows",
                value: value.parsedResidentRows,
                tone: "text-white",
              },
              {
                label: "Blocking errors",
                value: value.errors.length,
                tone:
                  value.errors.length > 0
                    ? "text-rose-300"
                    : "text-emerald-300",
              },
            ].map((stat, index) => (
              <div
                key={stat.label}
                className={
                  "p-4 " +
                  (index < 2
                    ? "border-b border-[#141119] sm:border-b-0 sm:border-r"
                    : "")
                }
              >
                <p className="text-[9px] font-semibold uppercase tracking-[0.14em] text-[#8F879D]">
                  {stat.label}
                </p>
                <p className={"mt-1 text-xl font-semibold " + stat.tone}>
                  {stat.value}
                </p>
              </div>
            ))}
          </div>

          {value.errors.length > 0 ? (
            <div className="border-t border-[#141119] px-4 py-3">
              <div className="rounded-[8px] border border-rose-400/20 bg-rose-500/10 p-3">
                <p className="text-xs font-semibold text-rose-200">
                  Blocking errors
                </p>
                <ul className="mt-2 space-y-1 text-xs leading-5 text-rose-100">
                  {value.errors.map((issue, index) => (
                    <li
                      key={
                        "error-" + (issue.rowNumber ?? "general") + "-" + index
                      }
                    >
                      {issue.rowNumber ? "Row " + issue.rowNumber + ": " : ""}
                      {issue.message}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          ) : null}

          {value.warnings.length > 0 ? (
            <div className="border-t border-[#141119] px-4 py-3">
              <div className="rounded-[8px] border border-amber-400/20 bg-amber-500/10 p-3">
                <p className="text-xs font-semibold text-amber-200">Warnings</p>
                <ul className="mt-2 space-y-1 text-xs leading-5 text-amber-100">
                  {value.warnings.map((issue, index) => (
                    <li
                      key={
                        "warning-" +
                        (issue.rowNumber ?? "general") +
                        "-" +
                        index
                      }
                    >
                      {issue.rowNumber ? "Row " + issue.rowNumber + ": " : ""}
                      {issue.message}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          ) : null}

          <div className="border-t border-[#141119] px-4 py-3 text-[11px] leading-5 text-[#8F879D]">
            Blank rows ignored: {value.blankRowsIgnored}. Duplicate unit labels
            are normalized and created once. Blank references are optional;
            conflicting references block submission.
          </div>

          <div className="overflow-x-auto border-t border-[#141119]">
            <div className="max-h-[24rem] overflow-y-auto">
              <table className="min-w-full text-left text-xs">
                <thead className="sticky top-0 bg-[#292531] text-[#D8D3E7]">
                  <tr>
                    <th className="px-4 py-2.5 font-semibold">Unit</th>
                    <th className="px-4 py-2.5 font-semibold">Reference</th>
                    <th className="px-4 py-2.5 font-semibold">Resident</th>
                    <th className="px-4 py-2.5 font-semibold">Phone</th>
                    <th className="px-4 py-2.5 font-semibold">Email</th>
                    <th className="px-4 py-2.5 font-semibold">Owner</th>
                    <th className="px-4 py-2.5 font-semibold">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#141119] text-[#E7E5EA]">
                  {value.rows.length > 0 ? (
                    value.rows.map((row) => (
                      <tr key={"preview-row-" + row.rowNumber}>
                        <td className="px-4 py-2.5">{row.unitLabel || "—"}</td>
                        <td className="px-4 py-2.5">{row.reference || "—"}</td>
                        <td className="px-4 py-2.5">
                          {row.residentName || "—"}
                        </td>
                        <td className="px-4 py-2.5">{row.phone || "—"}</td>
                        <td className="px-4 py-2.5">{row.email || "—"}</td>
                        <td className="px-4 py-2.5">{row.isOwner || "—"}</td>
                        <td className="px-4 py-2.5">
                          <span className="inline-flex rounded-[4px] border border-emerald-400/20 bg-emerald-500/[0.08] px-2 py-0.5 text-[10px] font-semibold text-emerald-200">
                            {row.residentStatus}
                          </span>
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td
                        className="px-4 py-6 text-center text-[#8F879D]"
                        colSpan={7}
                      >
                        No non-blank rows were found in this import.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
