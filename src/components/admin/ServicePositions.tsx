import { useState } from "react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { CATALOG_SERVICES } from "@/data/catalog";
import type { AdminProvider } from "@/lib/admin.functions";
import { POSITIONS, findHolder, type PositionChange } from "@/lib/positions";
import { formatServiceNo } from "@/lib/provider-types";

interface Props {
  serviceNos: number[];
  providers: AdminProvider[];
  editing: AdminProvider | null;
  changes: Record<number, PositionChange>;
  onChange: (changes: Record<number, PositionChange>) => void;
}

export function ServicePositions({ serviceNos, providers, editing, changes, onChange }: Props) {
  const [conflict, setConflict] = useState<{ serviceNo: number; position: number; holder: AdminProvider } | null>(
    null,
  );

  function current(serviceNo: number): number | null {
    const change = changes[serviceNo];
    return change ? change.position : (editing?.positions[serviceNo] ?? null);
  }

  function set(serviceNo: number, position: number | null, replaceId: string | null = null) {
    const next = { ...changes };
    // back to the saved value = nothing to change
    if (position === (editing?.positions[serviceNo] ?? null)) delete next[serviceNo];
    else next[serviceNo] = { position, replaceId };
    onChange(next);
  }

  function select(serviceNo: number, value: string) {
    const position = value ? Number(value) : null;
    const holder = position === null ? undefined : findHolder(providers, serviceNo, position, editing?.id);
    if (position !== null && holder) setConflict({ serviceNo, position, holder });
    else set(serviceNo, position);
  }

  if (serviceNos.length === 0) return null;

  const freePositions = conflict
    ? POSITIONS.filter((n) => !findHolder(providers, conflict.serviceNo, n, editing?.id))
    : [];

  return (
    <div className="sm:col-span-2">
      <div className="text-xs font-semibold">Pozicija po usluzi</div>
      <div className="mt-1 divide-y divide-border rounded-lg border border-input">
        {serviceNos.map((serviceNo) => {
          const service = CATALOG_SERVICES.find((s) => s.service_no === serviceNo);
          const change = changes[serviceNo];
          const replaced = providers.find((p) => p.id === change?.replaceId);
          return (
            <div key={serviceNo} className="flex flex-col gap-2 px-3 py-2 sm:flex-row sm:items-center sm:justify-between">
              <div className="text-sm">
                <span className="font-bold text-primary">{formatServiceNo(serviceNo)}</span> {service?.name}
                {replaced && (
                  <span className="block text-[11px] text-destructive">
                    Nakon snimanja „{replaced.name}“ ostaje bez ove pozicije.
                  </span>
                )}
              </div>
              <select
                aria-label={`Pozicija za uslugu ${formatServiceNo(serviceNo)}`}
                value={current(serviceNo) ?? ""}
                onChange={(e) => select(serviceNo, e.target.value)}
                className="w-full shrink-0 rounded-lg border border-input bg-background px-3 py-2 text-sm sm:w-64"
              >
                <option value="">Bez isticanja</option>
                {POSITIONS.map((n) => {
                  const holder = findHolder(providers, serviceNo, n, editing?.id);
                  return (
                    <option key={n} value={n}>
                      {n}. mjesto{holder ? ` — zauzima ${holder.name}` : ""}
                    </option>
                  );
                })}
              </select>
            </div>
          );
        })}
      </div>
      <p className="mt-1 text-[11px] text-muted-foreground">Pozicije se primjenjuju kada kliknete „Sačuvaj“.</p>

      <AlertDialog open={conflict !== null} onOpenChange={(open) => !open && setConflict(null)}>
        <AlertDialogContent className="max-h-[90vh] w-[calc(100%-2rem)] overflow-y-auto rounded-lg">
          {conflict && (
            <>
              <AlertDialogHeader>
                <AlertDialogTitle>Pozicija je zauzeta</AlertDialogTitle>
                <AlertDialogDescription>
                  {conflict.position}. mjesto za uslugu {formatServiceNo(conflict.serviceNo)} trenutno zauzima „
                  {conflict.holder.name}“
                  {conflict.holder.deleted_at ? " (arhiviran)" : ""}.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <div>
                <div className="text-xs font-semibold">Izaberite slobodnu poziciju:</div>
                <div className="mt-2 flex flex-wrap gap-2">
                  {freePositions.map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => {
                        set(conflict.serviceNo, n);
                        setConflict(null);
                      }}
                      className="rounded-lg border border-border px-3 py-1.5 text-xs font-semibold hover:bg-accent"
                    >
                      {n}. mjesto
                    </button>
                  ))}
                  {freePositions.length === 0 && (
                    <span className="text-xs text-muted-foreground">Nema slobodnih pozicija.</span>
                  )}
                </div>
              </div>
              <AlertDialogFooter>
                <AlertDialogCancel>Odustani</AlertDialogCancel>
                <AlertDialogAction onClick={() => set(conflict.serviceNo, conflict.position, conflict.holder.id)}>
                  Potvrdi zamjenu
                </AlertDialogAction>
              </AlertDialogFooter>
            </>
          )}
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
