import "server-only";

import { createHash, randomBytes } from "node:crypto";

export function createPatronatoReviewToken() {
  return randomBytes(32).toString("base64url");
}

export function hashPatronatoReviewToken(token: string) {
  return createHash("sha256").update(token.trim(), "utf8").digest("hex");
}

/** Accept only this deployment's Patronato URL, never registration or other URLs. */
export function parsePatronatoReviewUrl(value: string, baseUrl: string): string | null {
  try {
    const base = new URL(baseUrl);
    const url = new URL(value.trim());
    if (url.origin !== base.origin || url.username || url.password || url.search || url.hash) return null;
    const prefix = base.pathname.replace(/\/$/, "") + "/entry/patronato/";
    if (!url.pathname.startsWith(prefix)) return null;
    const token = url.pathname.slice(prefix.length);
    return /^[A-Za-z0-9_-]{43}$/.test(token) ? token : null;
  } catch {
    return null;
  }
}
