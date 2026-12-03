import { createServerFn } from "@tanstack/react-start";
import { createClient } from "@supabase/supabase-js";
import { CATALOG_CATEGORIES, CATALOG_SERVICES } from "@/data/catalog";
import type { Database } from "@/integrations/supabase/types";
import { fetchAll } from "@/lib/fetch-all";
import { sortByPosition } from "@/lib/positions";

export interface PublicProvider {
  id: string;
  name: string;
  phone: string | null;
  viber: string | null;
  whatsapp: string | null;
  email: string | null;
  website: string | null;
  address: string | null;
  service_area: string | null;
  notes: string | null;
  photo_url: string | null;
  provider_type: string;
  gallery_urls: string[];
  service_nos: number[];
}

function createPublicServerClient() {
  const url = process.env["SUPABASE_URL"] ?? "";
  const key = process.env["SUPABASE_PUBLISHABLE_KEY"] ?? "";
  const isOpaque = key.startsWith("sb_");
  return createClient<Database>(url, key, {
    auth: { storage: undefined, persistSession: false, autoRefreshToken: false },
    ...(isOpaque
      ? {
          global: {
            fetch: (input, init) => {
              const headers = new Headers(init?.headers);
              headers.delete("Authorization");
              headers.set("apikey", key);
              return fetch(input, { ...init, headers });
            },
          },
        }
      : {}),
  });
}

export const getPublicCatalog = createServerFn({ method: "GET" }).handler(async () => {
  const sb = createPublicServerClient();
  const [providers, links] = await Promise.all([
    fetchAll((from, to) =>
      sb.from("providers").select("id,name,phone,viber,whatsapp,email,website,address,service_area,notes,photo_url,provider_type,gallery_urls").order("name").order("id").range(from, to),
    ),
    fetchAll((from, to) =>
      sb.from("provider_services").select("provider_id,service_no").order("provider_id").order("service_no").range(from, to),
    ),
  ]);

  const linkMap = new Map<string, number[]>();
  for (const row of links) {
    const arr = linkMap.get(row.provider_id) ?? [];
    arr.push(row.service_no);
    linkMap.set(row.provider_id, arr);
  }

  const activeProviders: PublicProvider[] = providers.map((p) => ({
    ...p,
    service_nos: linkMap.get(p.id) ?? [],
  }));

  return {
    categories: CATALOG_CATEGORIES,
    services: CATALOG_SERVICES,
    providers: activeProviders,
  };
});

export const getServiceBySlug = createServerFn({ method: "GET" })
  .inputValidator((input: { slug: string }) => input)
  .handler(async ({ data }) => {
    const service = CATALOG_SERVICES.find((s) => s.slug === data.slug) ?? null;
    if (!service) return null;
    const category = CATALOG_CATEGORIES.find((c) => c.id === service.category_id) ?? null;

    const sb = createPublicServerClient();
    const links = await fetchAll((from, to) =>
      sb.from("provider_services").select("provider_id,position").eq("service_no", service.service_no).order("provider_id").range(from, to),
    );

    const ids = links.map((l) => l.provider_id);
    const providers: PublicProvider[] = [];
    // ids are sent in the URL, so request them in small groups
    for (let i = 0; i < ids.length; i += 100) {
      const { data: rows, error } = await sb
        .from("providers")
        .select("id,name,phone,viber,whatsapp,email,website,address,service_area,notes,photo_url,provider_type,gallery_urls")
        .in("id", ids.slice(i, i + 100));
      if (error) throw new Error(error.message);
      providers.push(...(rows ?? []).map((p) => ({ ...p, service_nos: [service.service_no] })));
    }
    const positions = new Map<string, number>();
    for (const l of links) if (l.position !== null) positions.set(l.provider_id, l.position);

    return { service, category, providers: sortByPosition(providers, positions) };
  });

export const getProviderById = createServerFn({ method: "GET" })
  .inputValidator((input: { id: string }) => input)
  .handler(async ({ data }) => {
    const sb = createPublicServerClient();
    const [{ data: provider, error }, { data: links, error: linksError }] = await Promise.all([
      sb
        .from("providers")
        .select("id,name,phone,viber,whatsapp,email,website,address,service_area,notes,photo_url,provider_type,gallery_urls")
        .eq("id", data.id)
        .maybeSingle(),
      sb.from("provider_services").select("service_no").eq("provider_id", data.id),
    ]);
    if (error || linksError) throw new Error((error ?? linksError)!.message);
    if (!provider) return null;
    const serviceNos = (links ?? []).map((l) => l.service_no);
    const services = CATALOG_SERVICES.filter((s) => serviceNos.includes(s.service_no));
    return { provider: { ...provider, service_nos: serviceNos }, services };
  });

export const trackProviderEvent = createServerFn({ method: "POST" })
  .inputValidator(
    (input: { providerId: string; eventType: "profile_view" | "call_click"; sessionHash: string }) =>
      input,
  )
  .handler(async ({ data }) => {
    if (!data.providerId || !data.sessionHash) return { recorded: false };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    // Verify provider exists and is active
    const { data: prov } = await supabaseAdmin
      .from("providers")
      .select("id")
      .eq("id", data.providerId)
      .is("deleted_at", null)
      .maybeSingle();
    if (!prov) return { recorded: false };

    const windowMs = data.eventType === "profile_view" ? 30 * 60 * 1000 : 5 * 1000;
    const since = new Date(Date.now() - windowMs).toISOString();

    const { data: recent } = await supabaseAdmin
      .from("provider_events")
      .select("id")
      .eq("provider_id", data.providerId)
      .eq("event_type", data.eventType)
      .eq("session_hash", data.sessionHash.slice(0, 64))
      .gte("created_at", since)
      .limit(1);

    if (recent && recent.length > 0) return { recorded: false, deduped: true };

    await supabaseAdmin.from("provider_events").insert({
      provider_id: data.providerId,
      event_type: data.eventType,
      session_hash: data.sessionHash.slice(0, 64),
    });

    return { recorded: true };
  });