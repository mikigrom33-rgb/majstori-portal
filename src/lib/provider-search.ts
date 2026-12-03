import type { CatalogService } from "@/data/catalog";
import type { PublicProvider } from "@/lib/catalog.functions";
import { textIncludes } from "@/lib/search-text";

type SearchableProvider = Pick<PublicProvider, "name" | "phone" | "service_area" | "notes" | "service_nos">;
type SearchableService = Pick<CatalogService, "service_no" | "name" | "description">;

/** Only services assigned to this provider participate in matching. */
export function searchProviders<T extends SearchableProvider>(
  providers: readonly T[],
  services: readonly SearchableService[],
  query: string,
): T[] {
  const q = query.trim();
  if (q.length < 2) return [];

  const matchedServiceNos = new Set(
    services
      .filter((service) =>
        [String(service.service_no).padStart(2, "0"), service.name, service.description]
          .some((value) => textIncludes(value, q)),
      )
      .map((service) => service.service_no),
  );

  return providers.filter((provider) =>
    [provider.name, provider.phone, provider.service_area, provider.notes]
      .some((value) => textIncludes(value ?? "", q)) ||
    provider.service_nos.some((serviceNo) => matchedServiceNos.has(serviceNo)),
  );
}