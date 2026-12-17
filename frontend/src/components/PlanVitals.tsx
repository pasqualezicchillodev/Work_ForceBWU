import { ReactNode, useState } from "react";
import { Popover, Segmented } from "./ui";
import { formatDate } from "../lib/format";
import { tn, useT } from "../lib/i18n";

export type PlanTab = "grid" | "heatmap" | "alerts";

export type PlanVitalsData = {
  /** Covered share of required man-hours, 0-100. */
  coverage: number;
  /** Number of (day, hour) cells still short of the requirement. */
  gapCells: number;
  /** Man-hours still missing across the plan. */
  missingHours: number;
  /** Missing man-hours per day, in plan date order. */
  dayMiss: number[];
  /** Plan dates, same order and length as `dayMiss`. */
  dates: string[];
  softCount: number;
  softKinds: string[];
  hours: number;
  turni: number;
  absences: number;
};

type Props = {
  vitals: PlanVitalsData;
  tab: PlanTab;
  onTabChange: (tab: PlanTab) => void;
  /** Omit own padding/gap-to-siblings when embedded in a shared chrome row. */
  inline?: boolean;
};

/** Same thresholds the plan uses everywhere for coverage health. */
function coverageBar(coverage: number) {
  if (coverage >= 98) return "bg-success-500";
  if (coverage >= 92) return "bg-warning-500";
  return "bg-danger-500";
}

/**
 * One-line health readout for the open plan. Replaces the KPI card grid: the
 * grid below is the actual work surface, so the numbers get a strip and the
 * details they used to show inline move into popovers.
 */
export default function PlanVitals({ vitals, tab, onTabChange, inline }: Props) {
  const t = useT();
  const [open, setOpen] = useState<{ kind: "gaps" | "soft"; x: number; y: number } | null>(
    null,
  );

  const openAt = (kind: "gaps" | "soft") => (ev: React.MouseEvent<HTMLButtonElement>) => {
    const r = ev.currentTarget.getBoundingClientRect();
    setOpen({ kind, x: Math.min(r.left, window.innerWidth - 284), y: r.bottom + 6 });
  };

  const worstDays = vitals.dates
    .map((date, i) => ({ date, missing: vitals.dayMiss[i] ?? 0 }))
    .filter((d) => d.missing > 0)
    .sort((a, b) => b.missing - a.missing)
    .slice(0, 5);

  return (
    <div
      className={
        inline
          ? "flex min-w-0 flex-1 items-center gap-3"
          : "flex items-center gap-3 px-5 py-1.5"
      }
    >
      <div className="flex min-w-0 flex-1 items-center gap-2.5 overflow-hidden text-xs">
        <Metric label={t("vitals.coverage")}>
          <span className="font-semibold tabular-nums text-neutral-900">
            {vitals.coverage}%
          </span>
          <span
            className="ml-1.5 h-1.5 w-14 overflow-hidden rounded-full bg-neutral-200"
            role="img"
            aria-label={t("vitals.coverageAria", { n: vitals.coverage })}
          >
            <span
              className={`block h-full rounded-full ${coverageBar(vitals.coverage)}`}
              style={{ width: `${Math.min(100, vitals.coverage)}%` }}
            />
          </span>
        </Metric>

        <Sep />

        <Disclosure
          onClick={openAt("gaps")}
          expanded={open?.kind === "gaps"}
          tone={vitals.gapCells > 0 ? "alert" : "calm"}
        >
          <span className="font-semibold tabular-nums">{vitals.gapCells}</span>{" "}
          {tn("vitals.gap", vitals.gapCells)}
          {vitals.gapCells > 0 && (
            <span className="font-normal"> ({vitals.missingHours}h)</span>
          )}
        </Disclosure>

        <Sep />

        <Disclosure
          onClick={openAt("soft")}
          expanded={open?.kind === "soft"}
          tone={vitals.softCount > 0 ? "warn" : "calm"}
        >
          <span className="font-semibold tabular-nums">{vitals.softCount}</span> {t("vitals.soft")}
        </Disclosure>

        <Sep className="hidden lg:inline" />

        <span className="hidden whitespace-nowrap text-neutral-600 lg:inline">
          <span className="font-semibold tabular-nums text-neutral-900">
            {vitals.hours}h
          </span>{" "}
          {t("vitals.onShifts", { n: vitals.turni })}
        </span>

        <Sep className="hidden xl:inline" />

        <span className="hidden whitespace-nowrap text-neutral-600 xl:inline">
          <span className="font-semibold tabular-nums text-neutral-900">
            {vitals.absences}
          </span>{" "}
          {tn("vitals.absence", vitals.absences)}
        </span>
      </div>

      <Segmented
        className="shrink-0"
        value={tab}
        onChange={onTabChange}
        options={[
          { value: "grid", label: t("vitals.tabGrid") },
          { value: "heatmap", label: t("vitals.tabHeatmap") },
          { value: "alerts", label: t("vitals.tabAlerts") },
        ]}
      />

      {open?.kind === "gaps" && (
        <Popover x={open.x} y={open.y} onDismiss={() => setOpen(null)}>
          <div className="space-y-2">
            <div className="text-xs font-semibold text-neutral-900">
              {t("vitals.gapsTitle")}
            </div>
            {vitals.gapCells === 0 ? (
              <p className="text-xs text-neutral-600">
                {t("vitals.allCovered")}
              </p>
            ) : (
              <>
                <p className="text-xs text-neutral-600">
                  {t("vitals.gapsSummary", { cells: vitals.gapCells, hours: vitals.missingHours })}
                </p>
                <div className="flex h-8 items-end gap-px" aria-hidden="true">
                  {vitals.dayMiss.map((m, i) => (
                    <div
                      key={i}
                      className={`min-w-0 flex-1 rounded-sm ${
                        m === 0
                          ? "bg-success-200"
                          : m <= 3
                            ? "bg-warning-300"
                            : "bg-danger-400"
                      }`}
                      style={{ height: `${Math.max(12, Math.min(100, m * 12))}%` }}
                    />
                  ))}
                </div>
                <ul className="space-y-0.5 text-xs text-neutral-700">
                  {worstDays.map((d) => (
                    <li key={d.date} className="flex justify-between gap-2">
                      <span>{formatDate(d.date)}</span>
                      <span className="tabular-nums font-medium">{d.missing}h</span>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        </Popover>
      )}

      {open?.kind === "soft" && (
        <Popover x={open.x} y={open.y} onDismiss={() => setOpen(null)}>
          <div className="space-y-2">
            <div className="text-xs font-semibold text-neutral-900">{t("vitals.softTitle")}</div>
            {vitals.softKinds.length === 0 ? (
              <p className="text-xs text-neutral-600">
                {t("vitals.noSoft")}
              </p>
            ) : (
              <ul className="space-y-1 text-xs text-neutral-700">
                {vitals.softKinds.map((k, i) => (
                  <li key={`${k}-${i}`}>{k}</li>
                ))}
              </ul>
            )}
          </div>
        </Popover>
      )}
    </div>
  );
}

function Metric({ label, children }: { label: string; children: ReactNode }) {
  return (
    <span className="flex shrink-0 items-center whitespace-nowrap text-neutral-600">
      {label}&nbsp;{children}
    </span>
  );
}

function Sep({ className = "" }: { className?: string }) {
  return (
    <span className={`shrink-0 text-neutral-300 ${className}`} aria-hidden="true">
      ·
    </span>
  );
}

function Disclosure({
  onClick,
  expanded,
  tone,
  children,
}: {
  onClick: (ev: React.MouseEvent<HTMLButtonElement>) => void;
  expanded: boolean;
  tone: "calm" | "warn" | "alert";
  children: ReactNode;
}) {
  const { text, hover, active } = {
    calm: {
      text: "text-neutral-700",
      hover: "hover:bg-neutral-100",
      active: "bg-neutral-100",
    },
    warn: {
      text: "text-warning-800",
      hover: "hover:bg-warning-100",
      active: "bg-warning-100",
    },
    alert: {
      text: "text-danger-800",
      hover: "hover:bg-danger-100",
      active: "bg-danger-100",
    },
  }[tone];
  return (
    <button
      type="button"
      onClick={onClick}
      aria-expanded={expanded}
      className={`flex shrink-0 items-center gap-1 whitespace-nowrap rounded px-1.5 py-0.5
        transition-colors focus-visible:outline-none focus-visible:ring-2
        focus-visible:ring-brand-600 ${text} ${expanded ? active : hover}`}
    >
      {children}
      <svg viewBox="0 0 24 24" className="h-3 w-3 opacity-70" fill="none"
        stroke="currentColor" strokeWidth={2.5} strokeLinecap="round"
        strokeLinejoin="round" aria-hidden="true">
        <path d="m6 9 6 6 6-6" />
      </svg>
    </button>
  );
}
