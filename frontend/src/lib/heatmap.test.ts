import { describe, expect, it } from "vitest";
import { coverageClass } from "./heatmap";

describe("coverageClass", () => {
  it("nessun requisito", () => expect(coverageClass(0, 0)).toBe("bg-neutral-50"));
  it("coperto", () => expect(coverageClass(3, 3)).toBe("bg-success-100"));
  it("sovracoperto", () => expect(coverageClass(5, 3)).toBe("bg-success-100"));
  it("parziale", () => expect(coverageClass(2, 4)).toBe("bg-warning-200"));
  it("critico", () => expect(coverageClass(1, 4)).toBe("bg-danger-300"));
});
