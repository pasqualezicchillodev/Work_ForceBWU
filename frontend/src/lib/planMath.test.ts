import { describe, expect, it } from "vitest";
import type { Assignment, Team } from "../api/client";
import {
  datesOf,
  dayStats,
  plannedAt,
  serviceWindow,
  shiftGeometry,
  weekBands,
} from "./planMath";

describe("weekBands", () => {
  it("su 10 giorni da sabato → 3 bande con gridColumn corretti", () => {
    // 2026-06-06 = sabato → Sab Dom | Lun–Dom | Lun
    const dates = datesOf("2026-06-06", "2026-06-15");
    expect(dates).toHaveLength(10);
    const bands = weekBands(dates);
    expect(bands).toHaveLength(3);
    expect(bands[0].gridColumn).toBe("2 / span 2");
    expect(bands[1].gridColumn).toBe("4 / span 7");
    expect(bands[2].gridColumn).toBe("11 / span 1");
  });

  it("su esattamente 14 giorni lun–dom → 2 bande da 7 (fixture design)", () => {
    // 2026-06-08 = lunedì
    const dates = datesOf("2026-06-08", "2026-06-21");
    expect(dates).toHaveLength(14);
    const bands = weekBands(dates);
    expect(bands).toHaveLength(2);
    expect(bands[0].gridColumn).toBe("2 / span 7");
    expect(bands[1].gridColumn).toBe("9 / span 7");
    expect(bands[0].span).toBe(7);
    expect(bands[1].span).toBe(7);
  });
});

describe("serviceWindow", () => {
  it("unisce orari di più team", () => {
    const teams: Team[] = [
      {
        id: 1,
        name: "A",
        service_hours: {
          mon: [8, 18],
          tue: [8, 18],
          wed: null,
          thu: [8, 18],
          fri: [8, 18],
          sat: null,
          sun: null,
        },
      },
      {
        id: 2,
        name: "B",
        service_hours: {
          mon: [7, 21],
          tue: [7, 21],
          wed: [7, 21],
          thu: [7, 21],
          fri: [7, 21],
          sat: [9, 14],
          sun: null,
        },
      },
    ];
    expect(serviceWindow(teams)).toEqual({ h0: 7, h1: 21, span: 14 });
  });

  it("fallback 7..22 se nessun orario", () => {
    const teams: Team[] = [
      {
        id: 1,
        name: "Chiuso",
        service_hours: {
          mon: null,
          tue: null,
          wed: null,
          thu: null,
          fri: null,
          sat: null,
          sun: null,
        },
      },
    ];
    expect(serviceWindow(teams)).toEqual({ h0: 7, h1: 22, span: 15 });
  });
});

describe("shiftGeometry", () => {
  it("9→18 break 13, h0=7 span=15", () => {
    const g = shiftGeometry(
      { start_hour: 9, end_hour: 18, break_hour: 13 },
      7,
      15,
    );
    expect(g.left).toBeCloseTo(13.333, 2);
    expect(g.width).toBeCloseTo(60, 5);
    expect(g.breakLeft).toBeCloseTo(44.444, 2);
  });
});

describe("dayStats / plannedAt", () => {
  it("ora richiesta senza staff conta un gap; break_hour non conta come planned", () => {
    const assignments: Assignment[] = [
      {
        operator_id: 1,
        team_id: 1,
        date: "2026-06-08",
        start_hour: 9,
        end_hour: 18,
        break_hour: 13,
      },
    ];
    const planned = plannedAt(assignments);
    // 9–12, 14–17 staffed; 13 is break → not planned
    expect(planned["2026-06-08|12"]).toBe(1);
    expect(planned["2026-06-08|13"]).toBeUndefined();
    expect(planned["2026-06-08|14"]).toBe(1);

    const stats = dayStats(
      ["2026-06-08"],
      [
        { date: "2026-06-08", hour: 12, required: 1, required_skill: 0 },
        { date: "2026-06-08", hour: 13, required: 1, required_skill: 0 },
        { date: "2026-06-08", hour: 19, required: 2, required_skill: 0 },
      ],
      planned,
    );
    expect(stats[0].required).toBe(4);
    // hour 13: break → miss 1; hour 19: unstaffed → miss 2; hour 12 covered
    expect(stats[0].missing).toBe(3);
    // gap cells: 13 and 19
    expect(stats[0].gapCells).toBe(2);
  });
});
