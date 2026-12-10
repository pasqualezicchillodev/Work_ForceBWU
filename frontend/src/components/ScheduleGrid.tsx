import { useEffect, useRef, useState } from "react";
import {
  Absence,
  api,
  Assignment,
  Coverage,
  Operator,
  PlanDetail,
  Team,
  ValidationResult,
} from "../api/client";
import { Alert, Badge, Button, Input, Popover, Select } from "./ui";
import { dowShort, formatDate, formatMonthYear, initials } from "../lib/format";
import { Key, tn, useT } from "../lib/i18n";
import {
  assignmentHours,
  datesOf,
  dayStats,
  dowIndex,
  isClosedDay,
  planAssignments,
  plannedAt,
  serviceWindow,
  shiftGeometry,
  skilledAt,
  weekBands,
} from "../lib/planMath";
import { shiftFromDraft } from "../lib/shiftDraft";

const TEAM_TINTS = [
  "bg-brand-600",
  "bg-info-700",
  "bg-success-700",
  "bg-brand-800",
  "bg-warning-700",
];

const ABS_CHIP: Record<string, { code: Key; className: string }> = {
  vacation: { code: "abs.code.vacation", className: "bg-brand-100 text-brand-800" },
  permit: { code: "abs.code.permit", className: "bg-warning-100 text-warning-800" },
  sick: { code: "abs.code.sick", className: "bg-danger-100 text-danger-800" },
};

const DOW_KEYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;

function bandClass(start: number): string {
  if (start < 10) return "bg-brand-600 text-white";
  if (start < 13) return "bg-brand-300 text-brand-900";
  return "bg-brand-900 text-white";
}

interface Props {
  detail: PlanDetail;
  teams: Team[];
  operators: Operator[];
  coverage: Coverage[];
  absences: Absence[];
  onChanged: () => void;
  onDirtyChange?: (dirty: boolean) => void;
  saveRef?: React.MutableRefObject<(() => Promise<void>) | null>;
}

export default function ScheduleGrid({
  detail,
  teams,
  operators,
  coverage,
  absences,
  onChanged,
  onDirtyChange,
  saveRef,
}: Props) {
  const t = useT();
  const [assignments, setAssignments] = useState<Assignment[]>(detail.assignments);
  const [editing, setEditing] = useState<{
    opId: number;
    date: string;
    x: number;
    y: number;
  } | null>(null);
  const [draft, setDraft] = useState({
    team_id: 0,
    start_hour: 9,
    duration: 8,
  });
  const [validation, setValidation] = useState<ValidationResult | null>(null);
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [drag, setDrag] = useState<{ opId: number; date: string } | null>(null);
  const [hover, setHover] = useState<string | null>(null);
  const [focusCell, setFocusCell] = useState<{ row: number; col: number } | null>(null);
  const [legendOpen, setLegendOpen] = useState<{ x: number; y: number } | null>(null);
  /** Index into `bands`: only this week's columns are rendered at a time. */
  const [weekIdx, setWeekIdx] = useState(0);
  const gridRef = useRef<HTMLDivElement>(null);
  const wheelLock = useRef(false);

  useEffect(() => {
    setAssignments(detail.assignments);
    setDirty(false);
    setEditing(null);
    setValidation(null);
    setError(null);
    setFocusCell(null);
    setWeekIdx(0);
  }, [detail]);

  useEffect(() => {
    onDirtyChange?.(dirty);
  }, [dirty, onDirtyChange]);

  const planTeams = teams.filter((t) => detail.plan.team_ids.includes(t.id));
  const { h0, span } = serviceWindow(planTeams);
  const dates = datesOf(detail.plan.start_date, detail.plan.end_date);
  const planOps = operators.filter((o) =>
    o.team_ids.some((t) => detail.plan.team_ids.includes(t)),
  );
  const primaryTeam = planTeams[0];
  const multiTeam = detail.plan.team_ids.length > 1;

  const counted = planAssignments(assignments, operators, detail.plan.team_ids);
  const planned = plannedAt(counted);
  const stats = dayStats(dates, coverage, planned, skilledAt(counted, operators));
  const hoursByDate: Record<string, number> = {};
  for (const a of assignments) {
    hoursByDate[a.date] = (hoursByDate[a.date] ?? 0) + assignmentHours(a);
  }
  const bands = weekBands(dates, stats, hoursByDate);

  // Only one ISO week is rendered at a time: prev/next buttons and a wheel
  // gesture move `weekIdx`, everything else below slices `dates`/`stats` to
  // that band's range so the grid never squeezes multiple weeks to fit.
  const activeIdx = Math.min(weekIdx, Math.max(0, bands.length - 1));
  const activeBand = bands[activeIdx];
  const weekStartIdx = activeBand ? activeBand.startCol - 2 : 0;
  const weekDates = activeBand
    ? dates.slice(weekStartIdx, weekStartIdx + activeBand.span)
    : dates;
  const weekStats = activeBand
    ? stats.slice(weekStartIdx, weekStartIdx + activeBand.span)
    : stats;
  const canPrevWeek = activeIdx > 0;
  const canNextWeek = activeIdx < bands.length - 1;
  const goToWeek = (idx: number) => setWeekIdx(Math.max(0, Math.min(bands.length - 1, idx)));

  const teamName = (id: number) => teams.find((t) => t.id === id)?.name ?? id;
  const teamTint = (id: number) =>
    TEAM_TINTS[detail.plan.team_ids.indexOf(id) % TEAM_TINTS.length];
  const cellOf = (opId: number, date: string) =>
    assignments.find((a) => a.operator_id === opId && a.date === date);
  const absenceOf = (opId: number, date: string) =>
    absences.find(
      (a) => a.operator_id === opId && a.start_date <= date && date <= a.end_date,
    );

  const presets = (() => {
    const daily = 8;
    const early = h0;
    const late = Math.max(h0, h0 + span - daily - 1);
    const mid = Math.round((early + late) / 2);
    return [
      { name: t("grid.morning"), s: early, d: daily },
      { name: t("grid.midday"), s: mid, d: daily },
      { name: t("grid.evening"), s: late, d: daily },
    ];
  })();

  const errors = validation?.violations.filter((v) => v.severity !== "warning") ?? [];
  const warnings = validation?.violations.filter((v) => v.severity === "warning") ?? [];

  const markDirty = (next: Assignment[]) => {
    setAssignments(next);
    setDirty(true);
  };

  /**
   * Roving tabindex over the operator × day matrix: exactly one cell is in the
   * tab order, arrows move within the grid. `null` means "never focused yet",
   * in which case the first cell carries tabIndex 0.
   */
  const focusAt = (row: number, col: number) => {
    const r = Math.max(0, Math.min(planOps.length - 1, row));
    const c = Math.max(0, Math.min(weekDates.length - 1, col));
    setFocusCell({ row: r, col: c });
    const el = gridRef.current?.querySelector<HTMLElement>(`[data-cell="${r}:${c}"]`);
    el?.focus();
    el?.scrollIntoView({ block: "nearest", inline: "nearest" });
  };

  const onCellKeyDown = (
    ev: React.KeyboardEvent<HTMLDivElement>,
    row: number,
    col: number,
    opId: number,
    date: string,
  ) => {
    const keys: Record<string, [number, number]> = {
      ArrowRight: [row, col + 1],
      ArrowLeft: [row, col - 1],
      ArrowDown: [row + 1, col],
      ArrowUp: [row - 1, col],
      Home: [row, 0],
      End: [row, weekDates.length - 1],
      PageUp: [0, col],
      PageDown: [planOps.length - 1, col],
    };
    const target = keys[ev.key];
    if (target) {
      ev.preventDefault();
      focusAt(target[0], target[1]);
      return;
    }
    if (ev.key === "Enter" || ev.key === " ") {
      ev.preventDefault();
      openEditor(ev.currentTarget, opId, date);
      return;
    }
    if (ev.key === "Delete" || ev.key === "Backspace") {
      if (!cellOf(opId, date)) return;
      ev.preventDefault();
      markDirty(
        assignments.filter((a) => !(a.operator_id === opId && a.date === date)),
      );
    }
  };

  const closeEditor = () => {
    setEditing(null);
    if (focusCell) focusAt(focusCell.row, focusCell.col);
  };

  /** Anchors the editor to a cell element, whichever way it was reached. */
  const openEditor = (anchor: HTMLElement, opId: number, date: string) => {
    if (isClosedDay(primaryTeam, date) && !multiTeam) return;
    const cur = cellOf(opId, date);
    const op = planOps.find((o) => o.id === opId);
    const r = anchor.getBoundingClientRect();
    setFocusCell({
      row: planOps.findIndex((o) => o.id === opId),
      col: weekDates.indexOf(date),
    });
    setDraft(
      cur
        ? {
            team_id: cur.team_id,
            start_hour: cur.start_hour,
            duration:
              cur.end_hour - cur.start_hour - (cur.break_hour != null ? 1 : 0),
          }
        : {
            team_id: detail.plan.team_ids[0],
            start_hour: h0,
            duration: op?.daily_hours ?? 8,
          },
    );
    setEditing({
      opId,
      date,
      x: Math.min(Math.max(8, r.left + r.width / 2 - 134), window.innerWidth - 276),
      y: Math.min(r.bottom + 6, window.innerHeight - 280),
    });
  };

  const applyDraft = (remove: boolean, start = draft.start_hour, duration = draft.duration) => {
    if (!editing) return;
    const rest = assignments.filter(
      (a) => !(a.operator_id === editing.opId && a.date === editing.date),
    );
    if (remove) {
      markDirty(rest);
      closeEditor();
      return;
    }
    markDirty([
      ...rest,
      {
        operator_id: editing.opId,
        team_id: draft.team_id,
        date: editing.date,
        ...shiftFromDraft(start, duration, cellOf(editing.opId, editing.date)),
      },
    ]);
    closeEditor();
  };

  const save = async () => {
    setError(null);
    const body = assignments.map(
      ({ operator_id, team_id, date, start_hour, end_hour, break_hour }) => ({
        operator_id,
        team_id,
        date,
        start_hour,
        end_hour,
        break_hour: break_hour ?? null,
      }),
    );
    try {
      const res = await api<ValidationResult>(`/plans/${detail.plan.id}/assignments`, {
        method: "PUT",
        body: JSON.stringify(body),
      });
      setValidation(res);
      setDirty(false);
      onChanged();
    } catch (e) {
      setError((e as Error).message);
      // The alert above tells the user what happened; rethrowing lets the page
      // know the edits are still unsaved so it doesn't navigate away from them.
      throw e;
    }
  };

  useEffect(() => {
    if (saveRef) saveRef.current = save;
  });

  const move = (toOp: number, toDate: string) => {
    if (!drag) return;
    const from = cellOf(drag.opId, drag.date);
    if (!from) {
      setDrag(null);
      setHover(null);
      return;
    }
    const rest = assignments.filter(
      (a) => !(a.operator_id === drag.opId && a.date === drag.date),
    );
    // Drop replaces any existing assignment on the target cell
    const cleared = rest.filter(
      (a) => !(a.operator_id === toOp && a.date === toDate),
    );
    markDirty([
      ...cleared,
      { ...from, operator_id: toOp, date: toDate },
    ]);
    setDrag(null);
    setHover(null);
  };

  const DAY_MIN = 56;
  const weekLen = weekDates.length || 7;
  const minWidth = 200 + weekLen * DAY_MIN;
  const cols = `200px repeat(${weekLen}, minmax(${DAY_MIN}px, 1fr))`;

  /** Two-finger horizontal swipe / shift-scroll changes week. Ignored while
   * the week itself overflows (narrow viewport): native scroll wins there so
   * it doesn't fight the user trying to see the rest of the current week. */
  const onGridWheel = (ev: React.WheelEvent<HTMLDivElement>) => {
    const el = gridRef.current;
    if (!el || el.scrollWidth > el.clientWidth + 1) return;
    if (Math.abs(ev.deltaX) <= Math.abs(ev.deltaY) || Math.abs(ev.deltaX) < 24) return;
    ev.preventDefault();
    if (wheelLock.current) return;
    wheelLock.current = true;
    goToWeek(activeIdx + (ev.deltaX > 0 ? 1 : -1));
    setTimeout(() => {
      wheelLock.current = false;
    }, 380);
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      {error && (
        <Alert tone="danger" className="shrink-0 text-xs">
          {error}
        </Alert>
      )}

      {/* The only scroll container on the page: the grid keeps its own headers
          pinned instead of letting the page carry them out of view.
          z-index scale — 0 cells · 10 operator column · 20 header/footer rows ·
          30 the corners that are both. Popover sits above all of it at 40/50. */}
      <div className="relative min-h-0 flex-1">
        <button
          type="button"
          onClick={(ev) => {
            const r = ev.currentTarget.getBoundingClientRect();
            setLegendOpen({ x: Math.min(r.left, window.innerWidth - 240), y: r.bottom + 6 });
          }}
          aria-label={t("grid.legendLabel")}
          aria-expanded={legendOpen != null}
          className="absolute right-2 top-2 z-40 flex h-6 w-6 items-center justify-center rounded-full
            border border-neutral-200 bg-surface text-[11px] font-semibold text-neutral-500 shadow-card
            transition-colors hover:bg-neutral-50 hover:text-neutral-700
            focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600"
        >
          ?
        </button>
        <div
          ref={gridRef}
          data-grid-scroll
          onWheel={onGridWheel}
          className="h-full overflow-auto rounded-xl border border-neutral-200 bg-surface shadow-card"
        >
        <div style={{ minWidth }} className="text-xs" role="grid"
          aria-label={t("grid.label")}
          aria-rowcount={planOps.length}
          aria-colcount={weekDates.length}>
          {/* Week bands + day header, pinned together so the second row never
              needs a hand-computed top offset. */}
          <div className="sticky top-0 z-20">
            <div
              className="grid border-b border-brand-200 bg-brand-50"
              style={{ gridTemplateColumns: cols }}
            >
              <div className="sticky left-0 z-30 flex items-center justify-center gap-1 border-r border-neutral-200 bg-brand-50 px-2 py-1.5">
                <button
                  type="button"
                  onClick={() => goToWeek(activeIdx - 1)}
                  disabled={!canPrevWeek}
                  aria-label={t("grid.prevWeek")}
                  className="flex h-6 w-6 items-center justify-center rounded-full border
                    border-brand-200 bg-surface text-sm font-semibold text-brand-800
                    transition-colors hover:bg-brand-100 focus-visible:outline-none
                    focus-visible:ring-2 focus-visible:ring-brand-600
                    disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-surface"
                >
                  ‹
                </button>
                <button
                  type="button"
                  onClick={() => goToWeek(activeIdx + 1)}
                  disabled={!canNextWeek}
                  aria-label={t("grid.nextWeek")}
                  className="flex h-6 w-6 items-center justify-center rounded-full border
                    border-brand-200 bg-surface text-sm font-semibold text-brand-800
                    transition-colors hover:bg-brand-100 focus-visible:outline-none
                    focus-visible:ring-2 focus-visible:ring-brand-600
                    disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-surface"
                >
                  ›
                </button>
              </div>
              {activeBand && (
                <div
                  className="border-l-2 border-brand-200 bg-brand-50 px-2 py-1.5"
                  style={{ gridColumn: `2 / span ${weekLen}` }}
                >
                  <div className="font-semibold text-brand-800">{activeBand.label}</div>
                  <div className="text-[10px] text-neutral-600">
                    {activeBand.range} · {activeBand.coverage}% · {activeBand.gaps}{" "}
                    {tn("vitals.gap", activeBand.gaps)} ·{" "}
                    {activeBand.hours}h
                  </div>
                </div>
              )}
            </div>

            <div
              className="grid border-b border-neutral-200"
              style={{ gridTemplateColumns: cols }}
              role="row"
            >
              <div className="sticky left-0 z-30 border-r border-neutral-200 bg-surface px-3 py-2 font-medium text-neutral-600">
                {t("absences.operator")}
              </div>
              {weekDates.map((d) => {
                const weekend = dowIndex(d) >= 5;
                const weekStart = dowIndex(d) === 0;
                return (
                  <div
                    key={d}
                    role="columnheader"
                    className={`px-1 py-1.5 text-center ${
                      weekend ? "bg-neutral-100" : "bg-surface"
                    } ${weekStart ? "border-l-2 border-brand-200" : "border-l border-neutral-100"}`}
                  >
                    <div className="text-[10px] uppercase text-neutral-600">
                      {dowShort(d)}
                    </div>
                    <div
                      className={`text-sm font-semibold ${
                        weekend ? "text-neutral-600" : "text-neutral-800"
                      }`}
                    >
                      {Number(d.slice(8))}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Operator rows */}
          {planOps.map((op, row) => {
            const hasEn = op.skills.some((s) => s.toLowerCase() === "english");

            return (
              <div
                key={op.id}
                role="row"
                className="grid border-b border-neutral-100"
                style={{ gridTemplateColumns: cols, minHeight: 32 }}
              >
                <div
                  role="rowheader"
                  className="sticky left-0 z-10 flex items-center gap-2 border-r border-neutral-200 bg-surface px-2 py-1"
                >
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-brand-100 text-[10px] font-semibold text-brand-800">
                    {initials(op.name)}
                  </span>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1 truncate font-medium text-neutral-800">
                      <span className="truncate">{op.name}</span>
                      {hasEn && (
                        <Badge tone="brand" className="rounded px-1 py-0 text-[9px]">
                          EN
                        </Badge>
                      )}
                    </div>
                    <div className="text-[10px] tabular-nums text-neutral-600">
                      {t("grid.perWeek", { n: op.weekly_hours })}
                    </div>
                  </div>
                </div>
                {weekDates.map((d, col) => {
                  const a = cellOf(op.id, d);
                  const ab = absenceOf(op.id, d);
                  const closed =
                    !multiTeam && isClosedDay(primaryTeam, d);
                  // multi-team: closed if ALL plan teams closed that day
                  const allClosed =
                    multiTeam &&
                    planTeams.every((t) => t.service_hours[DOW_KEYS[dowIndex(d)]] == null);
                  const isClosed = closed || allClosed;
                  const key = `${op.id}|${d}`;
                  const isHover = hover === key;
                  const weekStart = dowIndex(d) === 0;
                  const weekend = dowIndex(d) >= 5;
                  const chip = ab ? ABS_CHIP[ab.type] : null;
                  const isTabStop = focusCell
                    ? focusCell.row === row && focusCell.col === col
                    : row === 0 && col === 0;
                  const state = a
                    ? t("grid.stateShift", { start: a.start_hour, end: a.end_hour })
                    : chip
                      ? t("grid.stateAbsence", { code: t(chip.code) })
                      : isClosed
                        ? t("grid.stateClosed")
                        : t("grid.stateNone");

                  return (
                    <div
                      key={d}
                      role="gridcell"
                      data-cell={`${row}:${col}`}
                      tabIndex={isTabStop ? 0 : -1}
                      aria-label={`${op.name}, ${formatDate(d)}, ${state}`}
                      onKeyDown={(ev) => onCellKeyDown(ev, row, col, op.id, d)}
                      onFocus={() => setFocusCell({ row, col })}
                      className={`relative cursor-pointer focus-visible:outline-none
                      focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-600 ${
                        weekStart ? "border-l-2 border-brand-200" : "border-l border-neutral-100"
                      } ${
                        isHover
                          ? "bg-brand-100"
                          : isClosed
                            ? "bg-neutral-50"
                            : weekend
                              ? "bg-neutral-100/60"
                              : "bg-surface"
                      }`}
                      style={
                        isHover
                          ? { boxShadow: "inset 0 0 0 2px var(--tw-shadow-color, oklch(0.455 0.098 297))" }
                          : undefined
                      }
                      onClick={(ev) => openEditor(ev.currentTarget, op.id, d)}
                      onDragOver={(ev) => {
                        ev.preventDefault();
                        if (drag && hover !== key) setHover(key);
                      }}
                      onDragLeave={() => {
                        if (hover === key) setHover(null);
                      }}
                      onDrop={(ev) => {
                        ev.preventDefault();
                        move(op.id, d);
                      }}
                    >
                      {a && (
                        (() => {
                          const g = shiftGeometry(a, h0, span);
                          const dragging =
                            drag?.opId === op.id && drag.date === d;
                          const cls = multiTeam
                            ? `${teamTint(a.team_id)} text-white`
                            : bandClass(a.start_hour);
                          return (
                            <div
                              draggable
                              onDragStart={(ev) => {
                                ev.dataTransfer.effectAllowed = "move";
                                setDrag({ opId: op.id, date: d });
                                setEditing(null);
                              }}
                              onDragEnd={() => {
                                setDrag(null);
                                setHover(null);
                              }}
                              onClick={(ev) => ev.stopPropagation()}
                              className={`absolute top-1 bottom-1 flex items-center overflow-hidden rounded px-1 text-[10px] font-semibold ${cls}`}
                              style={{
                                left: `${g.left}%`,
                                width: `${g.width}%`,
                                opacity: dragging ? 0.35 : 1,
                              }}
                              title={`${a.start_hour}–${a.end_hour}${
                                a.break_hour != null ? ` (☕ ${a.break_hour})` : ""
                              }${multiTeam ? ` · ${teamName(a.team_id)}` : ""}`}
                            >
                              <span className="truncate">
                                {a.start_hour}–{a.end_hour}
                                {a.break_hour != null && ` ☕${a.break_hour}`}
                              </span>
                              {g.breakLeft != null && (
                                <span
                                  className="absolute top-0 bottom-0 w-0.5 bg-white/50"
                                  style={{ left: `${g.breakLeft}%` }}
                                />
                              )}
                            </div>
                          );
                        })()
                      )}
                      {!a && chip && (
                        <div
                          className="absolute inset-0.5 flex items-center justify-center rounded"
                          style={{
                            backgroundImage:
                              "repeating-linear-gradient(135deg, transparent, transparent 3px, rgb(128 128 128 / 0.1) 3px, rgb(128 128 128 / 0.1) 6px)",
                          }}
                        >
                          <span
                            className={`rounded px-1 py-0.5 text-[9px] font-semibold ${chip.className}`}
                          >
                            {t(chip.code)}
                          </span>
                        </div>
                      )}
                      {!a && !chip && isClosed && (
                        <div className="flex h-full items-center justify-center">
                          <span className="h-1 w-1 rounded-full bg-neutral-300" />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            );
          })}

          {/* Gap footer, pinned to the bottom of the viewport: the running
              total is only useful while you can still see the cells it sums. */}
          <div
            role="row"
            className="sticky bottom-0 z-20 grid border-t border-neutral-200 bg-neutral-50"
            style={{ gridTemplateColumns: cols }}
          >
            <div className="sticky left-0 z-30 border-r border-neutral-200 bg-neutral-50 px-3 py-2 text-[11px] font-medium text-neutral-600">
              {t("grid.missingHours")}
            </div>
            {weekStats.map((s) => {
              const closed =
                (!multiTeam && isClosedDay(primaryTeam, s.date)) ||
                (multiTeam &&
                  planTeams.every(
                    (t) => t.service_hours[DOW_KEYS[dowIndex(s.date)]] == null,
                  ));
              const m = s.missing;
              const weekStart = dowIndex(s.date) === 0;
              let gapBg = "bg-success-50 text-success-700";
              if (closed) gapBg = "bg-neutral-50 text-neutral-500";
              else if (m === 0) gapBg = "bg-success-50 text-success-700";
              else if (m <= 3) gapBg = "bg-warning-50 text-warning-700";
              else if (m <= 7) gapBg = "bg-warning-100 text-warning-800";
              else gapBg = "bg-danger-50 text-danger-800";
              return (
                <div
                  key={s.date}
                  className={`px-1 py-1.5 text-center text-[11px] font-semibold tabular-nums ${gapBg} ${
                    weekStart ? "border-l-2 border-brand-200" : "border-l border-neutral-100"
                  }`}
                >
                  {closed ? "–" : m}
                </div>
              );
            })}
          </div>
        </div>
        </div>
      </div>

      {legendOpen && (
        <Popover x={legendOpen.x} y={legendOpen.y} onDismiss={() => setLegendOpen(null)}>
          <div className="space-y-2 text-xs text-neutral-600">
            <div className="flex flex-wrap items-center gap-3">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-5 rounded-sm bg-brand-600" /> {t("grid.morning")}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-5 rounded-sm bg-brand-300" /> {t("grid.midday")}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-5 rounded-sm bg-brand-900" /> {t("grid.evening")}
              </span>
              {multiTeam && <span className="text-neutral-500">{t("grid.teamColors")}</span>}
            </div>
            <p>{t("grid.hint")}</p>
          </div>
        </Popover>
      )}

      {/* Validation feedback lives outside the scroll container and is capped:
          a long list must not push the grid off the screen. */}
      {(errors.length > 0 || warnings.length > 0 || (validation?.gaps.length ?? 0) > 0) && (
        <div className="max-h-28 shrink-0 space-y-2 overflow-auto">
          {errors.length > 0 && (
            <Alert tone="danger" className="space-y-1 text-xs">
              <div className="font-semibold">{t("grid.violations")}</div>
              {errors.map((v, i) => (
                <div key={i}>
                  {formatDate(v.date)} — {v.code}: {v.detail}
                </div>
              ))}
            </Alert>
          )}
          {warnings.length > 0 && (
            <Alert tone="warning" className="space-y-1 text-xs">
              <div className="font-semibold">{t("grid.overtime")}</div>
              {warnings.map((v, i) => (
                <div key={i}>
                  {formatDate(v.date)} — {v.code}: {v.detail}
                </div>
              ))}
            </Alert>
          )}
          {validation && validation.gaps.length > 0 && (
            <Alert tone="warning" className="space-y-1 text-xs">
              <div className="font-semibold">{t("vitals.gapsTitle")}</div>
              {validation.gaps.map((g, i) => (
                <div key={i}>
                  {t("grid.gapLine", {
                    date: formatDate(g.date),
                    hour: g.hour,
                    team: String(teamName(g.team_id)),
                    n: g.missing,
                  })}
                  {g.missing_skill > 0 && t("grid.gapSkill", { n: g.missing_skill })}
                </div>
              ))}
            </Alert>
          )}
        </div>
      )}

      {editing && (
        <Popover
          x={editing.x}
          y={editing.y}
          onDismiss={closeEditor}
        >
          <div className="space-y-2.5">
            <div>
              <div className="font-semibold text-neutral-900">
                {planOps.find((o) => o.id === editing.opId)?.name}
              </div>
              <div className="text-[11px] text-neutral-600">
                {dowShort(editing.date)} {Number(editing.date.slice(8))}{" "}
                {formatMonthYear(editing.date)}
              </div>
            </div>
            <div className="grid grid-cols-3 gap-1">
              {presets.map((p) => {
                const on = draft.start_hour === p.s && draft.duration === p.d;
                return (
                  <button
                    key={p.name}
                    type="button"
                    onClick={() => applyDraft(false, p.s, p.d)}
                    className={`rounded-lg border px-1.5 py-1.5 text-left ${
                      on
                        ? "border-brand-600 bg-brand-600 text-white"
                        : "border-brand-200 bg-brand-50 text-brand-800"
                    }`}
                  >
                    <div className="text-[10px] font-semibold">{p.name}</div>
                    <div className="text-[9px] opacity-80">
                      {p.s}–{p.s + p.d + (p.d === 8 ? 1 : 0)}
                    </div>
                  </button>
                );
              })}
            </div>
            {multiTeam && (
              <label className="block text-xs text-neutral-600">
                {t("common.team")}
                <Select
                  className="mt-1"
                  value={draft.team_id}
                  onChange={(e) =>
                    setDraft({ ...draft, team_id: Number(e.target.value) })
                  }
                  options={detail.plan.team_ids.map((id) => ({
                    value: id,
                    label: String(teamName(id)),
                  }))}
                />
              </label>
            )}
            <div className="flex gap-2">
              <label className="flex-1 text-xs text-neutral-600">
                {t("grid.start")}
                <Input
                  type="number"
                  min={0}
                  max={23}
                  className="mt-1"
                  value={draft.start_hour}
                  onChange={(e) =>
                    setDraft({ ...draft, start_hour: Number(e.target.value) })
                  }
                />
              </label>
              <label className="flex-1 text-xs text-neutral-600">
                {t("grid.duration")}
                <Select
                  className="mt-1"
                  value={draft.duration}
                  onChange={(e) =>
                    setDraft({ ...draft, duration: Number(e.target.value) })
                  }
                  options={[4, 6, 8].map((h) => ({ value: h, label: `${h}h` }))}
                />
              </label>
            </div>
            <div className="flex gap-1.5 pt-0.5">
              <Button size="sm" onClick={() => applyDraft(false)}>
                {t("grid.set")}
              </Button>
              <Button size="sm" variant="danger" onClick={() => applyDraft(true)}>
                {t("grid.remove")}
              </Button>
              <Button size="sm" variant="secondary" onClick={closeEditor}>
                {t("common.cancel")}
              </Button>
            </div>
          </div>
        </Popover>
      )}
    </div>
  );
}
