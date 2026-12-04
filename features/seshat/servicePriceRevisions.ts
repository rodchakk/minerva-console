import type { ClientService } from "./types";

export function nextPriceChangeDate(anchor: string | null, frequency: string, after: string): string {
  if (!anchor || !/^\d{4}-\d{2}-\d{2}$/.test(anchor) || !/^\d{4}-\d{2}-\d{2}$/.test(after)) return "";
  const [year, month, day] = anchor.split("-").map(Number);
  const dateString = (d: Date) => [d.getUTCFullYear(), String(d.getUTCMonth() + 1).padStart(2, "0"), String(d.getUTCDate()).padStart(2, "0")].join("-");
  const months = ({ monthly: 1, quarterly: 3, semiannual: 6, yearly: 12 } as Record<string, number>)[frequency];
  if (frequency !== "weekly" && !months) return "";
  // Start one interval after the original anchor. Skip clipped month-end
  // occurrences to retain the exact future day-of-month billing anchor.
  for (let n = 1; n <= 10000; n++) {
    const candidate = frequency === "weekly"
      ? new Date(Date.UTC(year, month - 1, day + n * 7))
      : new Date(Date.UTC(year, month - 1 + n * months, day));
    if (frequency !== "weekly" && candidate.getUTCDate() !== day) continue;
    const value = dateString(candidate);
    if (value > after) return value;
  }
  return "";
}

export function groupClientServiceTerms(services: ClientService[], date: string) {
  const ids = new Set(services.map((s) => s.id));
  const byPredecessor = new Map(services.filter((s) => s.supersedes_client_service_id).map((s) => [s.supersedes_client_service_id, s]));
  return services.filter((s) => !s.supersedes_client_service_id || !ids.has(s.supersedes_client_service_id)).map((root) => {
    const terms = [root];
    const visited = new Set([root.id]);
    let next = byPredecessor.get(root.id);
    while (next && !visited.has(next.id)) {
      terms.push(next);
      visited.add(next.id);
      next = byPredecessor.get(next.id);
    }
    const current = [...terms].reverse().find((term) => term.start_date <= date) ?? root;
    const scheduled = terms.find((term) => term.id !== current.id && term.start_date > date) ?? null;
    return { root, current, scheduled, terms, hasSuccessor: byPredecessor.has(current.id) };
  });
}
