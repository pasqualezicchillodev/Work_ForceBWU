import { useEffect, useMemo, useState } from "react";
import { api, apiFetch, Coverage, Team } from "../api/client";
import {
  Alert,
  Button,
  Card,
  Icon,
  Input,
  PageScroll,
  Select,
} from "../components/ui";
import { dowName } from "../lib/format";
import { getLang, useT } from "../lib/i18n";
import { dowIndex, serviceWindow } from "../lib/planMath";

const DAYS = [0, 1, 2, 3, 4, 5, 6];

function datesBetween(from: string, to: string, weekdays: number[]): string[] {
  const out: string[] = [];
  const d = new Date(`${from}T00:00:00Z`);
  const end = new Date(`${to}T00:00:00Z`);
  while (d <= end) {
    const wd = (d.getUTCDay() + 6) % 7;
    if (weekdays.includes(wd)) out.push(d.toISOString().slice(0, 10));
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return out;
}

function tint(v: number): { bg: string; fg: string } {
  if (v === 0) return { bg: "bg-neutral-50", fg: "text-neutral-400" };
  if (v <= 2) return { bg: "bg-brand-50", fg: "text-brand-800" };
  if (v <= 3) return { bg: "bg-brand-100", fg: "text-brand-800" };
  if (v <= 4) return { bg: "bg-brand-200", fg: "text-brand-800" };
  return { bg: "bg-brand-300", fg: "text-brand-900" };
}

function pad(h: number) {
  return h < 10 ? `0${h}` : String(h);
}

export default function CoveragePage() {
  const t = useT();
  const [teams, setTeams] = useState<Team[]>([]);
  const [rows, setRows] = useState<Coverage[]>([]);
  const [teamId, setTeamId] = useState(0);
  const [form, setForm] = useState({
    from: "",
    to: "",
    weekdays: [0, 1, 2, 3, 4] as number[],
    hourFrom: 9,
    hourTo: 18,
    required: 1,
    requiredSkill: 0,
  });
  const [importResult, setImportResult] = useState<{
    imported: number;
    errors: string[];
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<{
    hour: number;
    dow: number;
  } | null>(null);
  const [editVal, setEditVal] = useState({ required: 1, requiredSkill: 0 });

  useEffect(() => {
    api<Team[]>("/teams").then(setTeams);
  }, []);
  const load = (id: number) => api<Coverage[]>(`/coverage?team_id=${id}`).then(setRows);
  useEffect(() => {
    if (teamId) load(teamId);
  }, [teamId]);

  const team = teams.find((tm) => tm.id === teamId);
  const { h0, h1 } = serviceWindow(team ? [team] : []);
  const rangeFrom = form.from || (rows[0]?.date ?? "");
  const rangeTo = form.to || (rows[rows.length - 1]?.date ?? "");

  const matrix = useMemo(() => {
    const inRange =
      rangeFrom && rangeTo
        ? rows.filter((r) => r.date >= rangeFrom && r.date <= rangeTo)
        : rows;
    const hours: number[] = [];
    for (let h = h0; h < h1; h++) hours.push(h);

    return hours.map((hour) => {
      const cells = DAYS.map((dow) => {
        const matching = inRange.filter(
          (r) => r.hour === hour && dowIndex(r.date) === dow,
        );
        if (matching.length === 0) return { value: 0, disagree: false, skill: 0 };
        const values = matching.map((r) => r.required);
        const skills = matching.map((r) => r.required_skill);
        const value = values[0];
        const disagree = values.some((v) => v !== value);
        const skill = skills[0] ?? 0;
        return { value, disagree, skill };
      });
      const skillVals = cells.map((c) => c.skill);
      const skillAgree = skillVals.every((s) => s === skillVals[0]);
      return {
        hour,
        cells,
        skillLabel: skillAgree
          ? skillVals[0] > 0
            ? String(skillVals[0])
            : "—"
          : "·",
      };
    });
  }, [rows, rangeFrom, rangeTo, h0, h1]);

  const apply = async () => {
    setError(null);
    try {
      const dates = datesBetween(form.from, form.to, form.weekdays);
      for (const date of dates)
        for (let hour = form.hourFrom; hour < form.hourTo; hour++)
          await api("/coverage", {
            method: "POST",
            body: JSON.stringify({
              team_id: teamId,
              date,
              hour,
              required: form.required,
              required_skill: form.requiredSkill,
            }),
          });
      load(teamId);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const applyCell = async (hour: number, dow: number) => {
    if (!rangeFrom || !rangeTo) return;
    setError(null);
    try {
      const dates = datesBetween(rangeFrom, rangeTo, [dow]);
      for (const date of dates)
        await api("/coverage", {
          method: "POST",
          body: JSON.stringify({
            team_id: teamId,
            date,
            hour,
            required: editVal.required,
            required_skill: editVal.requiredSkill,
          }),
        });
      setEditing(null);
      load(teamId);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const importCsv = async (file: File) => {
    setError(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await apiFetch("/coverage/import", {
        method: "POST",
        body: fd,
      });
      if (!res.ok) throw new Error(await res.text());
      setImportResult(await res.json());
      if (teamId) load(teamId);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const toggleDay = (d: number) =>
    setForm((f) => ({
      ...f,
      weekdays: f.weekdays.includes(d)
        ? f.weekdays.filter((x) => x !== d)
        : [...f.weekdays, d],
    }));

  return (
    <PageScroll className="space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-neutral-900">{t("coverage.title")}</h1>
          <p className="mt-0.5 text-sm text-neutral-500">{t("coverage.subtitle")}</p>
        </div>
        <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-neutral-300 bg-surface px-3 py-1.5 text-sm font-medium text-neutral-700 hover:bg-neutral-50">
          <Icon name="upload" size={14} />
          {t("coverage.importForecast")}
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
      </div>

      {error && <Alert tone="danger">{error}</Alert>}
      {importResult && (
        <p className="text-xs text-neutral-600">
          {t("import.done", { n: importResult.imported })}
          {importResult.errors.length > 0 &&
            t("import.errors", { errors: importResult.errors.join("; ") })}
        </p>
      )}

      <div className="flex items-start gap-5">
        <div className="min-w-0 flex-1 space-y-3">
          <label className="block max-w-xs text-xs text-neutral-600">
            {t("common.team")}
            <Select
              className="mt-1"
              value={teamId}
              onChange={(e) => setTeamId(Number(e.target.value))}
            >
              <option value={0}>{t("coverage.teamPlaceholder")}</option>
              {teams.map((tm) => (
                <option key={tm.id} value={tm.id}>
                  {tm.name}
                </option>
              ))}
            </Select>
          </label>

          {teamId > 0 && (
            <div className="overflow-x-auto rounded-xl border border-neutral-200 bg-surface shadow-card">
              <div
                className="grid text-xs"
                style={{
                  gridTemplateColumns: `72px repeat(7, minmax(56px, 1fr)) 56px`,
                  minWidth: 72 + 8 * 56,
                }}
              >
                <div className="border-b border-neutral-200 bg-neutral-50 px-2 py-2 font-medium text-neutral-500">
                  {t("common.hour")}
                </div>
                {DAYS.map((d) => (
                  <div
                    key={d}
                    className="border-b border-l border-neutral-200 bg-neutral-50 px-1 py-2 text-center font-medium text-neutral-500"
                  >
                    {dowName(d)}
                  </div>
                ))}
                <div className="border-b border-l border-neutral-200 bg-neutral-50 px-1 py-2 text-center font-medium text-neutral-500">
                  {t("coverage.bilShort")}
                </div>

                {matrix.map((row) => (
                  <div key={row.hour} className="contents">
                    <div className="border-b border-neutral-100 px-2 py-1.5 font-medium tabular-nums text-neutral-700">
                      {pad(row.hour)}:00
                    </div>
                    {row.cells.map((cell, dow) => {
                      const tone = tint(cell.value);
                      const closed = team?.service_hours[
                        ["mon", "tue", "wed", "thu", "fri", "sat", "sun"][dow]
                      ] == null;
                      return (
                        <button
                          key={dow}
                          type="button"
                          disabled={closed}
                          onClick={() => {
                            setEditing({ hour: row.hour, dow });
                            setEditVal({
                              required: cell.value || form.required,
                              requiredSkill: cell.skill || form.requiredSkill,
                            });
                          }}
                          className={`border-b border-l border-neutral-100 px-1 py-1.5 text-center tabular-nums ${tone.bg} ${tone.fg} ${
                            closed ? "cursor-default opacity-40" : "hover:ring-2 hover:ring-inset hover:ring-brand-400"
                          }`}
                        >
                          {closed ? "—" : cell.value === 0 ? "—" : cell.value}
                          {cell.disagree && !closed && (
                            <span className="ml-0.5 text-[9px]">·</span>
                          )}
                        </button>
                      );
                    })}
                    <div className="border-b border-l border-neutral-100 px-1 py-1.5 text-center text-neutral-600">
                      {row.skillLabel}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {editing && (
            <Card title={t("coverage.edit", { day: dowName(editing.dow, true), hour: pad(editing.hour) })}>
              <div className="flex flex-wrap items-end gap-3">
                <label className="text-xs text-neutral-600">
                  {t("common.required")}
                  <Input
                    type="number"
                    min={0}
                    className="mt-1 w-24"
                    value={editVal.required}
                    onChange={(e) =>
                      setEditVal({ ...editVal, required: Number(e.target.value) })
                    }
                  />
                </label>
                <label className="text-xs text-neutral-600">
                  {t("common.bilingual")}
                  <Input
                    type="number"
                    min={0}
                    className="mt-1 w-24"
                    value={editVal.requiredSkill}
                    onChange={(e) =>
                      setEditVal({
                        ...editVal,
                        requiredSkill: Number(e.target.value),
                      })
                    }
                  />
                </label>
                <Button size="sm" onClick={() => applyCell(editing.hour, editing.dow)}>
                  {t("coverage.applyDates")}
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => setEditing(null)}
                >
                  {t("common.cancel")}
                </Button>
              </div>
              <p className="mt-2 text-[11px] text-neutral-500">
                {t("coverage.cellHint", {
                  day: getLang() === "it" ? dowName(editing.dow, true).toLowerCase() : dowName(editing.dow, true),
                })}
              </p>
            </Card>
          )}
        </div>

        {teamId > 0 && (
          <Card title={t("coverage.bulk")} className="w-[300px] shrink-0">
            <div className="space-y-3">
              <label className="block text-xs text-neutral-600">
                {t("common.from")}
                <Input
                  type="date"
                  className="mt-1"
                  value={form.from}
                  onChange={(e) => setForm({ ...form, from: e.target.value })}
                />
              </label>
              <label className="block text-xs text-neutral-600">
                {t("common.to")}
                <Input
                  type="date"
                  className="mt-1"
                  value={form.to}
                  onChange={(e) => setForm({ ...form, to: e.target.value })}
                />
              </label>
              <div className="flex flex-wrap gap-1.5">
                {DAYS.map((d) => {
                  const on = form.weekdays.includes(d);
                  return (
                    <button
                      key={d}
                      type="button"
                      onClick={() => toggleDay(d)}
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                        on
                          ? "bg-brand-600 text-white"
                          : "bg-neutral-100 text-neutral-600"
                      }`}
                    >
                      {dowName(d)}
                    </button>
                  );
                })}
              </div>
              <div className="grid grid-cols-2 gap-2">
                <label className="text-xs text-neutral-600">
                  {t("coverage.hourFrom")}
                  <Input
                    type="number"
                    min={0}
                    max={23}
                    className="mt-1"
                    value={form.hourFrom}
                    onChange={(e) =>
                      setForm({ ...form, hourFrom: Number(e.target.value) })
                    }
                  />
                </label>
                <label className="text-xs text-neutral-600">
                  {t("coverage.hourTo")}
                  <Input
                    type="number"
                    min={1}
                    max={24}
                    className="mt-1"
                    value={form.hourTo}
                    onChange={(e) =>
                      setForm({ ...form, hourTo: Number(e.target.value) })
                    }
                  />
                </label>
                <label className="text-xs text-neutral-600">
                  {t("common.required")}
                  <Input
                    type="number"
                    min={0}
                    className="mt-1"
                    value={form.required}
                    onChange={(e) =>
                      setForm({ ...form, required: Number(e.target.value) })
                    }
                  />
                </label>
                <label className="text-xs text-neutral-600">
                  {t("common.bilingual")}
                  <Input
                    type="number"
                    min={0}
                    className="mt-1"
                    value={form.requiredSkill}
                    onChange={(e) =>
                      setForm({ ...form, requiredSkill: Number(e.target.value) })
                    }
                  />
                </label>
              </div>
              <Button
                className="w-full"
                onClick={apply}
                disabled={!form.from || !form.to}
              >
                {t("coverage.applyPeriod")}
              </Button>
            </div>
          </Card>
        )}
      </div>
    </PageScroll>
  );
}
