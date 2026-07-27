import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  Absence,
  api,
  Coverage,
  GapAlert,
  Operator,
  PlanDetail,
  SoftAlert,
  Team,
} from "../api/client";
import ScheduleGrid from "../components/ScheduleGrid";
import AlertsPanel, { SOFT_LABELS } from "../components/AlertsPanel";
import CoverageHeatmap from "../components/CoverageHeatmap";
import {
  Alert,
  Badge,
  Button,
  Icon,
  KpiCard,
  Segmented,
} from "../components/ui";
import { formatDate, monthName } from "../lib/format";
import {
  assignmentHours,
  datesOf,
  dayStats,
  enAt,
  plannedAt,
} from "../lib/planMath";

type Tab = "grid" | "heatmap" | "alerts";

export default function PlanDetailPage() {
  const { id } = useParams();
  const [detail, setDetail] = useState<PlanDetail | null>(null);
  const [tab, setTab] = useState<Tab>("grid");
  const [running, setRunning] = useState(false);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [teams, setTeams] = useState<Team[]>([]);
  const [operators, setOperators] = useState<Operator[]>([]);
  const [coverage, setCoverage] = useState<Coverage[]>([]);
  const [absences, setAbsences] = useState<Absence[]>([]);
  const saveRef = useRef<(() => Promise<void>) | null>(null);

  const load = useCallback(() => api<PlanDetail>(`/plans/${id}`).then(setDetail), [id]);
  useEffect(() => {
    load();
  }, [load]);
  useEffect(() => {
    api<Team[]>("/teams").then(setTeams);
    api<Operator[]>("/operators").then(setOperators);
  }, []);
  useEffect(() => {
    if (!detail) return;
    Promise.all(
      detail.plan.team_ids.map((t) =>
        api<Coverage[]>(
          `/coverage?team_id=${t}&date_from=${detail.plan.start_date}&date_to=${detail.plan.end_date}`,
        ),
      ),
    ).then((lists) => setCoverage(lists.flat()));
    api<Absence[]>("/absences").then((all) =>
      setAbsences(
        all.filter(
          (a) =>
            a.end_date >= detail.plan.start_date &&
            a.start_date <= detail.plan.end_date,
        ),
      ),
    );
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

  const save = async () => {
    if (!saveRef.current) return;
    setSaving(true);
    setError(null);
    try {
      await saveRef.current();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const kpi = useMemo(() => {
    if (!detail) return null;
    const dates = datesOf(detail.plan.start_date, detail.plan.end_date);
    const planned = plannedAt(detail.assignments);
    const skilled = enAt(detail.assignments, operators);
    const stats = dayStats(dates, coverage, planned, skilled);
    const totReq = stats.reduce((s, d) => s + d.required, 0);
    const totMiss = stats.reduce((s, d) => s + d.missing, 0);
    const gapCells = stats.reduce((s, d) => s + d.gapCells, 0);
    const hours = detail.assignments.reduce((s, a) => s + assignmentHours(a), 0);
    const softs = detail.plan.alerts.filter(
      (a): a is SoftAlert => a.type === "SOFT_VIOLATION",
    );
    const softKinds = softs.map((a) => SOFT_LABELS[a.kind] ?? a.kind);
    return {
      coverage: totReq ? Math.round(((totReq - totMiss) / totReq) * 100) : 100,
      gapCells,
      missingHours: totMiss,
      dayMiss: stats.map((d) => d.missing),
      softCount: softs.length || Object.keys(detail.plan.soft_report ?? {}).length,
      softKinds,
      hours,
      turni: detail.assignments.length,
      absences: absences.length,
    };
  }, [detail, coverage, operators, absences]);

  if (!detail) return <p className="text-neutral-500">Caricamento…</p>;
  const { plan } = detail;
  const d0 = Number(plan.start_date.slice(8));
  const d1 = Number(plan.end_date.slice(8));
  const mese = monthName(plan.start_date);
  const gapAlerts = plan.alerts.filter((a): a is GapAlert => a.type === "COVERAGE_GAP");

  return (
    <div className="space-y-4">
      {error && <Alert tone="danger">{error}</Alert>}

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="text-xs text-neutral-500">
            <Link to="/" className="hover:text-brand-700">
              Piani
            </Link>
            <span className="mx-1.5">/</span>
            <span className="capitalize">{mese}</span>
          </div>
          <h1 className="mt-0.5 text-xl font-semibold text-neutral-900">
            {plan.name} — {d0}–{d1} {mese}
          </h1>
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
            <Badge tone={plan.status === "solved" ? "success" : "neutral"}>
              {plan.status === "solved" ? "Generato" : "Bozza"}
            </Badge>
            {gapAlerts.length > 0 && (
              <Badge tone="danger">{gapAlerts.length} buchi</Badge>
            )}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="secondary" onClick={run} disabled={running} className="gap-1.5">
            <Icon name="refresh" size={14} />
            {running ? "Generazione…" : "Rigenera"}
          </Button>
          <Button onClick={save} disabled={!dirty || saving || tab !== "grid"}>
            {saving ? "Salvataggio…" : dirty ? "Salva" : "Salvato"}
          </Button>
        </div>
      </div>

      {kpi && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <KpiCard
            label="Copertura"
            value={kpi.coverage}
            unit="%"
            footer={
              <div className="h-1.5 overflow-hidden rounded-full bg-neutral-100">
                <div
                  className={`h-full rounded-full ${
                    kpi.coverage >= 98
                      ? "bg-success-500"
                      : kpi.coverage >= 92
                        ? "bg-warning-500"
                        : "bg-danger-500"
                  }`}
                  style={{ width: `${Math.min(100, kpi.coverage)}%` }}
                />
              </div>
            }
          />
          <KpiCard
            label="Buchi di copertura"
            value={kpi.gapCells}
            footer={
              <div className="space-y-1">
                <div className="text-[11px] text-neutral-500">
                  {kpi.missingHours} ore-uomo mancanti
                </div>
                <div className="flex h-4 items-end gap-px">
                  {kpi.dayMiss.map((m, i) => (
                    <div
                      key={i}
                      className={`min-w-0 flex-1 rounded-sm ${
                        m === 0
                          ? "bg-success-200"
                          : m <= 3
                            ? "bg-warning-200"
                            : "bg-danger-300"
                      }`}
                      style={{ height: `${Math.max(15, Math.min(100, m * 12))}%` }}
                    />
                  ))}
                </div>
              </div>
            }
          />
          <KpiCard
            label="Vincoli soft"
            value={kpi.softCount}
            footer={
              <div className="space-y-0.5 text-[11px] text-neutral-500">
                {kpi.softKinds.length === 0
                  ? "Nessuna violazione soft"
                  : kpi.softKinds.slice(0, 2).map((k) => (
                      <div key={k} className="truncate">
                        {k}
                      </div>
                    ))}
              </div>
            }
          />
          <KpiCard
            label="Ore pianificate"
            value={kpi.hours}
            unit="h"
            footer={
              <div className="text-[11px] text-neutral-500">
                {kpi.turni} turni · {kpi.absences} assenze nel periodo
              </div>
            }
          />
        </div>
      )}

      <Segmented
        value={tab}
        onChange={setTab}
        options={[
          { value: "grid", label: "Griglia turni" },
          { value: "heatmap", label: "Copertura oraria" },
          { value: "alerts", label: "Alert" },
        ]}
      />

      {tab === "grid" && (
        <ScheduleGrid
          detail={detail}
          teams={teams}
          operators={operators}
          coverage={coverage}
          absences={absences}
          onChanged={load}
          onDirtyChange={setDirty}
          saveRef={saveRef}
        />
      )}
      {tab === "heatmap" && (
        <CoverageHeatmap detail={detail} coverage={coverage} teams={teams} />
      )}
      {tab === "alerts" && (
        <AlertsPanel
          alerts={plan.alerts}
          operators={operators}
          dayMiss={
            kpi?.dayMiss.map((m, i) => ({
              date: datesOf(plan.start_date, plan.end_date)[i],
              missing: m,
            })) ?? []
          }
          onExplain={(a) =>
            window.dispatchEvent(
              new CustomEvent("chat-prefill", {
                detail: `Spiega il buco di copertura del ${formatDate(a.date)} alle ${a.hour}:00 nel piano ${plan.id} e proponi una soluzione.`,
              }),
            )
          }
        />
      )}
    </div>
  );
}
