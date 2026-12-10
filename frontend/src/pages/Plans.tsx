import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, Absence, Operator, Plan, Team } from "../api/client";
import {
  Alert,
  Badge,
  Button,
  Checkbox,
  Icon,
  Input,
  KpiCard,
  PageScroll,
  Popover,
} from "../components/ui";
import ConfirmDelete from "../components/ConfirmDelete";
import { planDeleteWarning } from "../lib/deleteWarning";
import { formatDayMonth } from "../lib/format";
import { Key, tn, useT } from "../lib/i18n";

const empty = { name: "", team_ids: [] as number[], start_date: "", end_date: "" };

// Colonne condivise da intestazione e righe; azioni a larghezza fissa,
// altrimenti "auto" vale 0 nell'intestazione e le colonne si sfasano.
const PLAN_COLS = "minmax(0,2.2fr) minmax(0,1fr) minmax(0,0.9fr) minmax(0,0.7fr) 9.5rem";

const ABS_TYPES = [
  { key: "vacation", label: "abs.vacation", bar: "bg-brand-300" },
  { key: "permit", label: "abs.permits", bar: "bg-warning-300" },
  { key: "sick", label: "abs.sick", bar: "bg-danger-300" },
] as const satisfies readonly { key: string; label: Key; bar: string }[];

export default function Plans() {
  const t = useT();
  const [plans, setPlans] = useState<Plan[]>([]);
  const [teams, setTeams] = useState<Team[]>([]);
  const [operators, setOperators] = useState<Operator[]>([]);
  const [absences, setAbsences] = useState<Absence[]>([]);
  const [form, setForm] = useState(empty);
  const [createOpen, setCreateOpen] = useState(false);
  const [createPos, setCreatePos] = useState({ x: 0, y: 0 });
  const [running, setRunning] = useState<number | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<{ plan: Plan; x: number; y: number } | null>(
    null,
  );
  const [error, setError] = useState<string | null>(null);

  const load = () => api<Plan[]>("/plans").then(setPlans);
  useEffect(() => {
    load();
    api<Team[]>("/teams").then(setTeams);
    api<Operator[]>("/operators").then(setOperators);
    api<Absence[]>("/absences").then(setAbsences);
  }, []);

  const enCount = operators.filter((o) =>
    o.skills.some((s) => s.toLowerCase() === "english"),
  ).length;

  const absCounts = ABS_TYPES.map((ty) => ({
    ...ty,
    count: absences.filter((a) => a.type === ty.key).length,
  }));
  const absTotal = absences.length;

  const create = async () => {
    setError(null);
    try {
      await api("/plans", { method: "POST", body: JSON.stringify(form) });
      setForm(empty);
      setCreateOpen(false);
      load();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const run = async (id: number) => {
    setError(null);
    setRunning(id);
    try {
      await api(`/plans/${id}/run`, { method: "POST" });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setRunning(null);
    }
    load();
  };

  const toggleTeam = (id: number) =>
    setForm((f) => ({
      ...f,
      team_ids: f.team_ids.includes(id)
        ? f.team_ids.filter((t) => t !== id)
        : [...f.team_ids, id],
    }));

  const openCreate = (e: React.MouseEvent) => {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    setCreatePos({
      x: Math.min(Math.max(8, r.right - 280), window.innerWidth - 296),
      y: Math.min(r.bottom + 8, window.innerHeight - 360),
    });
    setCreateOpen(true);
  };

  return (
    <PageScroll className="space-y-5">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-neutral-900">{t("plans.title")}</h1>
          <p className="mt-0.5 text-sm text-neutral-500">
            {tn("count.team", teams.length)} · {tn("count.operator", operators.length)}
            {enCount > 0 && ` · ${t("plans.english", { n: enCount })}`}
          </p>
        </div>
        <Button onClick={openCreate} className="gap-1.5">
          <Icon name="plus" size={14} />
          {t("plans.new")}
        </Button>
      </div>

      {error && <Alert tone="danger">{error}</Alert>}

      <div className="grid max-w-sm grid-cols-1">
        <KpiCard
          label={t("plans.openAbsences")}
          value={absTotal}
          footer={
            <div className="space-y-2">
              <div className="flex h-2 overflow-hidden rounded-full bg-neutral-100">
                {absTotal > 0
                  ? absCounts.map((a) =>
                      a.count > 0 ? (
                        <div
                          key={a.key}
                          className={a.bar}
                          style={{ width: `${(a.count / absTotal) * 100}%` }}
                        />
                      ) : null,
                    )
                  : null}
              </div>
              <div className="flex flex-wrap gap-3 text-[11px] text-neutral-600">
                {absCounts.map((a) => (
                  <span key={a.key} className="inline-flex items-center gap-1.5">
                    <span className={`h-2 w-2 rounded-sm ${a.bar}`} />
                    {t(a.label)} {a.count}
                  </span>
                ))}
              </div>
            </div>
          }
        />
      </div>

      <div className="overflow-hidden rounded-xl border border-neutral-200 bg-surface shadow-card">
        <div
          className="grid gap-0 border-b border-neutral-200 bg-neutral-50 px-4 py-2 text-[11px] font-medium uppercase tracking-wide text-neutral-500"
          style={{ gridTemplateColumns: PLAN_COLS }}
        >
          <div>{t("plans.colPlan")}</div>
          <div>{t("plans.colPeriod")}</div>
          <div>{t("plans.colStatus")}</div>
          <div>{t("plans.colAlerts")}</div>
          <div />
        </div>
        {plans.map((p) => {
          const solved = p.status === "solved";
          return (
            <div
              key={p.id}
              className="relative grid cursor-pointer items-center gap-0 border-b border-neutral-100 px-4 py-3 last:border-0 hover:bg-neutral-50/80"
              style={{ gridTemplateColumns: PLAN_COLS }}
            >
              <div className="min-w-0 pr-3">
                <div className="flex items-center gap-2">
                  <Link
                    to={`/plans/${p.id}`}
                    // link esteso: il suo ::after copre tutta la riga, i pulsanti stanno sopra (z-10)
                    className="truncate font-medium text-neutral-900 after:absolute after:inset-0 after:content-['']
                      hover:text-brand-700 focus-visible:outline-none focus-visible:after:rounded-sm
                      focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-brand-600"
                  >
                    {p.name}
                  </Link>
                  {solved && (
                    <Badge tone="brand" className="shrink-0 rounded-md">
                      {t("plans.active")}
                    </Badge>
                  )}
                </div>
              </div>
              <div className="text-neutral-600">
                {formatDayMonth(p.start_date)} → {formatDayMonth(p.end_date)}
              </div>
              <div>
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium ${
                    solved
                      ? "bg-success-100 text-success-800"
                      : "bg-neutral-100 text-neutral-700"
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      solved ? "bg-success-600" : "bg-neutral-400"
                    }`}
                  />
                  {solved ? t("plans.generated") : t("plans.draft")}
                </span>
              </div>
              <div>
                {p.alerts.length > 0 ? (
                  <Badge tone="danger">{p.alerts.length}</Badge>
                ) : (
                  <span className="text-neutral-400">—</span>
                )}
              </div>
              <div className="relative z-10 flex items-center justify-end gap-1">
                <Button
                  variant="ghost"
                  size="sm"
                  className="text-brand-700 hover:bg-brand-50"
                  onClick={() => run(p.id)}
                  disabled={running === p.id}
                >
                  {running === p.id ? t("plans.running") : t("plans.generate")}
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  className="text-danger-600 hover:bg-danger-50"
                  aria-label={t("plans.deleteAria", { name: p.name })}
                  onClick={(e) => {
                    const r = e.currentTarget.getBoundingClientRect();
                    setConfirmDelete({ plan: p, x: r.right - 268, y: r.bottom + 6 });
                  }}
                >
                  <Icon name="trash" size={13} />
                </Button>
                <Icon
                  name="chevron"
                  size={14}
                  className="ml-1 shrink-0 text-neutral-400"
                />
              </div>
            </div>
          );
        })}
        {confirmDelete && (
          <ConfirmDelete
            x={confirmDelete.x}
            y={confirmDelete.y}
            question={
              <>
                {t("del.planQ")} <span className="font-semibold">{confirmDelete.plan.name}</span>?
              </>
            }
            detail={planDeleteWarning()}
            onCancel={() => setConfirmDelete(null)}
            onConfirm={() => {
              const id = confirmDelete.plan.id;
              setConfirmDelete(null);
              setError(null);
              api(`/plans/${id}`, { method: "DELETE" })
                .then(load)
                .catch((e) => setError(e.message));
            }}
          />
        )}
        {plans.length === 0 && (
          <div className="px-4 py-8 text-center text-sm text-neutral-500">
            {t("plans.none")}
          </div>
        )}
      </div>

      {createOpen && (
        <Popover x={createPos.x} y={createPos.y} onDismiss={() => setCreateOpen(false)}>
          <div className="space-y-3">
            <div className="text-sm font-semibold text-neutral-900">{t("plans.new")}</div>
            <Input
              placeholder={t("plans.name")}
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
            />
            <div className="space-y-1.5">
              {teams.map((team) => (
                <Checkbox
                  key={team.id}
                  label={team.name}
                  checked={form.team_ids.includes(team.id)}
                  onChange={() => toggleTeam(team.id)}
                />
              ))}
            </div>
            <label className="block text-xs text-neutral-600">
              {t("common.from")}
              <Input
                type="date"
                className="mt-1"
                value={form.start_date}
                onChange={(e) => setForm({ ...form, start_date: e.target.value })}
              />
            </label>
            <label className="block text-xs text-neutral-600">
              {t("common.to")}
              <Input
                type="date"
                className="mt-1"
                min={form.start_date || undefined}
                value={form.end_date}
                onChange={(e) => setForm({ ...form, end_date: e.target.value })}
              />
            </label>
            <Button
              className="w-full"
              onClick={create}
              disabled={!form.name || !form.team_ids.length || !form.start_date || !form.end_date}
            >
              {t("plans.create")}
            </Button>
          </div>
        </Popover>
      )}
    </PageScroll>
  );
}
