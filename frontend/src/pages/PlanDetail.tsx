import { useCallback, useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { api, Coverage, Operator, PlanDetail, Team } from "../api/client";
import ScheduleGrid from "../components/ScheduleGrid";
import AlertsPanel from "../components/AlertsPanel";
import CoverageHeatmap from "../components/CoverageHeatmap";
import { Alert, Badge, Button, SidePanel } from "../components/ui";
import { formatDate, formatDayMonth } from "../lib/format";

type Tab = "grid" | "heatmap" | "alerts";

export default function PlanDetailPage() {
  const { id } = useParams();
  const [detail, setDetail] = useState<PlanDetail | null>(null);
  const [tab, setTab] = useState<Tab>("grid");
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [teams, setTeams] = useState<Team[]>([]);
  const [operators, setOperators] = useState<Operator[]>([]);
  const [coverage, setCoverage] = useState<Coverage[]>([]);

  const load = useCallback(() => api<PlanDetail>(`/plans/${id}`).then(setDetail), [id]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    api<Team[]>("/teams").then(setTeams);
    api<Operator[]>("/operators").then(setOperators);
  }, []);
  useEffect(() => {
    if (!detail) return;
    Promise.all(detail.plan.team_ids.map((t) =>
      api<Coverage[]>(`/coverage?team_id=${t}&date_from=${detail.plan.start_date}&date_to=${detail.plan.end_date}`)))
      .then((lists) => setCoverage(lists.flat()));
  }, [detail]);

  const run = async () => {
    setError(null);
    setRunning(true);
    try {
      await api(`/plans/${id}/run`, { method: "POST" });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setRunning(false);
    }
    load();
  };

  if (!detail) return <p>Caricamento…</p>;
  const { plan } = detail;

  return (
    <div className="space-y-4">
      {error && <Alert tone="danger">{error}</Alert>}
      <h2 className="text-lg font-semibold text-neutral-900">{plan.name}</h2>
      <div className="flex items-start gap-6">
        <SidePanel title="Piano">
          <div className="space-y-3">
            <div>
              <div className="text-xs text-neutral-500">Periodo</div>
              <div className="font-medium">
                {formatDayMonth(plan.start_date)} → {formatDayMonth(plan.end_date)}
              </div>
            </div>
            <div>
              <div className="text-xs text-neutral-500">Team</div>
              <div className="font-medium">
                {plan.team_ids.map((id) => teams.find((t) => t.id === id)?.name).filter(Boolean).join(", ") || "—"}
              </div>
            </div>
            <div>
              <div className="text-xs text-neutral-500">Alert</div>
              {plan.alerts.length > 0
                ? <Badge tone="danger">{plan.alerts.length}</Badge>
                : <span className="font-medium">nessuno</span>}
            </div>
            <Button onClick={run} disabled={running} className="w-full">
              {running ? "Generazione…" : "Genera turni"}
            </Button>
          </div>
        </SidePanel>
        <div className="min-w-0 flex-1 space-y-4">
          <div className="flex gap-2 border-b border-neutral-200">
            {([["grid", "Griglia"], ["heatmap", "Copertura"], ["alerts", "Alert"]] as [Tab, string][]).map(
              ([key, label]) => (
                <button key={key} onClick={() => setTab(key)}
                  className={`px-3 py-1 ${tab === key
                    ? "border-b-2 border-brand-600 text-brand-700 font-medium"
                    : "text-neutral-500 hover:text-neutral-700"}`}>
                  {label}
                </button>
              ))}
          </div>
          {tab === "grid" && (
            <ScheduleGrid detail={detail} teams={teams} operators={operators} onChanged={load} />
          )}
          {tab === "heatmap" && <CoverageHeatmap detail={detail} coverage={coverage} teams={teams} />}
          {tab === "alerts" && (
            <AlertsPanel alerts={plan.alerts} operators={operators}
              onExplain={(a) => window.dispatchEvent(new CustomEvent("chat-prefill", {
                detail: `Spiega il buco di copertura del ${formatDate(a.date)} alle ${a.hour}:00 nel piano ${plan.id} e proponi una soluzione.` }))} />
          )}
        </div>
      </div>
    </div>
  );
}
