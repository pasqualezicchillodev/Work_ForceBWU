import { describe, expect, it } from "vitest";
import type { Assignment, PlanAlert, Team } from "../api/client";
import {
  datesOf,
  dayStats,
  hourCoverage,
  planAssignments,
  plannedAt,
  serviceWindow,
  shiftGeometry,
  skilledAt,
  softCount,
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
    expect(planned["1|2026-06-08|12"]).toBe(1);
    expect(planned["1|2026-06-08|13"]).toBeUndefined();
    expect(planned["1|2026-06-08|14"]).toBe(1);

    const stats = dayStats(
      ["2026-06-08"],
      [
        { team_id: 1, date: "2026-06-08", hour: 12, required: 1, required_skill: 0, skill: "english" },
        { team_id: 1, date: "2026-06-08", hour: 13, required: 1, required_skill: 0, skill: "english" },
        { team_id: 1, date: "2026-06-08", hour: 19, required: 2, required_skill: 0, skill: "english" },
      ],
      planned,
      {},
    );
    expect(stats[0].required).toBe(4);
    // hour 13: break → miss 1; hour 19: unstaffed → miss 2; hour 12 covered
    expect(stats[0].missing).toBe(3);
    // gap cells: 13 and 19
    expect(stats[0].gapCells).toBe(2);
  });
});

describe("dayStats con più team e skill per riga", () => {
  const shift = (operator_id: number, team_id: number): Assignment => ({
    operator_id,
    team_id,
    date: "2026-06-08",
    start_hour: 9,
    end_hour: 10,
    break_hour: null,
  });
  const row = (team_id: number, required: number, required_skill = 0, skill = "english") => ({
    team_id,
    date: "2026-06-08",
    hour: 9,
    required,
    required_skill,
    skill,
  });

  it("gli operatori del team B non coprono il fabbisogno del team A", () => {
    const assignments = [shift(1, 2), shift(2, 2)];
    const stats = dayStats(
      ["2026-06-08"],
      [row(1, 2), row(2, 0)],
      plannedAt(assignments),
      skilledAt(assignments, []),
    );
    expect(stats[0].required).toBe(2);
    expect(stats[0].missing).toBe(2);
    expect(stats[0].gapCells).toBe(1);
    // heatmap cell: 0 of 2 covered, not 2/2
    expect(hourCoverage([row(1, 2), row(2, 0)], plannedAt(assignments), "2026-06-08", 9)).toEqual({
      required: 2,
      covered: 0,
    });
  });

  it("la skill richiesta è quella della riga, non sempre english", () => {
    const operators = [
      { id: 1, skills: ["english"] },
      { id: 2, skills: ["spanish"] },
    ];
    const coverage = [row(1, 1, 1, "spanish")];
    const onlyEnglish = [shift(1, 1)];
    expect(
      dayStats(["2026-06-08"], coverage, plannedAt(onlyEnglish), skilledAt(onlyEnglish, operators))[0]
        .gapCells,
    ).toBe(1);
    const spanish = [shift(2, 1)];
    expect(
      dayStats(["2026-06-08"], coverage, plannedAt(spanish), skilledAt(spanish, operators))[0]
        .gapCells,
    ).toBe(0);
  });
});

describe("planAssignments", () => {
  it("un operatore senza team del piano non copre il fabbisogno (come /validate)", () => {
    const assignments: Assignment[] = [
      { operator_id: 1, team_id: 1, date: "2026-06-08", start_hour: 9, end_hour: 10, break_hour: null },
    ];
    const row = { team_id: 1, date: "2026-06-08", hour: 9, required: 1, required_skill: 0, skill: "english" };
    const missing = (operators: { id: number; team_ids: number[] }[]) =>
      dayStats(
        ["2026-06-08"],
        [row],
        plannedAt(planAssignments(assignments, operators, [1])),
        {},
      )[0].missing;
    expect(missing([{ id: 1, team_ids: [1] }])).toBe(0);
    expect(missing([{ id: 1, team_ids: [] }])).toBe(1);
  });
});

describe("softCount", () => {
  const softReport = { weekend_spread: 0, evening_spread: 0, week_homogeneity_excess: 0 };

  it("nessun avviso soft e soft_report tutto a 0 → 0", () => {
    expect(softCount([], softReport)).toBe(0);
  });

  it("conta gli avvisi soft, non i buchi", () => {
    const alerts: PlanAlert[] = [
      { type: "SOFT_VIOLATION", kind: "weekend_fairness", spread: 2 },
      { type: "COVERAGE_GAP", team_id: 1, date: "2026-08-03", hour: 9, missing: 1,
        missing_skill: 0, skill: "english", reasons: [] },
    ];
    expect(softCount(alerts, { ...softReport, weekend_spread: 2 })).toBe(1);
  });

  it("piano vecchio senza avvisi soft salvati: le misure sopra 0 del soft_report", () => {
    expect(softCount([], { ...softReport, evening_spread: 3, week_homogeneity_excess: 1 })).toBe(2);
  });
});
