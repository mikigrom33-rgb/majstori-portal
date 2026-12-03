export const MAX_POSITION = 10;
export const POSITIONS = Array.from({ length: MAX_POSITION }, (_, i) => i + 1);

/** A change made in the admin form. position null = "Bez isticanja". */
export interface PositionChange {
  position: number | null;
  /** Provider the administrator agreed to replace. */
  replaceId: string | null;
}

export function findHolder<T extends { id: string; positions: Record<number, number> }>(
  providers: readonly T[],
  serviceNo: number,
  position: number,
  exceptId?: string,
): T | undefined {
  return providers.find((p) => p.id !== exceptId && p.positions[serviceNo] === position);
}

/** Positioned providers first (1, 2, 3 …), then all others in the usual order (by name). */
export function sortByPosition<T extends { id: string; name: string }>(
  providers: readonly T[],
  positionById: ReadonlyMap<string, number>,
): T[] {
  const rank = (p: T) => positionById.get(p.id) ?? Number.MAX_SAFE_INTEGER;
  return [...providers].sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name, "bs"));
}
