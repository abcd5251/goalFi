import { beforeEach, describe, expect, it } from "vitest";
import { loadParlayCart, saveParlayCart } from "@/lib/parlayCartStorage";
import type { ParlayLeg } from "@/types/domain";

const KEY = "goalfi.parlayCart.v1";
const nowSec = () => Math.floor(Date.now() / 1000);
const leg = (id: string, kickoffTime: number): ParlayLeg =>
  ({ id, matchId: id, matchLabel: id, kickoffTime, selection: "Home Win", odds: 2000 }) as ParlayLeg;

function memoryStorage(): Storage {
  const m = new Map<string, string>();
  return {
    getItem: (k) => m.get(k) ?? null,
    setItem: (k, v) => void m.set(k, String(v)),
    removeItem: (k) => void m.delete(k),
    clear: () => m.clear(),
    key: (i) => [...m.keys()][i] ?? null,
    get length() {
      return m.size;
    },
  };
}

describe("parlay cart storage", () => {
  beforeEach(() => {
    Object.defineProperty(window, "localStorage", { value: memoryStorage(), configurable: true });
  });

  it("round-trips a slip", () => {
    saveParlayCart([leg("a", nowSec() + 999)]);
    expect(loadParlayCart().map((l) => l.id)).toEqual(["a"]);
  });
  it("drops legs whose match already kicked off", () => {
    saveParlayCart([leg("old", nowSec() - 60), leg("new", nowSec() + 999)]);
    expect(loadParlayCart().map((l) => l.id)).toEqual(["new"]);
  });
  it("ignores an expired slip, corrupt json and non-arrays", () => {
    localStorage.setItem(KEY, JSON.stringify({ savedAt: Date.now() - 7 * 3600e3, legs: [leg("a", nowSec() + 999)] }));
    expect(loadParlayCart()).toEqual([]);
    localStorage.setItem(KEY, "{nope");
    expect(loadParlayCart()).toEqual([]);
    localStorage.setItem(KEY, JSON.stringify({ savedAt: Date.now(), legs: { a: 1 } }));
    expect(loadParlayCart()).toEqual([]);
  });
  it("removes the key when the slip empties", () => {
    saveParlayCart([leg("a", nowSec() + 999)]);
    saveParlayCart([]);
    expect(localStorage.getItem(KEY)).toBeNull();
  });
});
