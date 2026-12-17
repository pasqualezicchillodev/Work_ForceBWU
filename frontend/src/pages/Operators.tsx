import { useEffect, useMemo, useState } from "react";
import { api, apiFetch, Operator, Team } from "../api/client";
import {
  Alert,
  Badge,
  Button,
  Card,
  Checkbox,
  Icon,
  Input,
  PageScroll,
  Select,
} from "../components/ui";
import ConfirmDelete from "../components/ConfirmDelete";
import { operatorDeleteWarning } from "../lib/deleteWarning";
import { initials } from "../lib/format";
import { tn, useT } from "../lib/i18n";

const empty = {
  name: "",
  daily_hours: 8,
  max_days_per_week: 5,
  overtime_allowed: false,
  skills: [] as string[],
  skillDraft: "",
  team_ids: [] as number[],
};

// Colonne condivise da intestazione e righe, con le estremità a larghezza fissa:
// con "auto" l'intestazione (azioni vuote) e le righe avrebbero colonne diverse.
const GRID_COLS =
  "1.75rem minmax(0,1.6fr) minmax(0,0.7fr) minmax(0,0.9fr) minmax(0,0.7fr) minmax(0,1.2fr) 9.5rem";
const ROW_CHECKBOX =
  "mr-3 h-4 w-4 rounded border-neutral-300 accent-brand-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 focus-visible:ring-offset-2";

const DAILY_HOURS_OPTIONS = [
  { value: 4, label: "4" },
  { value: 6, label: "6" },
  { value: 8, label: "8" },
];

export default function Operators() {
  const t = useT();
  const [operators, setOperators] = useState<Operator[]>([]);
  const [teams, setTeams] = useState<Team[]>([]);
  const [form, setForm] = useState(empty);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<{ op: Operator; x: number; y: number } | null>(
    null,
  );
  const [formOpen, setFormOpen] = useState(true);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [batchTeam, setBatchTeam] = useState<number | "">("");
  const [batchMsg, setBatchMsg] = useState<string | null>(null);
  const [importResult, setImportResult] = useState<{
    imported: number;
    errors: string[];
  } | null>(null);

  const load = () => api<Operator[]>("/operators").then(setOperators);
  useEffect(() => {
    load();
    api<Team[]>("/teams").then(setTeams);
  }, []);

  const knownSkills = useMemo(() => {
    const set = new Set<string>();
    for (const o of operators) for (const s of o.skills) set.add(s);
    return [...set].sort();
  }, [operators]);

  const save = async () => {
    setError(null);
    try {
      const skills = [
        ...form.skills,
        ...(form.skillDraft.trim() ? [form.skillDraft.trim()] : []),
      ];
      const body = JSON.stringify({
        name: form.name,
        daily_hours: form.daily_hours,
        max_days_per_week: form.max_days_per_week,
        overtime_allowed: form.overtime_allowed,
        skills,
        team_ids: form.team_ids,
      });
      if (editingId) await api(`/operators/${editingId}`, { method: "PUT", body });
      else await api("/operators", { method: "POST", body });
      setForm(empty);
      setEditingId(null);
      load();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const edit = (o: Operator) => {
    setFormOpen(true);
    setEditingId(o.id);
    setForm({
      name: o.name,
      daily_hours: o.daily_hours,
      max_days_per_week: o.max_days_per_week,
      overtime_allowed: o.overtime_allowed,
      skills: [...o.skills],
      skillDraft: "",
      team_ids: o.team_ids,
    });
  };

  const toggleTeam = (id: number) =>
    setForm((f) => ({
      ...f,
      team_ids: f.team_ids.includes(id)
        ? f.team_ids.filter((t) => t !== id)
        : [...f.team_ids, id],
    }));

  const toggleSkill = (s: string) =>
    setForm((f) => ({
      ...f,
      skills: f.skills.includes(s) ? f.skills.filter((x) => x !== s) : [...f.skills, s],
    }));

  const toggleSelected = (id: number) =>
    setSelected((cur) => {
      const next = new Set(cur);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const allSelected = operators.length > 0 && selected.size === operators.length;

  const assignBatch = async (remove: boolean) => {
    if (batchTeam === "") return;
    setError(null);
    setBatchMsg(null);
    try {
      await api("/operators/assign-team", {
        method: "POST",
        body: JSON.stringify({ operator_ids: [...selected], team_id: batchTeam, remove }),
      });
      const team = teams.find((tm) => tm.id === batchTeam)?.name;
      setBatchMsg(t(remove ? "operators.batchRemoved" : "operators.batchAdded", { n: selected.size, team: team ?? "" }));
      setSelected(new Set());
      load();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const importCsv = async (file: File) => {
    setError(null);
    setImportResult(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await apiFetch("/operators/import", {
        method: "POST",
        body: fd,
      });
      if (!res.ok) throw new Error(await res.text());
      setImportResult(await res.json());
      load();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <PageScroll className="space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-neutral-900">{t("nav.operators")}</h1>
          <p className="mt-0.5 text-sm text-neutral-500">
            {tn("operators.inSystem", operators.length)}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-neutral-300 bg-surface px-3 py-1.5 text-sm font-medium text-neutral-700 hover:bg-neutral-50">
            <Icon name="upload" size={14} />
            {t("operators.importCsv")}
            <input
              type="file"
              accept=".csv"
              className="hidden"
              onChange={(e) => {
                if (e.target.files) {
                  importCsv(e.target.files[0]);
                  e.target.value = "";
                }
              }}
            />
          </label>
          <Button
            onClick={() => {
              setEditingId(null);
              setForm(empty);
              setFormOpen(true);
            }}
            className="gap-1.5"
          >
            <Icon name="plus" size={14} />
            {t("operators.new")}
          </Button>
        </div>
      </div>

      {error && <Alert tone="danger">{error}</Alert>}
      {batchMsg && <p className="text-xs text-neutral-600">{batchMsg}</p>}
      {selected.size > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-brand-200 bg-brand-50 px-4 py-2 text-sm">
          <span className="font-medium text-brand-800">{t("operators.selected", { n: selected.size })}</span>
          <Select
            className="w-auto"
            aria-label={t("common.team")}
            value={batchTeam}
            onChange={(e) => setBatchTeam(e.target.value === "" ? "" : Number(e.target.value))}
          >
            <option value="">{t("operators.chooseTeam")}</option>
            {teams.map((team) => (
              <option key={team.id} value={team.id}>
                {team.name}
              </option>
            ))}
          </Select>
          <Button size="sm" disabled={batchTeam === ""} onClick={() => assignBatch(false)}>
            {t("operators.assign")}
          </Button>
          <Button
            size="sm"
            variant="secondary"
            disabled={batchTeam === ""}
            onClick={() => assignBatch(true)}
          >
            {t("operators.unassign")}
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setSelected(new Set())}>
            {t("operators.clearSelection")}
          </Button>
        </div>
      )}
      {importResult && (
        <p className="text-xs text-neutral-600">
          {t("import.done", { n: importResult.imported })}
          {importResult.errors.length > 0 &&
            t("import.errors", { errors: importResult.errors.join("; ") })}
        </p>
      )}

      <div className="flex items-start gap-5">
        <div className="min-w-0 flex-1 overflow-hidden rounded-xl border border-neutral-200 bg-surface shadow-card">
          <div
            className="grid gap-0 border-b border-neutral-200 bg-neutral-50 px-4 py-2 text-[11px] font-medium uppercase tracking-wide text-neutral-500"
            style={{ gridTemplateColumns: GRID_COLS }}
          >
            <input
              type="checkbox"
              aria-label={t("operators.selectAll")}
              className={ROW_CHECKBOX}
              checked={allSelected}
              onChange={() =>
                setSelected(allSelected ? new Set() : new Set(operators.map((o) => o.id)))
              }
            />
            <div>{t("absences.operator")}</div>
            <div>{t("operators.colHours")}</div>
            <div>{t("operators.colMaxDays")}</div>
            <div>{t("operators.colOvertime")}</div>
            <div>{t("common.team")}</div>
            <div />
          </div>
          {operators.map((o) => {
            const hasEn = o.skills.some((s) => s.toLowerCase() === "english");
            return (
              <div
                key={o.id}
                className="grid items-center gap-0 border-b border-neutral-100 px-4 py-2.5 last:border-0 hover:bg-neutral-50/80"
                style={{ gridTemplateColumns: GRID_COLS }}
              >
                <input
                  type="checkbox"
                  aria-label={t("operators.select", { name: o.name })}
                  className={ROW_CHECKBOX}
                  checked={selected.has(o.id)}
                  onChange={() => toggleSelected(o.id)}
                />
                <div className="flex min-w-0 items-center gap-2 pr-2">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-100 text-[11px] font-semibold text-brand-800">
                    {initials(o.name)}
                  </span>
                  <div className="min-w-0 truncate font-medium text-neutral-900">
                    {o.name}
                    {hasEn && (
                      <Badge tone="brand" className="ml-1.5 rounded px-1 py-0 text-[9px]">
                        EN
                      </Badge>
                    )}
                  </div>
                </div>
                <div className="tabular-nums text-neutral-700">{o.daily_hours} h</div>
                <div className="flex items-center gap-0.5">
                  {[0, 1, 2, 3, 4, 5, 6].map((k) => (
                    <span
                      key={k}
                      className={`h-2 w-2 rounded-full ${
                        k < o.max_days_per_week ? "bg-brand-600" : "bg-neutral-200"
                      }`}
                    />
                  ))}
                </div>
                <div>
                  <span
                    className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-medium ${
                      o.overtime_allowed
                        ? "bg-warning-100 text-warning-800"
                        : "bg-neutral-100 text-neutral-500"
                    }`}
                  >
                    {(o.overtime_allowed ? t("common.yes") : t("common.no")).toLowerCase()}
                  </span>
                </div>
                <div className="truncate text-neutral-600">
                  {o.team_ids
                    .map((id) => teams.find((team) => team.id === id)?.name)
                    .filter(Boolean)
                    .join(", ") || "—"}
                </div>
                <div className="flex justify-end gap-1">
                  <Button variant="ghost" size="sm" onClick={() => edit(o)}>
                    {t("common.edit")}
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="text-danger-600 hover:bg-danger-50"
                    onClick={(e) => {
                      const r = e.currentTarget.getBoundingClientRect();
                      setConfirmDelete({ op: o, x: r.right - 268, y: r.bottom + 6 });
                    }}
                  >
                    {t("common.delete")}
                  </Button>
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
                  {t("del.operatorQ")}{" "}
                  <span className="font-semibold">{confirmDelete.op.name}</span>?
                </>
              }
              detail={operatorDeleteWarning()}
              onCancel={() => setConfirmDelete(null)}
              onConfirm={() => {
                const id = confirmDelete.op.id;
                setConfirmDelete(null);
                setError(null);
                api(`/operators/${id}`, { method: "DELETE" })
                  .then(() => {
                    setSelected((cur) => {
                      const next = new Set(cur);
                      next.delete(id);
                      return next;
                    });
                    load();
                  })
                  .catch((e) => setError(e.message));
              }}
            />
          )}
          {operators.length === 0 && (
            <div className="px-4 py-8 text-center text-sm text-neutral-500">
              {t("operators.none")}
            </div>
          )}
        </div>

        {formOpen && (
          <Card
            title={editingId ? t("operators.edit") : t("operators.new")}
            className="w-[300px] shrink-0"
          >
            <div className="space-y-3">
              <Input
                placeholder={t("operators.name")}
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
              <label className="block text-xs text-neutral-600">
                {t("operators.dailyHours")}
                <Select
                  className="mt-1"
                  options={DAILY_HOURS_OPTIONS}
                  value={form.daily_hours}
                  onChange={(e) =>
                    setForm({ ...form, daily_hours: Number(e.target.value) })
                  }
                />
              </label>
              <label className="block text-xs text-neutral-600">
                {t("operators.maxDays")}
                <Input
                  type="number"
                  className="mt-1"
                  value={form.max_days_per_week}
                  onChange={(e) =>
                    setForm({ ...form, max_days_per_week: Number(e.target.value) })
                  }
                />
              </label>
              <Checkbox
                label={t("operators.overtimeAllowed")}
                checked={form.overtime_allowed}
                onChange={(e) =>
                  setForm({ ...form, overtime_allowed: e.target.checked })
                }
              />
              <div>
                <div className="mb-1.5 text-xs text-neutral-600">{t("operators.skills")}</div>
                <div className="flex flex-wrap gap-1.5">
                  {knownSkills.map((s) => {
                    const on = form.skills.includes(s);
                    return (
                      <button
                        key={s}
                        type="button"
                        onClick={() => toggleSkill(s)}
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                          on
                            ? "bg-brand-600 text-white"
                            : "bg-neutral-100 text-neutral-600 hover:bg-neutral-200"
                        }`}
                      >
                        {s}
                      </button>
                    );
                  })}
                </div>
                <Input
                  className="mt-2"
                  placeholder={t("operators.newSkill")}
                  value={form.skillDraft}
                  onChange={(e) => setForm({ ...form, skillDraft: e.target.value })}
                />
              </div>
              <div className="space-y-1">
                <div className="text-xs text-neutral-600">{t("common.team")}</div>
                {teams.map((team) => (
                  <Checkbox
                    key={team.id}
                    label={team.name}
                    checked={form.team_ids.includes(team.id)}
                    onChange={() => toggleTeam(team.id)}
                  />
                ))}
              </div>
              <Button onClick={save} disabled={!form.name} className="w-full">
                {editingId ? t("common.update") : t("common.create")}
              </Button>
            </div>
          </Card>
        )}
      </div>
    </PageScroll>
  );
}
