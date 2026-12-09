import { describe, expect, it } from "vitest";
import { parseHours } from "./serviceHours";

const week = (over: Record<string, string>) => ({
  mon: "", tue: "", wed: "", thu: "", fri: "", sat: "", sun: "", ...over,
});

describe("parseHours", () => {
  it("legge apertura-chiusura e lascia chiusi i giorni vuoti", () => {
    expect(parseHours(week({ mon: "9-18", tue: " 0 - 24 " }))).toEqual({
      hours: { mon: [9, 18], tue: [0, 24], wed: null, thu: null, fri: null, sat: null, sun: null },
    });
  });

  it("segnala il testo non riconosciuto invece di chiudere il giorno", () => {
    expect(parseHours(week({ mon: "9:00-18:00" })).error).toMatch(/^Lun:/);
  });

  it("segnala chiusura oltre le 24 o prima dell'apertura", () => {
    expect(parseHours(week({ tue: "9-30" })).error).toMatch(/^Mar:/);
    expect(parseHours(week({ wed: "18-9" })).error).toMatch(/^Mer:/);
    expect(parseHours(week({ thu: "9-9" })).error).toMatch(/^Gio:/);
  });
});
