import { describe, expect, it } from "vitest";
import { coverageClass } from "./heatmap";

describe("coverageClass", () => {
  it("nessun requisito", () => expect(coverageClass(0, 0)).toBe("bg-gray-50"));
  it("coperto", () => expect(coverageClass(3, 3)).toBe("bg-green-100"));
  it("sovracoperto", () => expect(coverageClass(5, 3)).toBe("bg-green-100"));
  it("parziale", () => expect(coverageClass(2, 4)).toBe("bg-amber-200"));
  it("critico", () => expect(coverageClass(1, 4)).toBe("bg-red-300"));
});
