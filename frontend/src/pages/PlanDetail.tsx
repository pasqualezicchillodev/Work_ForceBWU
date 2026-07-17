import { useCallback, useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { api, Coverage, Operator, PlanDetail, Team } from "../api/client";
import ScheduleGrid from "../components/ScheduleGrid";
import AlertsPanel from "../components/AlertsPanel";
import CoverageHeatmap from "../components/CoverageHeatmap";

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
      {error && <div className="rounded border border-red-300 bg-red-50 text-red-800 px-3 py-2 text-xs">{error}</div>}
      <div className="flex items-center gap-4">
        <h2 className="text-lg font-semibold">{plan.name}</h2>
        <span className="text-gray-500">{plan.start_date} → {plan.end_date}</span>
        <button className="rounded bg-blue-600 text-white px-3 py-1" onClick={run} disabled={running}>
          {running ? "Generazione…" : "Genera turni"}
        </button>
        {plan.alerts.length > 0 && (
          <span className="rounded bg-red-100 text-red-700 px-2 py-0.5">{plan.alerts.length} alert</span>
        )}
      </div>
      <div className="flex gap-2 border-b">
        {([["grid", "Griglia"], ["heatmap", "Copertura"], ["alerts", "Alert"]] as [Tab, string][]).map(
          ([key, label]) => (
            <button key={key} onClick={() => setTab(key)}
              className={`px-3 py-1 ${tab === key ? "border-b-2 border-blue-600 font-medium" : "text-gray-500"}`}>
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
            detail: `Spiega il buco di copertura del ${a.date} alle ${a.hour}:00 nel piano ${plan.id} e proponi una soluzione.` }))} />
      )}
    </div>
  );
}
