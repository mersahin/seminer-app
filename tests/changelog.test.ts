import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { formatDayTr, parseChangelog, parseInline } from "@/lib/changelog";

describe("changelog", () => {
  it("parses inline marks and issue refs", () => {
    expect(parseInline("**Yeni**: `0004` (#15) a&#39;b")).toEqual([
      { kind: "bold", value: "Yeni" },
      { kind: "text", value: ": " },
      { kind: "code", value: "0004" },
      { kind: "text", value: " (" },
      { kind: "issue", value: "15" },
      { kind: "text", value: ") a&#39;b" },
    ]);
  });
  it("parses days and nested bullets", () => {
    const days = parseChangelog("# T\n\nintro\n\n## 2026-12-06\n\n- a\n  - a1\n  - a2\n- b\n\n## 2026-12-05\n\n- c\n");
    expect(days.map((d) => d.date)).toEqual(["2026-12-06", "2026-12-05"]);
    expect(days[0].items).toHaveLength(2);
    expect(days[0].items[0].children).toHaveLength(2);
    expect(days[1].items[0].inline[0].value).toBe("c");
  });
  it("formats Turkish dates", () => {
    expect(formatDayTr("2026-12-06")).toBe("6 Aralık 2026, Pazar");
  });
  it("the real CHANGELOG.md has dated sections", () => {
    const days = parseChangelog(readFileSync("CHANGELOG.md", "utf8"));
    expect(days.length).toBeGreaterThan(1);
    for (const d of days) expect(d.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});
