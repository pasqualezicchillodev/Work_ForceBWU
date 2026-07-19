import { describe, expect, it } from "vitest";
import { formatDate, formatDateShort, formatHour } from "./format";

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

describe("formatHour", () => {
  it("zero-pad e suffisso :00", () => {
    expect(formatHour(9)).toBe("09:00");
    expect(formatHour(18)).toBe("18:00");
    expect(formatHour(0)).toBe("00:00");
  });
});
