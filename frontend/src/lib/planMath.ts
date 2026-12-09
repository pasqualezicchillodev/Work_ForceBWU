import type { Assignment, Coverage, Operator, PlanAlert, Team } from "../api/client";

export function datesOf(start: string, end: string): string[] {
  const out: string[] = [];
  const d = new Date(`${start}T00:00:00Z`);
  const last = new Date(`${end}T00:00:00Z`);
  while (d <= last) {
    out.push(d.toISOString().slice(0, 10));
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return out;
}

export function serviceWindow(teams: Team[]): { h0: number; h1: number; span: number } {
  let h0 = Infinity;
  let h1 = -Infinity;
  for (const t of teams) {
    for (const hours of Object.values(t.service_hours)) {
      if (!hours) continue;
      h0 = Math.min(h0, hours[0]);
      h1 = Math.max(h1, hours[1]);
    }
  }
  if (!Number.isFinite(h0) || !Number.isFinite(h1)) return { h0: 7, h1: 22, span: 15 };
  return { h0, h1, span: h1 - h0 };
}

/** Turni degli operatori con almeno un team del piano: gli altri il backend li scarta (load_solver_inputs). */
export function planAssignments(
  assignments: Assignment[],
  operators: Pick<Operator, "id" | "team_ids">[],
  planTeamIds: number[],
): Assignment[] {
  const inPlan = new Set(
    operators.filter((o) => o.team_ids.some((t) => planTeamIds.includes(t))).map((o) => o.id),
  );
  return assignments.filter((a) => inPlan.has(a.operator_id));
}

/** Hour-bucket staffed counts per team, skipping break_hour. Key = `${team_id}|${date}|${hour}`. */
export function plannedAt(assignments: Assignment[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const a of assignments) {
    for (let h = a.start_hour; h < a.end_hour; h++) {
      if (a.break_hour === h) continue;
      const key = `${a.team_id}|${a.date}|${h}`;
      out[key] = (out[key] ?? 0) + 1;
    }
  }
  return out;
}

/**
 * Same as plannedAt, counted once for every skill the operator has.
 * Key = `${team_id}|${date}|${hour}|${skill}`, so each coverage row reads its own skill.
 */
export function skilledAt(
  assignments: Assignment[],
  operators: Pick<Operator, "id" | "skills">[],
): Record<string, number> {
  const skillsOf = new Map(operators.map((o) => [o.id, o.skills]));
  const out: Record<string, number> = {};
  for (const a of assignments) {
    const skills = skillsOf.get(a.operator_id) ?? [];
    for (let h = a.start_hour; h < a.end_hour; h++) {
      if (a.break_hour === h) continue;
      for (const skill of skills) {
        const key = `${a.team_id}|${a.date}|${h}|${skill}`;
        out[key] = (out[key] ?? 0) + 1;
      }
    }
  }
  return out;
}

export type CoverageRow = Pick<
  Coverage,
  "team_id" | "date" | "hour" | "required" | "required_skill" | "skill"
>;

/** Shortfall of one coverage row, as the backend computes it: only its team, only its skill. */
function rowGap(
  c: CoverageRow,
  planned: Record<string, number>,
  skilled: Record<string, number>,
): { missing: number; missingSkill: number } {
  const key = `${c.team_id}|${c.date}|${c.hour}`;
  return {
    missing: Math.max(0, c.required - (planned[key] ?? 0)),
    missingSkill: Math.max(0, c.required_skill - (skilled[`${key}|${c.skill}`] ?? 0)),
  };
}

/** Heads required and covered at one date/hour: a team's surplus never fills another team's shortfall. */
export function hourCoverage(
  coverage: CoverageRow[],
  planned: Record<string, number>,
  date: string,
  hour: number,
): { required: number; covered: number } {
  let required = 0;
  let missing = 0;
  for (const c of coverage) {
    if (c.date !== date || c.hour !== hour) continue;
    required += c.required;
    missing += rowGap(c, planned, {}).missing;
  }
  return { required, covered: required - missing };
}

export interface DayStat {
  date: string;
  required: number;
  missing: number;
  gapCells: number;
}

/** Per-day coverage totals from requirement rows (one per team/date/hour) vs planned hour buckets. */
export function dayStats(
  days: string[],
  coverage: CoverageRow[],
  planned: Record<string, number>,
  skilled: Record<string, number>,
): DayStat[] {
  const byDate = new Map<string, DayStat>(
    days.map((date) => [date, { date, required: 0, missing: 0, gapCells: 0 }]),
  );
  for (const c of coverage) {
    const stat = byDate.get(c.date);
    if (!stat) continue;
    if (c.required <= 0 && c.required_skill <= 0) continue;
    const { missing, missingSkill } = rowGap(c, planned, skilled);
    stat.required += c.required;
    stat.missing += missing;
    if (missing > 0 || missingSkill > 0) stat.gapCells++;
  }
  return days.map((date) => byDate.get(date)!);
}

export interface WeekBand {
  gridColumn: string;
  label: string;
  range: string;
  coverage: number;
  gaps: number;
  hours: number;
  /** 1-based day column start (column 1 = operator sticky). */
  startCol: number;
  span: number;
  week: number;
  year: number;
}

function isoWeek(iso: string): { week: number; year: number } {
  const d = new Date(`${iso}T00:00:00Z`);
  // Thursday of this week determines ISO week-year
  const day = (d.getUTCDay() + 6) % 7; // Mon=0
  d.setUTCDate(d.getUTCDate() - day + 3);
  const year = d.getUTCFullYear();
  const jan4 = new Date(Date.UTC(year, 0, 4));
  const jan4Day = (jan4.getUTCDay() + 6) % 7;
  const week1Mon = new Date(jan4);
  week1Mon.setUTCDate(jan4.getUTCDate() - jan4Day);
  const week = 1 + Math.round((d.getTime() - week1Mon.getTime()) / 604800000);
  return { week, year };
}

const MONTH_SHORT = ["gen", "feb", "mar", "apr", "mag", "giu",
  "lug", "ago", "set", "ott", "nov", "dic"];

/** ISO-week groups over `dates`. Partial leading/trailing weeks get shorter spans. */
export function weekBands(
  dates: string[],
  stats: DayStat[] = [],
  assignmentHoursByDate: Record<string, number> = {},
): WeekBand[] {
  if (dates.length === 0) return [];
  const byKey = new Map(stats.map((s) => [s.date, s]));
  const groups: { week: number; year: number; dates: string[]; startIdx: number }[] = [];

  for (let i = 0; i < dates.length; i++) {
    const { week, year } = isoWeek(dates[i]);
    const last = groups[groups.length - 1];
    if (last && last.week === week && last.year === year) last.dates.push(dates[i]);
    else groups.push({ week, year, dates: [dates[i]], startIdx: i });
  }

  return groups.map((g) => {
    const startCol = 2 + g.startIdx;
    const span = g.dates.length;
    let required = 0;
    let missing = 0;
    let gaps = 0;
    let hours = 0;
    for (const d of g.dates) {
      const s = byKey.get(d);
      if (s) {
        required += s.required;
        missing += s.missing;
        gaps += s.gapCells;
      }
      hours += assignmentHoursByDate[d] ?? 0;
    }
    const coverage = required ? Math.round(((required - missing) / required) * 100) : 100;
    const d0 = g.dates[0];
    const d1 = g.dates[g.dates.length - 1];
    const [, m0, day0] = d0.split("-");
    const [, m1, day1] = d1.split("-");
    const range =
      m0 === m1
        ? `${Number(day0)}–${Number(day1)} ${MONTH_SHORT[Number(m0) - 1]}`
        : `${Number(day0)} ${MONTH_SHORT[Number(m0) - 1]}–${Number(day1)} ${MONTH_SHORT[Number(m1) - 1]}`;
    return {
      gridColumn: `${startCol} / span ${span}`,
      label: `Settimana ${g.week}`,
      range,
      coverage,
      gaps,
      hours,
      startCol,
      span,
      week: g.week,
      year: g.year,
    };
  });
}

export function shiftGeometry(
  a: Pick<Assignment, "start_hour" | "end_hour" | "break_hour">,
  h0: number,
  span: number,
): { left: number; width: number; breakLeft: number | null } {
  const left = ((a.start_hour - h0) / span) * 100;
  const width = ((a.end_hour - a.start_hour) / span) * 100;
  const breakLeft =
    a.break_hour != null
      ? ((a.break_hour - a.start_hour) / (a.end_hour - a.start_hour)) * 100
      : null;
  return { left, width, breakLeft };
}

export function assignmentHours(a: Pick<Assignment, "start_hour" | "end_hour" | "break_hour">): number {
  return a.end_hour - a.start_hour - (a.break_hour != null ? 1 : 0);
}

/** Mon=0 … Sun=6 for an ISO date string. */
export function dowIndex(iso: string): number {
  return (new Date(`${iso}T00:00:00Z`).getUTCDay() + 6) % 7;
}

const DOW_KEYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;

export function isClosedDay(team: Team | undefined, iso: string): boolean {
  if (!team) return false;
  const key = DOW_KEYS[dowIndex(iso)];
  return team.service_hours[key] == null;
}

/**
 * Avvisi soft del piano (KPI "soft"). soft_report ha sempre tutte le misure, anche a 0:
 * contano solo quelle sopra 0, e solo per i piani vecchi senza avvisi soft salvati.
 */
export function softCount(
  alerts: PlanAlert[],
  softReport: Record<string, number> | null | undefined,
): number {
  const softs = alerts.filter((a) => a.type === "SOFT_VIOLATION").length;
  return softs || Object.values(softReport ?? {}).filter((v) => v > 0).length;
}
