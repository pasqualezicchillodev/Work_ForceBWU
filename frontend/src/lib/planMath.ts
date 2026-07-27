import type { Assignment, Coverage, Operator, Team } from "../api/client";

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

/** Hour-bucket staffed counts, skipping break_hour. Key = `${date}|${hour}`. */
export function plannedAt(assignments: Assignment[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const a of assignments) {
    for (let h = a.start_hour; h < a.end_hour; h++) {
      if (a.break_hour === h) continue;
      const key = `${a.date}|${h}`;
      out[key] = (out[key] ?? 0) + 1;
    }
  }
  return out;
}

/** Same as plannedAt but only operators whose skills include `skill` (default english). */
export function enAt(
  assignments: Assignment[],
  operators: Operator[],
  skill = "english",
): Record<string, number> {
  const skilled = new Set(
    operators.filter((o) => o.skills.includes(skill)).map((o) => o.id),
  );
  const out: Record<string, number> = {};
  for (const a of assignments) {
    if (!skilled.has(a.operator_id)) continue;
    for (let h = a.start_hour; h < a.end_hour; h++) {
      if (a.break_hour === h) continue;
      const key = `${a.date}|${h}`;
      out[key] = (out[key] ?? 0) + 1;
    }
  }
  return out;
}

export interface DayStat {
  date: string;
  required: number;
  missing: number;
  gapCells: number;
}

/** Per-day coverage totals from requirement rows vs planned hour buckets. */
export function dayStats(
  days: string[],
  coverage: Pick<Coverage, "date" | "hour" | "required" | "required_skill">[],
  planned: Record<string, number>,
  skilled: Record<string, number> = {},
): DayStat[] {
  const reqByKey = new Map<string, { required: number; required_skill: number }>();
  for (const c of coverage) {
    const key = `${c.date}|${c.hour}`;
    const cur = reqByKey.get(key) ?? { required: 0, required_skill: 0 };
    cur.required += c.required;
    cur.required_skill += c.required_skill;
    reqByKey.set(key, cur);
  }

  return days.map((date) => {
    let required = 0;
    let missing = 0;
    let gapCells = 0;
    for (const [key, r] of reqByKey) {
      if (!key.startsWith(`${date}|`)) continue;
      if (r.required <= 0 && r.required_skill <= 0) continue;
      const hour = Number(key.slice(date.length + 1));
      const pl = planned[`${date}|${hour}`] ?? 0;
      const en = skilled[`${date}|${hour}`] ?? 0;
      const miss = Math.max(0, r.required - pl);
      const missEn = Math.max(0, r.required_skill - en);
      required += r.required;
      missing += miss;
      if (miss > 0 || missEn > 0) gapCells++;
    }
    return { date, required, missing, gapCells };
  });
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
