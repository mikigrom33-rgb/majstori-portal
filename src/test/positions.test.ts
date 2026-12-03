import { describe, expect, it } from "vitest";
import { findHolder, sortByPosition } from "@/lib/positions";

const list = [
  { id: "a", name: "Ana" },
  { id: "b", name: "Boris" },
  { id: "c", name: "Ceca" },
  { id: "d", name: "Dado" },
];

describe("Positions", () => {
  it("shows positioned providers first, then the rest by name", () => {
    const sorted = sortByPosition(list, new Map([["d", 1], ["c", 4]]));
    expect(sorted.map((p) => p.id)).toEqual(["d", "c", "a", "b"]);
  });
  it("finds the holder only inside the same service", () => {
    const providers = [{ id: "a", positions: { 45: 1, 52: 4 } }];
    expect(findHolder(providers, 45, 1)?.id).toBe("a");
    expect(findHolder(providers, 52, 1)).toBeUndefined();
    expect(findHolder(providers, 45, 1, "a")).toBeUndefined();
  });
});
