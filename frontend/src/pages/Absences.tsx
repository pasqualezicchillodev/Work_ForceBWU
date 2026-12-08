import { useEffect, useMemo, useState } from "react";
import { api, Absence, Operator } from "../api/client";
import {
  Alert,
  Badge,
  Button,
  Card,
  Icon,
  Input,
  PageScroll,
  Select,
} from "../components/ui";
import { formatDate, initials, monthName } from "../lib/format";
import { datesOf } from "../lib/planMath";

const TYPES: [string, string][] = [
  ["vacation", "Ferie"],
  ["permit", "Permesso"],
  ["sick", "Malattia"],
];

const TYPE_META: Record<
  string,
  { label: string; code: string; solid: string; chip: string }
> = {
  vacation: {
    label: "Ferie",
    code: "FER",
    solid: "bg-brand-300 text-brand-900",
    chip: "bg-brand-100 text-brand-800",
  },
  permit: {
    label: "Permesso",
    code: "PER",
    solid: "bg-warning-300 text-warning-900",
    chip: "bg-warning-100 text-warning-800",
  },
  sick: {
    label: "Malattia",
    code: "MAL",
    solid: "bg-danger-300 text-danger-900",
    chip: "bg-danger-100 text-danger-800",
  },
};

const FILTERS = ["Tutte", "Ferie", "Permessi", "Malattia"] as const;
const FILTER_MAP: Record<string, string | null> = {
  Tutte: null,
  Ferie: "vacation",
  Permessi: "permit",
  Malattia: "sick",
};

const empty = { operator_id: 0, type: "vacation", start_date: "", end_date: "" };

export default function Absences() {
  const [absences, setAbsences] = useState<Absence[]>([]);
  const [operators, setOperators] = useState<Operator[]>([]);
  const [form, setForm] = useState(empty);
  const [formOpen, setFormOpen] = useState(false);
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>("Tutte");
  const [error, setError] = useState<string | null>(null);

  const load = () => api<Absence[]>("/absences").then(setAbsences);
  useEffect(() => {
    load();
    api<Operator[]>("/operators").then(setOperators);
  }, []);

  const now = new Date();
  const monthStart = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-01`;
  const monthEndDate = new Date(Date.UTC(now.getFullYear(), now.getMonth() + 1, 0));
  const monthEnd = monthEndDate.toISOString().slice(0, 10);
  const days = datesOf(monthStart, monthEnd);
  const mese = monthName(monthStart);

  const monthAbsences = useMemo(
    () =>
      absences.filter(
        (a) => a.end_date >= monthStart && a.start_date <= monthEnd,
      ),
    [absences, monthStart, monthEnd],
  );

  const timelineOps = useMemo(() => {
    const ids = new Set(monthAbsences.map((a) => a.operator_id));
    return operators.filter((o) => ids.has(o.id));
  }, [monthAbsences, operators]);

  const filtered = monthAbsences.filter((a) => {
    const want = FILTER_MAP[filter];
    return !want || a.type === want;
  });

  const counts = {
    Tutte: monthAbsences.length,
    Ferie: monthAbsences.filter((a) => a.type === "vacation").length,
    Permessi: monthAbsences.filter((a) => a.type === "permit").length,
    Malattia: monthAbsences.filter((a) => a.type === "sick").length,
  };

  const save = async () => {
    setError(null);
    try {
      await api("/absences", { method: "POST", body: JSON.stringify(form) });
      setForm(empty);
      setFormOpen(false);
      load();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const opName = (id: number) => operators.find((o) => o.id === id)?.name ?? id;

  return (
    <PageScroll className="space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-neutral-900">Assenze</h1>
          <p className="mt-0.5 text-sm text-neutral-500">
            Timeline {mese} · {monthAbsences.length} assenze nel mese
          </p>
        </div>
        <Button onClick={() => setFormOpen((v) => !v)} className="gap-1.5">
          <Icon name="plus" size={14} />
          Registra assenza
        </Button>
      </div>

      {error && <Alert tone="danger">{error}</Alert>}

      {formOpen && (
        <Card title="Registra assenza" className="max-w-md">
          <div className="space-y-3">
            <label className="block text-xs text-neutral-600">
              Operatore
              <Select
                className="mt-1"
                value={form.operator_id}
                onChange={(e) =>
                  setForm({ ...form, operator_id: Number(e.target.value) })
                }
              >
                <option value={0}>Operatore…</option>
                {operators.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
              </Select>
            </label>
            <label className="block text-xs text-neutral-600">
              Tipo
              <Select
                className="mt-1"
                value={form.type}
                onChange={(e) => setForm({ ...form, type: e.target.value })}
              >
                {TYPES.map(([k, l]) => (
                  <option key={k} value={k}>
                    {l}
                  </option>
                ))}
              </Select>
            </label>
            <label className="block text-xs text-neutral-600">
              Dal
              <Input
                type="date"
                className="mt-1"
                value={form.start_date}
                onChange={(e) => setForm({ ...form, start_date: e.target.value })}
              />
            </label>
            <label className="block text-xs text-neutral-600">
              Al
              <Input
                type="date"
                className="mt-1"
                value={form.end_date}
                onChange={(e) => setForm({ ...form, end_date: e.target.value })}
              />
            </label>
            <Button
              onClick={save}
              disabled={!form.operator_id || !form.start_date || !form.end_date}
            >
              Aggiungi
            </Button>
          </div>
        </Card>
      )}

      <Card title={`Timeline — ${mese}`}>
        <div className="space-y-2 overflow-x-auto">
          <div
            className="grid text-[10px] text-neutral-400"
            style={{
              gridTemplateColumns: `140px repeat(${days.length}, minmax(14px, 1fr))`,
              minWidth: 140 + days.length * 14,
            }}
          >
            <div />
            {days.map((d) => (
              <div key={d} className="text-center">
                {Number(d.slice(8)) % 2 === 1 ? Number(d.slice(8)) : ""}
              </div>
            ))}
          </div>
          {timelineOps.map((op) => {
            const bands = monthAbsences.filter((a) => a.operator_id === op.id);
            return (
              <div
                key={op.id}
                className="grid items-center gap-0"
                style={{
                  gridTemplateColumns: `140px 1fr`,
                  minWidth: 140 + days.length * 14,
                }}
              >
                <div className="flex items-center gap-2 pr-2">
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-brand-100 text-[9px] font-semibold text-brand-800">
                    {initials(op.name)}
                  </span>
                  <span className="truncate text-xs font-medium text-neutral-800">
                    {op.name}
                  </span>
                </div>
                <div className="relative h-6 rounded bg-neutral-50">
                  {bands.map((a) => {
                    const start = Math.max(
                      0,
                      days.indexOf(a.start_date) >= 0
                        ? days.indexOf(a.start_date)
                        : days.findIndex((d) => d >= a.start_date),
                    );
                    let end = days.indexOf(a.end_date);
                    if (end < 0) {
                      end = [...days].reverse().findIndex((d) => d <= a.end_date);
                      end = end >= 0 ? days.length - 1 - end : days.length - 1;
                    }
                    const meta = TYPE_META[a.type] ?? TYPE_META.vacation;
                    const left = (start / days.length) * 100;
                    const width = ((end - start + 1) / days.length) * 100;
                    return (
                      <div
                        key={a.id}
                        className={`absolute top-0.5 bottom-0.5 flex items-center overflow-hidden rounded px-1 text-[9px] font-semibold ${meta.solid}`}
                        style={{ left: `${left}%`, width: `${Math.max(width, 2)}%` }}
                        title={`${meta.label}: ${a.start_date} → ${a.end_date}`}
                      >
                        <span className="truncate">{meta.label}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
          {timelineOps.length === 0 && (
            <p className="py-4 text-center text-sm text-neutral-500">
              Nessuna assenza in {mese}.
            </p>
          )}
        </div>
      </Card>

      <div className="flex flex-wrap gap-1.5">
        {FILTERS.map((f) => (
          <button
            key={f}
            type="button"
            onClick={() => setFilter(f)}
            className={`rounded-full px-3 py-1 text-xs font-medium ${
              filter === f
                ? "bg-brand-600 text-white"
                : "bg-neutral-100 text-neutral-600 hover:bg-neutral-200"
            }`}
          >
            {f} {counts[f]}
          </button>
        ))}
      </div>

      <div className="overflow-hidden rounded-xl border border-neutral-200 bg-surface shadow-card">
        {filtered.map((a) => {
          const meta = TYPE_META[a.type] ?? TYPE_META.vacation;
          const daysCount =
            Math.round(
              (new Date(`${a.end_date}T00:00:00Z`).getTime() -
                new Date(`${a.start_date}T00:00:00Z`).getTime()) /
                86400000,
            ) + 1;
          return (
            <div
              key={a.id}
              className="flex items-center gap-3 border-b border-neutral-100 px-4 py-3 last:border-0"
            >
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-100 text-[11px] font-semibold text-brand-800">
                {initials(String(opName(a.operator_id)))}
              </span>
              <div className="min-w-0 flex-1">
                <div className="font-medium text-neutral-900">
                  {opName(a.operator_id)}
                </div>
                <div className="text-xs text-neutral-500">
                  {formatDate(a.start_date)} → {formatDate(a.end_date)} ·{" "}
                  {daysCount} {daysCount === 1 ? "giorno" : "giorni"}
                </div>
              </div>
              <Badge className={`rounded-md ${meta.chip}`}>{meta.label}</Badge>
              <Button
                variant="ghost"
                size="sm"
                className="text-danger-600 hover:bg-danger-50"
                onClick={() => {
                  setError(null);
                  api(`/absences/${a.id}`, { method: "DELETE" })
                    .then(load)
                    .catch((e) => setError(e.message));
                }}
              >
                Elimina
              </Button>
            </div>
          );
        })}
        {filtered.length === 0 && (
          <div className="px-4 py-8 text-center text-sm text-neutral-500">
            Nessuna assenza in questo filtro.
          </div>
        )}
      </div>
    </PageScroll>
  );
}
