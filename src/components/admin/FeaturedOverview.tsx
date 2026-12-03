import { useState } from "react";
import { CATALOG_SERVICES } from "@/data/catalog";
import type { AdminProvider } from "@/lib/admin.functions";
import { POSITIONS, findHolder } from "@/lib/positions";
import { PROVIDER_TYPES, formatServiceNo, normalizeProviderType } from "@/lib/provider-types";

function typeLabel(p: AdminProvider) {
  return PROVIDER_TYPES.find((t) => t.value === normalizeProviderType(p.provider_type))?.label;
}

/** Why a positioned provider is not visible to visitors, if it is not. */
function hiddenReason(p: AdminProvider): string | null {
  if (p.deleted_at) return "arhiviran";
  if (p.membership_expires_at && new Date(p.membership_expires_at).getTime() <= Date.now()) {
    return "članarina istekla";
  }
  return null;
}

export function FeaturedOverview({
  providers,
  onEdit,
}: {
  providers: AdminProvider[];
  onEdit: (provider: AdminProvider) => void;
}) {
  const [serviceFilter, setServiceFilter] = useState("");
  const [typeFilter, setTypeFilter] = useState("");

  const matchesType = (p: AdminProvider) => !typeFilter || normalizeProviderType(p.provider_type) === typeFilter;
  const featured = providers.filter((p) => Object.keys(p.positions).length > 0);
  const shownServices = CATALOG_SERVICES.filter((s) =>
    serviceFilter
      ? s.service_no === Number(serviceFilter)
      : featured.some((p) => matchesType(p) && p.positions[s.service_no] !== undefined),
  );
  const multiple = featured.filter((p) => matchesType(p) && Object.keys(p.positions).length > 1);

  return (
    <div className="space-y-5">
      <div className="grid gap-3 rounded-xl border border-border bg-card p-4 sm:grid-cols-2">
        <label className="block text-xs font-semibold">
          Usluga
          <select
            value={serviceFilter}
            onChange={(e) => setServiceFilter(e.target.value)}
            className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
          >
            <option value="">Sve usluge sa isticanjem</option>
            {CATALOG_SERVICES.map((s) => (
              <option key={s.service_no} value={s.service_no}>
                {formatServiceNo(s.service_no)} {s.name}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-xs font-semibold">
          Vrsta ponuđača
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
          >
            <option value="">Sve vrste</option>
            {PROVIDER_TYPES.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      {multiple.length > 0 && (
        <section className="rounded-xl border border-border bg-card p-4">
          <h2 className="font-display text-sm font-bold text-primary">Isticanje u više usluga</h2>
          <ul className="mt-2 space-y-1 text-sm">
            {multiple.map((p) => (
              <li key={p.id}>
                <button type="button" onClick={() => onEdit(p)} className="font-semibold text-secondary hover:underline">
                  {p.name}
                </button>{" "}
                <span className="text-muted-foreground">
                  ({typeLabel(p)}):{" "}
                  {Object.entries(p.positions)
                    .map(([no, pos]) => `usluga ${formatServiceNo(Number(no))} – ${pos}. mjesto`)
                    .join(", ")}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {shownServices.length === 0 && <p className="text-sm text-muted-foreground">Nema istaknutih ponuđača.</p>}

      {shownServices.map((s) => {
        const free = POSITIONS.filter((n) => !findHolder(providers, s.service_no, n));
        return (
          <section key={s.service_no} className="rounded-xl border border-border bg-card p-4">
            <h2 className="font-display text-sm font-bold text-primary">
              {formatServiceNo(s.service_no)} {s.name}
            </h2>
            <div className="mt-2 divide-y divide-border">
              {POSITIONS.map((n) => {
                const holder = findHolder(providers, s.service_no, n);
                if (!holder || !matchesType(holder)) return null;
                const hidden = hiddenReason(holder);
                return (
                  <div key={n} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                    <div>
                      <span className="font-bold">{n}. mjesto</span> — {holder.name}{" "}
                      <span className="text-xs text-muted-foreground">({typeLabel(holder)})</span>
                      {hidden && <span className="ml-2 text-xs text-destructive">skriven javno: {hidden}</span>}
                    </div>
                    <button
                      type="button"
                      onClick={() => onEdit(holder)}
                      className="rounded-lg border border-border px-3 py-1.5 text-xs font-semibold hover:bg-accent"
                    >
                      Uredi
                    </button>
                  </div>
                );
              })}
            </div>
            <p className="mt-2 text-xs text-muted-foreground">
              Slobodne pozicije: {free.length > 0 ? free.map((n) => `${n}.`).join(" ") : "nema"}
            </p>
          </section>
        );
      })}
    </div>
  );
}
