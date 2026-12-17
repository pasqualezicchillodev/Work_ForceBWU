import { afterEach, describe, expect, it, vi } from "vitest";
import { formatDate, formatDayMonth, dowShort } from "./format";
import { detectLang, getLang, initLang, setLang, t, tn } from "./i18n";
import { operatorDeleteWarning } from "./deleteWarning";

afterEach(() => {
  vi.unstubAllGlobals();
  setLang("it");
});

function browser(language: string, stored: string | null = null) {
  vi.stubGlobal("navigator", { language });
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => (k === "lang" ? stored : null),
    setItem: vi.fn(),
  });
  initLang();
  return getLang();
}

describe("lingua iniziale", () => {
  it("segue navigator.language: en* inglese, il resto italiano", () => {
    expect(browser("en-GB")).toBe("en");
    expect(browser("EN")).toBe("en");
    expect(browser("it-IT")).toBe("it");
    expect(browser("fr-FR")).toBe("it");
  });

  it("la scelta salvata in localStorage vince sul browser", () => {
    expect(browser("en-US", "it")).toBe("it");
    expect(browser("it-IT", "en")).toBe("en");
  });

  it("ignora un valore salvato non valido", () => {
    expect(detectLang("de", "en-US")).toBe("en");
    expect(detectLang(null, undefined)).toBe("it");
  });

  it("setLang salva la scelta", () => {
    const setItem = vi.fn();
    vi.stubGlobal("localStorage", { getItem: () => null, setItem });
    setLang("en");
    expect(setItem).toHaveBeenCalledWith("lang", "en");
    expect(getLang()).toBe("en");
  });
});

describe("testi e formati in inglese", () => {
  it("traduce, sostituisce i parametri e mette il nome dell'assistente", () => {
    setLang("en");
    expect(t("common.cancel")).toBe("Cancel");
    expect(t("alerts.explain")).toBe("Explain with Frenk");
    expect(operatorDeleteWarning()).toContain("This cannot be undone.");
  });

  it("sceglie il plurale", () => {
    setLang("en");
    expect(tn("count.operator", 1)).toBe("1 operator");
    expect(tn("count.operator", 3)).toBe("3 operators");
  });

  it("date in AAAA-MM-GG, mesi e giorni in inglese", () => {
    setLang("en");
    expect(formatDate("2026-08-03")).toBe("2026-08-03");
    expect(formatDayMonth("2026-07-23")).toBe("Jul 23");
    expect(dowShort("2026-08-03")).toBe("Mon");
  });
});
