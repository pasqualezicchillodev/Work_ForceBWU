import { describe, expect, it } from "vitest";
import { ApiError } from "../api/client";
import {
  PendingAction,
  isTerminalActionError,
  pendingFields,
  resolveBatchStep,
} from "./pendingAction";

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

describe("resolveBatchStep", () => {
  const act = (id: number, batch_id = "b1"): PendingAction => ({
    id,
    tool_name: "set_coverage",
    payload: {},
    batch_id,
  });

  it("riprende subito con una sola azione risolta", () => {
    const step = resolveBatchStep([act(1)], {}, 1, true);
    expect(step).toEqual({ pending: [], resolvedByBatch: {}, readyToResume: [1] });
  });

  it("con più azioni attende che tutte siano risolte prima di riprendere", () => {
    const a1 = act(1);
    const a2 = act(2);
    const first = resolveBatchStep([a1, a2], {}, 1, true);
    expect(first).toEqual({ pending: [a2], resolvedByBatch: { b1: [1] }, readyToResume: null });

    const second = resolveBatchStep(first.pending, first.resolvedByBatch, 2, true);
    expect(second).toEqual({ pending: [], resolvedByBatch: {}, readyToResume: [1, 2] });
  });

  it("tiene separati batch distinti se si accumulano più proposte", () => {
    const a1 = act(1, "b1");
    const a2 = act(2, "b1");
    const a3 = act(3, "b2");
    const first = resolveBatchStep([a1, a2, a3], {}, 1, true);
    expect(first.readyToResume).toBeNull();

    const second = resolveBatchStep(first.pending, first.resolvedByBatch, 2, true);
    expect(second).toEqual({ pending: [a3], resolvedByBatch: {}, readyToResume: [1, 2] });
  });

  it("su errore non terminale (removed=false) lascia il batch invariato senza riprendere", () => {
    const a1 = act(1);
    const step = resolveBatchStep([a1], {}, 1, false);
    expect(step).toEqual({ pending: [a1], resolvedByBatch: {}, readyToResume: null });
  });
});

describe("isTerminalActionError", () => {
  it("accetta solo fallimenti confermati dal backend o azioni già risolte (409)", () => {
    expect(isTerminalActionError(new ApiError(400, "Payload non valido", "failed"))).toBe(true);
    expect(isTerminalActionError(new ApiError(422, "Impossibile", "failed"))).toBe(true);
    expect(isTerminalActionError(new ApiError(404, "Operatore non trovato", "failed"))).toBe(true);
    expect(isTerminalActionError(new ApiError(500, "Errore azione", "failed"))).toBe(true);
    expect(isTerminalActionError(new ApiError(409, "Azione già confirmed"))).toBe(true);

    expect(isTerminalActionError(new ApiError(404, "Azione non trovata"))).toBe(false);
    expect(isTerminalActionError(new ApiError(403, "Origine non consentita"))).toBe(false);
    expect(isTerminalActionError(new ApiError(503, "Service Unavailable"))).toBe(false);
    expect(isTerminalActionError(new ApiError(502, "Bad Gateway"))).toBe(false);
    expect(isTerminalActionError(new Error("Failed to fetch"))).toBe(false);
  });
});
