/**
 * Honduran banks a community can receive resident transfers in (ENTRY Finanzas R7-R5).
 * Same codes as the ENTRY app (node-bridge-foundation lib/bankCatalog.ts); the code is
 * stored in treasury_accounts.bank_code. No bank logo is bundled: brand terms were not
 * confirmed, so the app shows a generic bank mark. Sources: entry-platform
 * docs/finanzas/ENTRY-FINANZAS-R7-R5-BANK-CATALOG.md.
 */
export const HONDURAN_BANKS: Array<{ code: string; name: string }> = [
  { code: "atlantida", name: "Banco Atlántida" },
  { code: "bac", name: "BAC Credomatic" },
  { code: "banpais", name: "Banco del País (Banpaís)" },
  { code: "ficohsa", name: "Banco Ficohsa" },
  { code: "occidente", name: "Banco de Occidente" },
  { code: "davivienda", name: "Banco Davivienda Honduras" },
  { code: "promerica", name: "Banco Promerica" },
  { code: "cuscatlan", name: "Banco Cuscatlán Honduras" },
  { code: "lafise", name: "Banco Lafise Honduras" },
  { code: "ficensa", name: "Banco Financiera Centroamericana (Ficensa)" },
  { code: "banhcafe", name: "Banco Hondureño del Café (Banhcafé)" },
  { code: "banrural", name: "Banrural Honduras" },
  { code: "azteca", name: "Banco Azteca Honduras" },
  { code: "popular", name: "Banco Popular" },
  { code: "honduras", name: "Banco de Honduras" },
  { code: "cofinter", name: "Banco Cofinter" },
  { code: "banadesa", name: "Banadesa (Banco Nacional de Desarrollo Agrícola)" },
];
export const BANK_CODES = new Set(HONDURAN_BANKS.map((b) => b.code));
export const bankName = (code: unknown) => HONDURAN_BANKS.find((b) => b.code === code)?.name ?? "Other bank";
