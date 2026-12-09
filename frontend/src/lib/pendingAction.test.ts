import { describe, expect, it } from "vitest";
import { pendingFields } from "./pendingAction";

describe("pendingFields", () => {
  it("mostra il nome al posto dell'id e tiene l'id a parte", () => {
    expect(
      pendingFields(
        { operator_id: 7, type: "vacation", team_ids: [1, 999] },
        { operator_id: "Maria Rossi", team_ids: ["Support", "inesistente"] },
      ),
    ).toEqual([
      { key: "operator_id", label: "Operatore", value: "Maria Rossi", ids: "7" },
      { key: "type", label: "Tipo", value: "vacation", ids: null },
      { key: "team_ids", label: "Team", value: "Support, inesistente", ids: "1, 999" },
    ]);
  });

  it("senza etichette dal server mostra i valori grezzi e salta quelli vuoti", () => {
    expect(pendingFields({ plan_id: 3, skills: [], overtime_allowed: true, extra: null })).toEqual([
      { key: "plan_id", label: "Piano", value: "3", ids: null },
      { key: "overtime_allowed", label: "Straordinari consentiti", value: "Sì", ids: null },
    ]);
  });
});
