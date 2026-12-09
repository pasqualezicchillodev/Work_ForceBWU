import { describe, expect, it } from "vitest";
import { apiErrorMessage } from "./apiError";

describe("apiErrorMessage", () => {
  it("usa il detail stringa delle HTTPException", () => {
    expect(apiErrorMessage('{"detail":"Team già esistente"}')).toBe("Team già esistente");
  });

  it("rende leggibili gli errori di validazione (detail come lista)", () => {
    const body = JSON.stringify({
      detail: [
        {
          type: "value_error",
          loc: ["body"],
          msg: "Value error, La data di fine non può precedere la data di inizio",
          input: {},
        },
      ],
    });
    expect(apiErrorMessage(body)).toBe("La data di fine non può precedere la data di inizio");
  });

  it("unisce più errori di validazione", () => {
    const body = JSON.stringify({
      detail: [
        { loc: ["body", "a"], msg: "Value error, primo" },
        { loc: ["body", "b"], msg: "secondo" },
      ],
    });
    expect(apiErrorMessage(body)).toBe("primo; secondo");
  });

  it("restituisce il testo grezzo se il corpo non è JSON", () => {
    expect(apiErrorMessage("Internal Server Error")).toBe("Internal Server Error");
  });
});
