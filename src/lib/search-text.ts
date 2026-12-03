/** Search ignores diacritics: "keramicar" finds "keramičar"; "đ" can be typed as "d" or "dj". */
function variants(value: string): string[] {
  const base = value.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  return [base.replace(/đ/g, "d"), base.replace(/đ/g, "dj")];
}

export function textIncludes(value: string, query: string): boolean {
  const queries = variants(query);
  return variants(value).some((text) => queries.some((q) => text.includes(q)));
}

export function matchesService(
  service: { service_no: number; name: string; description: string },
  query: string,
): boolean {
  const q = query.trim();
  if (!q) return false;
  if (/^\d+$/.test(q) && Number(q) === service.service_no) return true;
  return textIncludes(service.name, q) || textIncludes(service.description, q);
}
