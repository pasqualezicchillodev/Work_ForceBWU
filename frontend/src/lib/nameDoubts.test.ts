import { describe, expect, it } from "vitest";
import {
  ChatMsg,
  candidateLabel,
  dropAt,
  editedInput,
  replaceDoubtful,
  resolveDoubts,
  saveMasked,
  toRequest,
} from "./nameDoubts";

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

const u = (content: string, extra: Partial<ChatMsg> = {}): ChatMsg => ({ role: "user", content, ...extra });
const a = (content: string): ChatMsg => ({ role: "assistant", content });

describe("toRequest", () => {
  it("manda le parole ignorate con il loro messaggio soltanto", () => {
    expect(toRequest([u("Rosa lavora?"), a("sì"), u("la rosa", { ignored: ["rosa"], display: "la rosa" })])).toEqual([
      { role: "user", content: "Rosa lavora?", ignored_words: [] },
      { role: "assistant", content: "sì", ignored_words: [] },
      { role: "user", content: "la rosa", ignored_words: ["rosa"] },
    ]);
  });

  it("esclude i messaggi con visibility 'ui' e include quelli con visibility 'backend'", () => {
    expect(
      toRequest([
        u("metti ferie"),
        a("Conferma."),
        { role: "assistant", content: "✅ Eseguito", visibility: "ui" },
        u("Esito: CONFERMATA", { visibility: "backend" }),
      ]),
    ).toEqual([
      { role: "user", content: "metti ferie", ignored_words: [] },
      { role: "assistant", content: "Conferma.", ignored_words: [] },
      { role: "user", content: "Esito: CONFERMATA", ignored_words: [] },
    ]);
  });
});

describe("replaceDoubtful", () => {
  it("toglie il messaggio dubbio dalla sua posizione e mette in fondo quello risolto", () => {
    // l'esito di una conferma arrivato durante il dubbio resta, non viene sostituito
    const before = [u("ciao"), a("ok"), u("turni di Anna"), a("Fatto: assenza creata")];
    expect(replaceDoubtful(before, 2, u("turni di [OP_5]", { display: "turni di Anna Neri" }))).toEqual([
      u("ciao"),
      a("ok"),
      a("Fatto: assenza creata"),
      u("turni di [OP_5]", { display: "turni di Anna Neri" }),
    ]);
  });
});

describe("dropAt", () => {
  it("toglie solo il messaggio indicato", () => {
    expect(dropAt([u("a"), u("b"), a("c")], 1)).toEqual([u("a"), a("c")]);
  });
});

describe("saveMasked", () => {
  it("salva il testo mascherato e tiene a schermo quello scritto", () => {
    expect(saveMasked([u("ferie a Mario Rossi"), a("ok")], 0, "ferie a [OP_1]")).toEqual([
      u("ferie a [OP_1]", { display: "ferie a Mario Rossi" }),
      a("ok"),
    ]);
  });

  it("non perde il testo a schermo di un messaggio già risolto", () => {
    expect(saveMasked([u("turni di [OP_5]", { display: "turni di Anna Neri" })], 0, "turni di [OP_5]")).toEqual([
      u("turni di [OP_5]", { display: "turni di Anna Neri" }),
    ]);
  });

  it("senza testo mascherato lascia tutto com'è", () => {
    const msgs = [u("ciao")];
    expect(saveMasked(msgs, 0, "")).toBe(msgs);
  });
});

describe("editedInput", () => {
  it("rimette il messaggio da modificare senza cancellare la bozza", () => {
    expect(editedInput("turni di Anna", "")).toBe("turni di Anna");
    expect(editedInput("turni di Anna", "e domani?")).toBe("turni di Anna e domani?");
  });
});
