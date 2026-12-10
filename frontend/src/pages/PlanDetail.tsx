import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  Absence,
  api,
  Coverage,
  Operator,
  PlanDetail,
  SoftAlert,
  Team,
} from "../api/client";
import ScheduleGrid from "../components/ScheduleGrid";
import AlertsPanel, { softLabel } from "../components/AlertsPanel";
import CoverageHeatmap from "../components/CoverageHeatmap";
import PlanVitals, { PlanTab } from "../components/PlanVitals";
import { Alert, Badge, Button, Icon } from "../components/ui";
import { formatDate, monthName } from "../lib/format";
import { useLang, useT } from "../lib/i18n";
import {
  assignmentHours,
  datesOf,
  dayStats,
  planAssignments,
  plannedAt,
  skilledAt,
  softCount,
} from "../lib/planMath";

export default function PlanDetailPage() {
  const t = useT();
  const [lang] = useLang();
  const { id } = useParams();
  const [detail, setDetail] = useState<PlanDetail | null>(null);
  const [tab, setTab] = useState<PlanTab>("grid");
  /** Tab the user asked for while the grid still holds unsaved edits. */
  const [pendingTab, setPendingTab] = useState<PlanTab | null>(null);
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

  /** Returns false when the grid rejected the save; it renders its own error. */
  const save = async (): Promise<boolean> => {
    if (!saveRef.current) return false;
    setSaving(true);
    try {
      await saveRef.current();
      return true;
    } catch {
      return false;
    } finally {
      setSaving(false);
    }
  };

  // Switching tab unmounts the grid, which owns the unsaved edits and the save
  // handle. Ask instead of silently dropping them.
  const requestTab = (next: PlanTab) => {
    if (next === tab) return;
    if (dirty) setPendingTab(next);
    else setTab(next);
  };

  const saveAndSwitch = async () => {
    if (!pendingTab) return;
    if (await save()) {
      setTab(pendingTab);
      setPendingTab(null);
    }
  };

  const discardAndSwitch = async () => {
    if (!pendingTab) return;
    await load();
    setDirty(false);
    setTab(pendingTab);
    setPendingTab(null);
  };

  const kpi = useMemo(() => {
    if (!detail) return null;
    const dates = datesOf(detail.plan.start_date, detail.plan.end_date);
    const counted = planAssignments(detail.assignments, operators, detail.plan.team_ids);
    const planned = plannedAt(counted);
    const skilled = skilledAt(counted, operators);
    const stats = dayStats(dates, coverage, planned, skilled);
    const totReq = stats.reduce((s, d) => s + d.required, 0);
    const totMiss = stats.reduce((s, d) => s + d.missing, 0);
    const gapCells = stats.reduce((s, d) => s + d.gapCells, 0);
    const hours = detail.assignments.reduce((s, a) => s + assignmentHours(a), 0);
    const softs = detail.plan.alerts.filter(
      (a): a is SoftAlert => a.type === "SOFT_VIOLATION",
    );
    const softKinds = softs.map((a) => softLabel(a.kind));
    return {
      coverage: totReq ? Math.round(((totReq - totMiss) / totReq) * 100) : 100,
      gapCells,
      missingHours: totMiss,
      dates,
      dayMiss: stats.map((d) => d.missing),
      softCount: softCount(detail.plan.alerts, detail.plan.soft_report),
      softKinds,
      hours,
      turni: detail.assignments.length,
      absences: absences.length,
    };
    // lang: le etichette dei vincoli soft cambiano con la lingua
  }, [detail, coverage, operators, absences, lang]);

  if (!detail)
    return <p className="px-5 pt-[18px] text-neutral-600">{t("common.loading")}</p>;
  const { plan } = detail;
  const d0 = Number(plan.start_date.slice(8));
  const d1 = Number(plan.end_date.slice(8));
  const mese = monthName(plan.start_date);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* Chrome band: everything that is not the work surface lives here, in a
          single non-wrapping row (~44px), so the grid below always starts
          inside the first screen regardless of window width or plan name
          length. */}
      <div className="flex shrink-0 flex-nowrap items-center gap-3 border-b border-neutral-200 bg-surface px-5 py-2">
        <div className="flex min-w-0 shrink items-center gap-2.5">
          <Link
            to="/"
            className="shrink-0 rounded text-xs text-neutral-600 hover:text-brand-700
              focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600"
          >
            {t("nav.plans")}
          </Link>
          <span className="shrink-0 text-neutral-300" aria-hidden="true">
            /
          </span>
          <h1 className="truncate text-[15px] font-semibold text-neutral-900">
            {plan.name}
          </h1>
          <span className="hidden shrink-0 whitespace-nowrap text-xs text-neutral-600 xl:inline">
            {d0}–{d1} <span className="capitalize">{mese}</span>
          </span>
          <Badge
            tone={plan.status === "solved" ? "success" : "neutral"}
            className="hidden shrink-0 lg:inline-flex"
          >
            {plan.status === "solved" ? t("plans.generated") : t("plans.draft")}
          </Badge>
        </div>

        {kpi && <PlanVitals inline vitals={kpi} tab={tab} onTabChange={requestTab} />}

        <div className="flex shrink-0 items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            onClick={run}
            disabled={running}
            className="gap-1.5"
          >
            <Icon name="refresh" size={14} />
            {running ? t("plan.generating") : t("plan.regenerate")}
          </Button>
          <Button size="sm" onClick={save} disabled={!dirty || saving}>
            {saving ? t("plan.saving") : dirty ? t("common.save") : t("plan.saved")}
          </Button>
        </div>
      </div>

      {error && (
        <div className="shrink-0 px-5 pt-3">
          <Alert tone="danger">{error}</Alert>
        </div>
      )}

      {pendingTab && (
        <div className="shrink-0 px-5 pt-3">
          <Alert tone="warning" className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <span className="flex-1">
              {t("plan.unsaved")}
            </span>
            <Button size="sm" onClick={saveAndSwitch} disabled={saving}>
              {saving ? t("plan.saving") : t("plan.saveContinue")}
            </Button>
            <Button size="sm" variant="secondary" onClick={discardAndSwitch}>
              {t("plan.discard")}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setPendingTab(null)}>
              {t("plan.stay")}
            </Button>
          </Alert>
        </div>
      )}

      <div className="flex min-h-0 flex-1 flex-col px-5 pb-3 pt-2.5">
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
          <div className="min-h-0 flex-1 overflow-auto">
            <CoverageHeatmap detail={detail} coverage={coverage} teams={teams} operators={operators} />
          </div>
        )}
        {tab === "alerts" && (
          <div className="min-h-0 flex-1 overflow-auto">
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
                    detail: t("plan.explainPrompt", { date: formatDate(a.date), hour: a.hour, plan: plan.id }),
                  }),
                )
              }
            />
          </div>
        )}
      </div>
    </div>
  );
}
