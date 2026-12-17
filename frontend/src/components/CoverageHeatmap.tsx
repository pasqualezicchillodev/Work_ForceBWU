import { Coverage, Operator, PlanDetail, Team } from "../api/client";
import { useT } from "../lib/i18n";
import { coverageClass } from "../lib/heatmap";
import { dowShort } from "../lib/format";
import {
  datesOf,
  dowIndex,
  hourCoverage,
  planAssignments,
  plannedAt,
  serviceWindow,
} from "../lib/planMath";

interface Props {
  detail: PlanDetail;
  coverage: Coverage[];
  teams: Team[];
  operators: Operator[];
}

const LEGEND = [
  { cls: "bg-success-100", label: "heatmap.covered" },
  { cls: "bg-warning-200", label: "heatmap.partial" },
  { cls: "bg-danger-300", label: "heatmap.uncovered" },
  { cls: "bg-neutral-50", label: "heatmap.none" },
] as const;

function pad(h: number) {
  return h < 10 ? `0${h}` : String(h);
}

export default function CoverageHeatmap({ detail, coverage, teams, operators }: Props) {
  const t = useT();
  const planTeams = teams.filter((t) => detail.plan.team_ids.includes(t.id));
  const { h0, h1 } = serviceWindow(planTeams);
  const dates =
    coverage.length > 0
      ? [...new Set(coverage.map((c) => c.date))].sort()
      : datesOf(detail.plan.start_date, detail.plan.end_date);
  const planned = plannedAt(
    planAssignments(detail.assignments, operators, detail.plan.team_ids),
  );
  const hours: number[] = [];
  for (let h = h0; h < h1; h++) hours.push(h);

  const cols = `200px repeat(${dates.length}, minmax(0, 1fr))`;
  const minWidth = 200 + dates.length * 70;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3 text-xs text-neutral-600">
        {LEGEND.map((item) => (
          <span key={item.label} className="inline-flex items-center gap-1.5">
            <span className={`h-3 w-3 rounded border border-neutral-200 ${item.cls}`} />
            {t(item.label)}
          </span>
        ))}
      </div>
      <div className="overflow-x-auto rounded-xl border border-neutral-200 bg-surface shadow-card">
        <div style={{ minWidth }} className="text-xs">
          <div
            className="grid border-b border-neutral-200"
            style={{ gridTemplateColumns: cols }}
          >
            <div className="sticky left-0 z-10 border-r border-neutral-200 bg-surface px-3 py-2 font-medium text-neutral-500">
              {t("common.hour")}
            </div>
            {dates.map((d) => (
              <div
                key={d}
                className={`px-1 py-1.5 text-center ${
                  dowIndex(d) === 0 ? "border-l-2 border-brand-200" : "border-l border-neutral-100"
                }`}
              >
                <div className="text-[10px] uppercase text-neutral-500">{dowShort(d)}</div>
                <div className="text-sm font-semibold text-neutral-800">
                  {Number(d.slice(8))}
                </div>
              </div>
            ))}
          </div>
          {hours.map((h) => (
            <div
              key={h}
              className="grid border-b border-neutral-100 last:border-0"
              style={{ gridTemplateColumns: cols }}
            >
              <div className="sticky left-0 z-10 border-r border-neutral-200 bg-surface px-3 py-1.5 font-medium tabular-nums text-neutral-700">
                {pad(h)}:00–{pad(h + 1)}:00
              </div>
              {dates.map((d) => {
                // covered, not staffed: a team's surplus does not fill another team's gap
                const { required: r, covered: p } = hourCoverage(coverage, planned, d, h);
                return (
                  <div
                    key={d}
                    className={`px-1 py-1.5 text-center tabular-nums ${coverageClass(p, r)} ${
                      dowIndex(d) === 0 ? "border-l-2 border-brand-200" : "border-l border-neutral-100"
                    }`}
                  >
                    {r > 0 ? `${p}/${r}` : ""}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
