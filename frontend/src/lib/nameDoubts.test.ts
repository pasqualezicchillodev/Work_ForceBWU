import { describe, expect, it } from "vitest";
import { candidateLabel, resolveDoubts } from "./nameDoubts";

const anna = {
  text: "Anna",
  candidates: [
    { id: 4, name: "Anna Bianchi" },
    { id: 5, name: "Anna Neri" },
  ],
};

describe("resolveDoubts", () => {
  it("sostituisce l'operatore scelto con il segnaposto e tiene il nome a schermo", () => {
    expect(resolveDoubts(["turni di ", anna, " domani"], [5])).toEqual({
      content: "turni di [OP_5] domani",
      display: "turni di Anna Neri domani",
      ignored: [],
    });
  });

  it("«non è un operatore» lascia il testo e ricorda la parola", () => {
    expect(resolveDoubts(["la ", { text: "rosa", candidates: [{ id: 7, name: "Rosa" }] }], ["none"])).toEqual({
      content: "la rosa",
      display: "la rosa",
      ignored: ["rosa"],
    });
  });
});

describe("candidateLabel", () => {
  it("aggiunge l'id solo ai candidati con lo stesso nome", () => {
    expect(candidateLabel(anna, anna.candidates[0])).toBe("Anna Bianchi");
    const twins = { text: "Giulia", candidates: [{ id: 8, name: "Giulia Ferrari" }, { id: 9, name: "Giulia Ferrari" }] };
    expect(candidateLabel(twins, twins.candidates[1])).toBe("Giulia Ferrari (id 9)");
  });
});
