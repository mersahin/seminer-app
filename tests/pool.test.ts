import { describe, expect, it } from "vitest";
import { choosePoolConsultant, type PoolCandidate } from "@/lib/pool";

const c = (id: string, count: number, extra: Partial<PoolCandidate> = {}): PoolCandidate => ({
  consultantId: id, weight: 1, capacity: null, count, lastPoolAssignedAt: null, ...extra,
});

describe("choosePoolConsultant", () => {
  it("picks the least loaded consultant", () => {
    expect(choosePoolConsultant([c("a", 3), c("b", 1), c("c", 2)])).toBe("b");
  });
  it("respects weights", () => {
    expect(choosePoolConsultant([c("a", 2), c("b", 3, { weight: 2 })])).toBe("b");
  });
  it("skips full consultants", () => {
    expect(choosePoolConsultant([c("a", 1, { capacity: 1 }), c("b", 5)])).toBe("b");
    expect(choosePoolConsultant([c("a", 1, { capacity: 1 })])).toBeNull();
  });
  it("breaks ties by longest wait", () => {
    expect(
      choosePoolConsultant([
        c("a", 1, { lastPoolAssignedAt: new Date("2026-12-05T10:00:00Z") }),
        c("b", 1, { lastPoolAssignedAt: new Date("2026-12-05T09:00:00Z") }),
      ]),
    ).toBe("b");
  });
  it("distributes evenly over many assignments", () => {
    const cands = [c("a", 0), c("b", 0), c("c", 0, { weight: 2 })];
    let t = 0;
    for (let i = 0; i < 400; i++) {
      const id = choosePoolConsultant(cands)!;
      const x = cands.find((k) => k.consultantId === id)!;
      x.count++;
      x.lastPoolAssignedAt = new Date(++t);
    }
    expect(cands.map((k) => k.count)).toEqual([100, 100, 200]);
  });
});
