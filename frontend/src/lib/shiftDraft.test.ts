import { describe, expect, it } from "vitest";
import { shiftFromDraft } from "./shiftDraft";

describe("shiftFromDraft", () => {
  it("applicare l'editor senza modifiche non sposta la pausa", () => {
    // turno 9–18, pausa dopo 3 ore (alle 12)
    const original = { start_hour: 9, end_hour: 18, break_hour: 12 };
    expect(shiftFromDraft(9, 8, original)).toEqual(original);
    // spostando l'inizio la pausa resta dopo 3 ore
    expect(shiftFromDraft(10, 8, original)).toEqual({ start_hour: 10, end_hour: 19, break_hour: 13 });
  });

  it("pausa fuori dalle posizioni ammesse riportata dentro; turno nuovo dopo 4 ore", () => {
    expect(shiftFromDraft(9, 8, { start_hour: 9, end_hour: 18, break_hour: 10 }).break_hour).toBe(12);
    expect(shiftFromDraft(9, 8).break_hour).toBe(13);
    expect(shiftFromDraft(9, 6, { start_hour: 9, end_hour: 18, break_hour: 12 })).toEqual({
      start_hour: 9,
      end_hour: 15,
      break_hour: null,
    });
  });
});
