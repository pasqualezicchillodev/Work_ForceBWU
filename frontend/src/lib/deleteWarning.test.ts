import { describe, expect, it } from "vitest";
import { operatorDeleteWarning, teamDeleteWarning } from "./deleteWarning";

describe("avvisi prima di eliminare", () => {
  it("operatore: dice che spariscono assenze e turni in tutti i piani", () => {
    expect(operatorDeleteWarning()).toBe(
      "Si perdono anche le sue assenze e i suoi turni in tutti i piani, anche passati. " +
        "L'operazione non si può annullare.",
    );
  });

  it("team: copertura, turni e riferimenti negli operatori assegnati", () => {
    expect(teamDeleteWarning(3)).toBe(
      "Si perdono anche la copertura e i turni del team in tutti i piani, e il team " +
        "viene tolto ai 3 operatori assegnati e ai piani. L'operazione non si può annullare.",
    );
    expect(teamDeleteWarning(1)).toContain("viene tolto all'operatore assegnato e ai piani");
    expect(teamDeleteWarning(0)).toContain("viene tolto ai piani");
  });
});
