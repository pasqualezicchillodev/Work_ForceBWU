import { Coverage, PlanDetail, Team } from "../api/client";
import { coverageClass } from "../lib/heatmap";
import { Card } from "./ui";
import { formatDateShort, formatHour } from "../lib/format";

interface Props {
  detail: PlanDetail;
  coverage: Coverage[];
  teams: Team[];
}

const LEGEND: { cls: string; label: string }[] = [
  { cls: "bg-success-100", label: "Coperto" },
  { cls: "bg-warning-200", label: "Parziale" },
  { cls: "bg-danger-300", label: "Scoperto" },
  { cls: "bg-neutral-50", label: "Nessun requisito" },
];

export default function CoverageHeatmap({ detail, coverage, teams }: Props) {
  const dates = [...new Set(coverage.map((c) => c.date))].sort();
  const teamName = (id: number) => teams.find((t) => t.id === id)?.name ?? id;

  const planned = (teamId: number, date: string, hour: number) =>
    detail.assignments.filter((a) =>
      a.team_id === teamId && a.date === date && a.start_hour <= hour && hour < a.end_hour
      && a.break_hour !== hour).length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3 text-xs text-neutral-600">
        {LEGEND.map((item) => (
          <span key={item.label} className="inline-flex items-center gap-1.5">
            <span className={`h-3 w-3 rounded border border-neutral-200 ${item.cls}`} />
            {item.label}
          </span>
        ))}
      </div>
      {detail.plan.team_ids.map((teamId) => {
        const rows = coverage.filter((c) => c.team_id === teamId);
        const hours = [...new Set(rows.map((c) => c.hour))].sort((a, b) => a - b);
        if (hours.length === 0) return null;
        const req = (date: string, hour: number) =>
          rows.find((c) => c.date === date && c.hour === hour)?.required ?? 0;
        return (
          <Card key={teamId} title={String(teamName(teamId))}>
            <div className="overflow-x-auto">
              <table className="text-xs border-collapse">
                <thead>
                  <tr>
                    <th className="border border-neutral-200 px-1 bg-neutral-50">Ora</th>
                    {dates.map((d) => <th key={d} className="border border-neutral-200 px-1 bg-neutral-50">{formatDateShort(d)}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {hours.map((h) => (
                    <tr key={h}>
                      <td className="border border-neutral-200 px-1 font-medium">{formatHour(h)}</td>
                      {dates.map((d) => {
                        const r = req(d, h);
                        const p = planned(teamId, d, h);
                        return (
                          <td key={d} className={`border border-neutral-200 px-1 text-center ${coverageClass(p, r)}`}>
                            {r > 0 ? `${p}/${r}` : ""}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        );
      })}
    </div>
  );
}
