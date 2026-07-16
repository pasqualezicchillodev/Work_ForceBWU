import { Coverage, PlanDetail, Team } from "../api/client";
import { coverageClass } from "../lib/heatmap";

interface Props {
  detail: PlanDetail;
  coverage: Coverage[];
  teams: Team[];
}

export default function CoverageHeatmap({ detail, coverage, teams }: Props) {
  const dates = [...new Set(coverage.map((c) => c.date))].sort();
  const teamName = (id: number) => teams.find((t) => t.id === id)?.name ?? id;

  const planned = (teamId: number, date: string, hour: number) =>
    detail.assignments.filter((a) =>
      a.team_id === teamId && a.date === date && a.start_hour <= hour && hour < a.end_hour).length;

  return (
    <div className="space-y-6">
      {detail.plan.team_ids.map((teamId) => {
        const rows = coverage.filter((c) => c.team_id === teamId);
        const hours = [...new Set(rows.map((c) => c.hour))].sort((a, b) => a - b);
        if (hours.length === 0) return null;
        const req = (date: string, hour: number) =>
          rows.find((c) => c.date === date && c.hour === hour)?.required ?? 0;
        return (
          <div key={teamId}>
            <h3 className="font-medium mb-1">{teamName(teamId)}</h3>
            <div className="overflow-x-auto">
              <table className="text-xs border-collapse">
                <thead>
                  <tr>
                    <th className="border px-1 bg-gray-50">Ora</th>
                    {dates.map((d) => <th key={d} className="border px-1 bg-gray-50">{d.slice(5)}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {hours.map((h) => (
                    <tr key={h}>
                      <td className="border px-1 font-medium">{h}:00</td>
                      {dates.map((d) => {
                        const r = req(d, h);
                        const p = planned(teamId, d, h);
                        return (
                          <td key={d} className={`border px-1 text-center ${coverageClass(p, r)}`}>
                            {r > 0 ? `${p}/${r}` : ""}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        );
      })}
    </div>
  );
}
