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
import { Key, tn, useT } from "../lib/i18n";
import { datesOf } from "../lib/planMath";

const TYPE_KEYS = ["vacation", "permit", "sick"] as const;

const TYPE_META: Record<
  string,
  { label: Key; code: Key; solid: string; chip: string }
> = {
  vacation: {
    label: "abs.vacation",
    code: "abs.code.vacation",
    solid: "bg-brand-300 text-brand-900",
    chip: "bg-brand-100 text-brand-800",
  },
  permit: {
    label: "abs.permit",
    code: "abs.code.permit",
    solid: "bg-warning-300 text-warning-900",
    chip: "bg-warning-100 text-warning-800",
  },
  sick: {
    label: "abs.sick",
    code: "abs.code.sick",
    solid: "bg-danger-300 text-danger-900",
    chip: "bg-danger-100 text-danger-800",
  },
};

const FILTERS = ["all", "vacation", "permit", "sick"] as const;
const FILTER_MAP: Record<(typeof FILTERS)[number], string | null> = {
  all: null,
  vacation: "vacation",
  permit: "permit",
  sick: "sick",
};
const FILTER_LABELS: Record<(typeof FILTERS)[number], Key> = {
  all: "abs.all",
  vacation: "abs.vacation",
  permit: "abs.permits",
  sick: "abs.sick",
};

const empty = { operator_id: 0, type: "vacation", start_date: "", end_date: "" };

export default function Absences() {
  const t = useT();
  const [absences, setAbsences] = useState<Absence[]>([]);
  const [operators, setOperators] = useState<Operator[]>([]);
  const [form, setForm] = useState(empty);
  const [formOpen, setFormOpen] = useState(false);
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>("all");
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
    all: monthAbsences.length,
    vacation: monthAbsences.filter((a) => a.type === "vacation").length,
    permit: monthAbsences.filter((a) => a.type === "permit").length,
    sick: monthAbsences.filter((a) => a.type === "sick").length,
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
          <h1 className="text-xl font-semibold text-neutral-900">{t("nav.absences")}</h1>
          <p className="mt-0.5 text-sm text-neutral-500">
            {t("absences.subtitle", { month: mese })} ·{" "}
            {tn("absences.inMonth", monthAbsences.length)}
          </p>
        </div>
        <Button onClick={() => setFormOpen((v) => !v)} className="gap-1.5">
          <Icon name="plus" size={14} />
          {t("absences.add")}
        </Button>
      </div>

      {error && <Alert tone="danger">{error}</Alert>}

      {formOpen && (
        <Card title={t("absences.add")} className="max-w-md">
          <div className="space-y-3">
            <label className="block text-xs text-neutral-600">
              {t("absences.operator")}
              <Select
                className="mt-1"
                value={form.operator_id}
                onChange={(e) =>
                  setForm({ ...form, operator_id: Number(e.target.value) })
                }
              >
                <option value={0}>{t("absences.operatorPlaceholder")}</option>
                {operators.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
              </Select>
            </label>
            <label className="block text-xs text-neutral-600">
              {t("absences.type")}
              <Select
                className="mt-1"
                value={form.type}
                onChange={(e) => setForm({ ...form, type: e.target.value })}
              >
                {TYPE_KEYS.map((k) => (
                  <option key={k} value={k}>
                    {t(TYPE_META[k].label)}
                  </option>
                ))}
              </Select>
            </label>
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
                value={form.end_date}
                onChange={(e) => setForm({ ...form, end_date: e.target.value })}
              />
            </label>
            <Button
              onClick={save}
              disabled={!form.operator_id || !form.start_date || !form.end_date}
            >
              {t("absences.submit")}
            </Button>
          </div>
        </Card>
      )}

      <Card title={t("absences.timeline", { month: mese })}>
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
                        title={`${t(meta.label)}: ${a.start_date} → ${a.end_date}`}
                      >
                        <span className="truncate">{t(meta.label)}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
          {timelineOps.length === 0 && (
            <p className="py-4 text-center text-sm text-neutral-500">
              {t("absences.noneInMonth", { month: mese })}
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
            {t(FILTER_LABELS[f])} {counts[f]}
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
                  {tn("absences.days", daysCount)}
                </div>
              </div>
              <Badge className={`rounded-md ${meta.chip}`}>{t(meta.label)}</Badge>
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
                {t("common.delete")}
              </Button>
            </div>
          );
        })}
        {filtered.length === 0 && (
          <div className="px-4 py-8 text-center text-sm text-neutral-500">
            {t("absences.noneInFilter")}
          </div>
        )}
      </div>
    </PageScroll>
  );
}
