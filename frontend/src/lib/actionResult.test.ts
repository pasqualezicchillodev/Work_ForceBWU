import { describe, expect, it } from "vitest";
import { actionDoneMessage } from "./actionResult";

describe("actionDoneMessage", () => {
  it("conferma semplice quando non si è perso nulla", () => {
    expect(actionDoneMessage("Estendi piano", { dropped: [] })).toBe("✅ Eseguito: Estendi piano");
    expect(actionDoneMessage("Crea operatore", { created: {} })).toBe("✅ Eseguito: Crea operatore");
    expect(actionDoneMessage("Genera turni", null)).toBe("✅ Eseguito: Genera turni");
  });

  it("elenca i turni che l'estensione non ha potuto tenere", () => {
    const msg = actionDoneMessage("Estendi piano", {
      dropped: [
        { operator_id: 1, name: "Anna", team_id: 1, date: "2026-08-03", start_hour: 9, end_hour: 18, break_hour: 13 },
        { operator_id: 7, name: null, team_id: 1, date: "2026-08-04", start_hour: 14, end_hour: 20, break_hour: null },
      ],
    });
    expect(msg).toBe(
      [
        "✅ Eseguito: Estendi piano",
        "⚠️ 2 turni già presenti non sono stati mantenuti (ore da contratto, team o assenze cambiati):",
        "• Anna, 03-08-2026, 9–18",
        "• Operatore 7, 04-08-2026, 14–20",
      ].join("\n"),
    );
  });

  it("al singolare con un solo turno perso", () => {
    const msg = actionDoneMessage("Estendi piano", {
      dropped: [{ operator_id: 1, name: "Anna", team_id: 1, date: "2026-08-03", start_hour: 9, end_hour: 18 }],
    });
    expect(msg.split("\n")[1]).toBe(
      "⚠️ 1 turno già presente non è stato mantenuto (ore da contratto, team o assenze cambiati):",
    );
  });
});
