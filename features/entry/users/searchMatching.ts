// Shared, read-only matching rules for ENTRY Global Search.
// Only generated wildcards are allowed in database probes; user input is data.
export function searchText(value: unknown): string {
  return String(value ?? "").normalize("NFD").replace(/\p{M}/gu, "")
    .toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

const unitPrefix = /^(?:casa|house|apartamento|apartment|apto|apt|unidad|unit|lote|lot)\s*/;
export function unitCode(value: unknown): string {
  const normalized = searchText(value);
  const code = normalized.replace(unitPrefix, "").replace(/\s/g, "");
  return /\d/.test(code) ? code : "";
}

export function isUnitQuery(value: string): boolean {
  const normalized = searchText(value);
  return /^\d{2,6}$/.test(normalized) ||
    (/^(?:casa|house|apartamento|apartment|apto|apt|unidad|unit|lote|lot)\s*[a-z]*\s*\d+[a-z\d\s]*$/.test(normalized)) ||
    /^[a-z]{1,5}\s*\d{1,6}[a-z]?$/.test(normalized) ||
    /^\d{1,6}\s*[a-z]{1,5}$/.test(normalized);
}

export function safeSearchQuery(value: string): string {
  return value.trim().replace(/[%,()*_"\\]/g, " ").replace(/\s+/g, " ").trim().slice(0, 100);
}

export function searchProbes(value: string): string[] {
  const raw = safeSearchQuery(value);
  if (!raw) return [];
  const probes = [raw];
  const normalized = searchText(raw);
  if (isUnitQuery(raw)) {
    const code = unitCode(raw);
    if (code) {
      probes.push(code);
      // A02 also retrieves A-02, A #02, etc. The canonical matcher
      // below rejects different letters/numbers.
      const separated = code.replace(/([a-z])(\d)/g, "$1%$2").replace(/(\d)([a-z])/g, "$1%$2");
      if (separated !== code) probes.push(separated);
    }
  } else if (/^[+\d\s.-]+$/.test(raw)) {
    const digits = raw.replace(/\D/g, "");
    if (digits.length >= 7 && digits.length <= 15) probes.push(digits, digits.split("").join("%"));
  } else if (!raw.includes("@")) {
    const words = normalized.split(" ").filter(Boolean).sort((a, b) => b.length - a.length);
    const anchor = words[0] ?? "";
    if (anchor.length >= 3) {
      probes.push(anchor);
      // SQL ILIKE is not accent-insensitive. Retrieve a bounded set of
      // candidates, then validate the complete accent-folded text.
      const accentProbe = anchor.replace(/[aeioun]/g, "_");
      if (accentProbe.replace(/_/g, "").length >= 2) probes.push(accentProbe);
    }
  }
  return [...new Set(probes)].slice(0, 4);
}

// Higher scores are more relevant. A unit's numeric code is never fuzzy.
export function unitMatchScore(query: string, value: unknown): number {
  const q = searchText(query), v = searchText(value);
  if (!q || !v) return 0;
  if (q === v) return 120;
  if (isUnitQuery(query)) {
    const code = unitCode(query), candidate = unitCode(value);
    if (code && code === candidate) return 110;
    if (code && candidate.startsWith(code)) return 20;
    return 0;
  }
  return textMatchScore(query, value);
}

export function textMatchScore(query: string, value: unknown): number {
  const q = searchText(query), v = searchText(value);
  if (!q || !v) return 0;
  if (q === v) return 100;
  if (v.startsWith(q)) return 80;
  if (v.includes(q)) return 60;
  const words = q.split(" ");
  if (words.every(word => v.split(" ").some(part => part.startsWith(word)))) return 40;
  return 0;
}

export function phoneMatchScore(query: string, value: unknown): number {
  if (!/^[+\d\s.-]+$/.test(query)) return 0;
  const q = query.replace(/\D/g, ""), v = String(value ?? "").replace(/\D/g, "");
  return q.length >= 4 && v.includes(q) ? (q === v ? 100 : 60) : 0;
}
