import { describe, expect, it } from "vitest";
import { formatDate, formatDateShort, formatDayMonth } from "./format";

describe("formatDate", () => {
  it("converte ISO in GG-MM-AAAA", () => {
    expect(formatDate("2026-08-03")).toBe("03-08-2026");
  });
});

describe("formatDateShort", () => {
  it("converte ISO in GG-MM", () => {
    expect(formatDateShort("2026-08-03")).toBe("03-08");
  });
});

describe("formatDayMonth", () => {
  it("converte ISO in mese abbreviato + giorno senza zero-pad", () => {
    expect(formatDayMonth("2026-07-23")).toBe("Lug 23");
    expect(formatDayMonth("2026-08-02")).toBe("Ago 2");
    expect(formatDayMonth("2026-01-31")).toBe("Gen 31");
    expect(formatDayMonth("2026-12-01")).toBe("Dic 1");
  });
});
