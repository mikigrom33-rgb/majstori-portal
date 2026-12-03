import { createServerFn } from "@tanstack/react-start";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { CATALOG_CATEGORIES, CATALOG_SERVICES } from "@/data/catalog";
import { normalizeProviderType } from "@/lib/provider-types";
import type { Database } from "@/integrations/supabase/types";
import { fetchAll } from "@/lib/fetch-all";

export interface AdminProvider {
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
  membership_expires_at: string | null;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
  service_nos: number[];
  /** service_no -> position 1-10; services without highlighting are absent */
  positions: Record<number, number>;
}

async function syncCatalog() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const categories = await supabaseAdmin.from("categories").upsert(CATALOG_CATEGORIES, { onConflict: "id" });
  if (categories.error) throw new Error(categories.error.message);
  const services = await supabaseAdmin.from("services").upsert(CATALOG_SERVICES, { onConflict: "service_no" });
  if (services.error) throw new Error(services.error.message);
}

async function assertAdmin(supabase: SupabaseClient<Database>, userId: string) {
  const { data, error } = await supabase.rpc("has_role", {
    _user_id: userId,
    _role: "admin",
  });
  if (error || !data) {
    throw new Error("Nemate administratorska ovlaštenja.");
  }
}

/**
 * The password is checked on the server, so the attempt counter cannot be skipped or reset
 * from outside. Attempts are counted per e-mail + IP address (X-Real-IP set by the web server).
 */
export const adminLogin = createServerFn({ method: "POST" })
  .inputValidator((input: { email: string; password: string }) => input)
  .handler(async ({ data }) => {
    const email = String(data.email ?? "").trim().toLowerCase().slice(0, 200);
    const password = String(data.password ?? "");
    if (!email || !password) return { ok: false as const, message: "Unesite e-mail i lozinku." };

    const { getRequest } = await import("@tanstack/react-start/server");
    const ip = getRequest().headers.get("x-real-ip") ?? "unknown";
    const identifier = `${email}|${ip}`;

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    // Counts the attempt before the password check, so parallel requests cannot exceed the limit.
    const { data: claim, error: claimError } = await supabaseAdmin.rpc("claim_login_attempt", {
      _identifier: identifier,
    });
    if (claimError) throw new Error("Prijava trenutno nije moguća.");
    const { allowed, attempt, remaining_minutes } = claim as {
      allowed: boolean;
      attempt: number;
      remaining_minutes: number;
    };
    if (!allowed) {
      return {
        ok: false as const,
        message: `Previše neuspješnih pokušaja. Prijava je zaključana još ${remaining_minutes} min.`,
      };
    }

    const key = process.env["SUPABASE_PUBLISHABLE_KEY"] ?? "";
    const auth = createClient<Database>(process.env["SUPABASE_URL"] ?? "", key, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: signIn, error } = await auth.auth.signInWithPassword({ email, password });

    if (error || !signIn.session) {
      return {
        ok: false as const,
        message:
          attempt >= 5
            ? "Previše neuspješnih pokušaja (5/5). Pristup je zaključan na 15 minuta."
            : `Pogrešni pristupni podaci (${attempt}/5).`,
      };
    }

    await supabaseAdmin.from("admin_login_attempts").delete().eq("identifier", identifier);
    return {
      ok: true as const,
      access_token: signIn.session.access_token,
      refresh_token: signIn.session.refresh_token,
    };
  });

export const verifyAdminAccess = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: "admin",
    });
    if (error) throw new Error(error.message);
    return { isAdmin: Boolean(data), userId: context.userId };
  });

export const getAdminDashboardData = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context.supabase, context.userId);
    const sb = context.supabase;
    const [providers, links, services] = await Promise.all([
      fetchAll((from, to) => sb.from("providers").select("*").order("name").order("id").range(from, to)),
      fetchAll((from, to) =>
        sb.from("provider_services").select("provider_id,service_no,position").order("provider_id").order("service_no").range(from, to),
      ),
      sb.from("services").select("service_no", { count: "exact", head: true }),
    ]);
    if (services.error) throw new Error(services.error.message);
    const serviceCount = services.count;

    const linkMap = new Map<string, number[]>();
    const positionMap = new Map<string, Record<number, number>>();
    for (const row of links) {
      if (row.position !== null) {
        positionMap.set(row.provider_id, { ...positionMap.get(row.provider_id), [row.service_no]: row.position });
      }
      const arr = linkMap.get(row.provider_id) ?? [];
      arr.push(row.service_no);
      linkMap.set(row.provider_id, arr);
    }

    const list: AdminProvider[] = providers.map((p) => ({
      ...p,
      service_nos: linkMap.get(p.id) ?? [],
      positions: positionMap.get(p.id) ?? {},
    }));

    return {
      providers: list,
      catalogSynced: (serviceCount ?? 0) >= 220,
    };
  });

export const syncCatalogToDb = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context.supabase, context.userId);
    await syncCatalog();
    return { synced: CATALOG_SERVICES.length };
  });

export const saveAdminProvider = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    (input: {
      id?: string;
      name: string;
      phone?: string | null;
      viber?: string | null;
      whatsapp?: string | null;
      email?: string | null;
      website?: string | null;
      address?: string | null;
      service_area?: string | null;
      notes?: string | null;
      photo_url?: string | null;
      membership_expires_at?: string | null;
      provider_type?: string | null;
      gallery_urls?: string[];
      service_nos: number[];
      positions?: { service_no: number; position: number | null; replace_id: string | null }[];
    }) => input,
  )
  .handler(async ({ context, data }) => {
    await assertAdmin(context.supabase, context.userId);
    const name = data.name.trim();
    if (!name) throw new Error("Naziv majstora je obavezan.");

    // Ensure catalog exists in DB before linking services
    const { count: serviceCount, error: countError } = await context.supabase
      .from("services")
      .select("service_no", { count: "exact", head: true });
    if (countError) throw new Error(countError.message);
    if ((serviceCount ?? 0) < 220) await syncCatalog();

    const id = data.id?.trim() || `majstor-${crypto.randomUUID().slice(0, 8)}`;
    const provider = {
      id,
      name,
      phone: data.phone?.trim() || null,
      viber: data.viber?.trim() || null,
      whatsapp: data.whatsapp?.trim() || null,
      email: data.email?.trim() || null,
      website: data.website?.trim() || null,
      address: data.address?.trim() || null,
      service_area: data.service_area?.trim() || null,
      notes: data.notes?.trim() || null,
      photo_url: data.photo_url?.trim() || null,
      membership_expires_at: data.membership_expires_at || null,
      provider_type: normalizeProviderType(data.provider_type),
      gallery_urls: (data.gallery_urls ?? []).filter((u) => u.startsWith("/api/public/photos/")).slice(0, 50),
    };
    const uniqueNos = Array.from(new Set(data.service_nos)).filter((n) => n >= 1 && n <= 220);

    // One database transaction: provider and service links are saved together or not at all.
    const { error } = await context.supabase.rpc("save_provider", {
      _provider: provider,
      _service_nos: uniqueNos,
      _positions: (data.positions ?? []).filter(
        (c) => c.position === null || (Number.isInteger(c.position) && c.position >= 1 && c.position <= 10),
      ),
    });
    if (error) throw new Error(error.message);

    return { id };
  });

export const updateProviderArchiveState = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { id: string; action: "soft_delete" | "restore" | "hard_delete" }) => input)
  .handler(async ({ context, data }) => {
    await assertAdmin(context.supabase, context.userId);
    const table = context.supabase.from("providers");
    const now = new Date().toISOString();
    const query =
      data.action === "hard_delete"
        ? table.delete()
        : table.update({ deleted_at: data.action === "soft_delete" ? now : null, updated_at: now });
    const { data: changed, error } = await query.eq("id", data.id).select("id");
    if (error) throw new Error(error.message);
    if (!changed?.length) throw new Error("Izvođač nije pronađen ili izmjena nije dozvoljena.");
    return { ok: true };
  });

export const getAdminStats = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { from?: string; to?: string }) => input)
  .handler(async ({ context, data }) => {
    await assertAdmin(context.supabase, context.userId);

    const sb = context.supabase;
    const [providers, events] = await Promise.all([
      fetchAll((from, to) =>
        sb.from("providers").select("id,name,deleted_at,membership_expires_at").order("name").order("id").range(from, to),
      ),
      fetchAll((from, to) =>
        sb.from("provider_events").select("provider_id,event_type,created_at").order("id").range(from, to),
      ),
    ]);

    const now = Date.now();
    const d7 = now - 7 * 86400 * 1000;
    const d30 = now - 30 * 86400 * 1000;
    const fromMs = data.from ? new Date(data.from).getTime() : null;
    const toMs = data.to ? new Date(`${data.to}T23:59:59.999Z`).getTime() : null;

    const map = new Map<
      string,
      {
        provider_id: string;
        name: string;
        total_views: number;
        total_calls: number;
        views_7d: number;
        calls_7d: number;
        views_30d: number;
        calls_30d: number;
        views_range: number;
        calls_range: number;
      }
    >();

    for (const p of providers) {
      map.set(p.id, {
        provider_id: p.id,
        name: p.name,
        total_views: 0,
        total_calls: 0,
        views_7d: 0,
        calls_7d: 0,
        views_30d: 0,
        calls_30d: 0,
        views_range: 0,
        calls_range: 0,
      });
    }

    for (const ev of events) {
      const rec = map.get(ev.provider_id);
      if (!rec) continue;
      const ts = new Date(ev.created_at).getTime();
      const isView = ev.event_type === "profile_view";
      if (isView) rec.total_views++;
      else rec.total_calls++;
      if (ts >= d7) {
        if (isView) rec.views_7d++;
        else rec.calls_7d++;
      }
      if (ts >= d30) {
        if (isView) rec.views_30d++;
        else rec.calls_30d++;
      }
      if ((!fromMs || ts >= fromMs) && (!toMs || ts <= toMs)) {
        if (isView) rec.views_range++;
        else rec.calls_range++;
      }
    }

    return Array.from(map.values());
  });
