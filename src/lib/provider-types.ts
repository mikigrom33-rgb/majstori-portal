export type ProviderType = "majstor" | "izvodjac" | "firma";

export const PROVIDER_TYPES: { value: ProviderType; label: string }[] = [
  { value: "majstor", label: "Majstor" },
  { value: "izvodjac", label: "Izvođač" },
  { value: "firma", label: "Firma" },
];

export type TypeCounts = Record<ProviderType, number>;

export function emptyCounts(): TypeCounts {
  return { majstor: 0, izvodjac: 0, firma: 0 };
}

/** 1 firma, 2 firme, 5 firmi, 21 firma */
export function plural(n: number, one: string, few: string, many: string): string {
  const d = n % 10;
  const h = n % 100;
  if (d === 1 && h !== 11) return one;
  if (d >= 2 && d <= 4 && (h < 12 || h > 14)) return few;
  return many;
}

export function countLabel(type: ProviderType, n: number): string {
  if (type === "majstor") return `${n} ${plural(n, "majstor", "majstora", "majstora")}`;
  if (type === "izvodjac") return `${n} ${plural(n, "izvođač", "izvođača", "izvođača")}`;
  return `${n} ${plural(n, "firma", "firme", "firmi")}`;
}

/** Service numbers display as 01, 02 … 99, 100 … */
export function formatServiceNo(n: number): string {
  return String(n).padStart(2, "0");
}

export function normalizeProviderType(v: string | null | undefined): ProviderType {
  return v === "izvodjac" || v === "firma" ? v : "majstor";
}
