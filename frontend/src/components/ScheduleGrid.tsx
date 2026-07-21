import { useEffect, useState } from "react";
import { api, Assignment, Operator, PlanDetail, Team, ValidationResult } from "../api/client";
import { Alert, Button, Card, Input, Select } from "./ui";
import { formatDate, formatDateShort } from "../lib/format";

function datesOf(plan: PlanDetail["plan"]): string[] {
  const out: string[] = [];
  const d = new Date(`${plan.start_date}T00:00:00Z`);
  const end = new Date(`${plan.end_date}T00:00:00Z`);
  while (d <= end) {
    out.push(d.toISOString().slice(0, 10));
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return out;
}

// Soft team tints on the design-system palette (brand + semantic scales),
// replacing the old stock blue/green/amber/purple/pink backgrounds.
// Solid chip colors, rotated per team. Every stop is a 600/700 so white
// chip text stays readable.
const TEAM_TINTS = [
  "bg-brand-600",
  "bg-info-700",
  "bg-success-700",
  "bg-brand-800",
  "bg-warning-700",
];

interface Props {
  detail: PlanDetail;
  teams: Team[];
  operators: Operator[];
  onChanged: () => void;
}

export default function ScheduleGrid({ detail, teams, operators, onChanged }: Props) {
  const [assignments, setAssignments] = useState<Assignment[]>(detail.assignments);
  const [editing, setEditing] = useState<{ opId: number; date: string } | null>(null);
  const [draft, setDraft] = useState({ team_id: 0, start_hour: 9, duration: 8, break_offset: 4 });
  const [validation, setValidation] = useState<ValidationResult | null>(null);
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => { setAssignments(detail.assignments); setDirty(false); setEditing(null); setValidation(null); setError(null); }, [detail]);

  const dates = datesOf(detail.plan);
  const planOps = operators.filter((o) => o.team_ids.some((t) => detail.plan.team_ids.includes(t)));
  const teamName = (id: number) => teams.find((t) => t.id === id)?.name ?? id;
  const teamTint = (id: number) =>
    TEAM_TINTS[detail.plan.team_ids.indexOf(id) % TEAM_TINTS.length];
  const cellOf = (opId: number, date: string) =>
    assignments.find((a) => a.operator_id === opId && a.date === date);

  // Missing severity counts as error (retro-compat with older backends).
  const errors = validation?.violations.filter((v) => v.severity !== "warning") ?? [];
  const warnings = validation?.violations.filter((v) => v.severity === "warning") ?? [];

  const openEditor = (opId: number, date: string) => {
    const cur = cellOf(opId, date);
    // Default shift length = the edited row's operator daily_hours (manual
    // 4/6/8 override stays possible; validation flags duration_mismatch).
    const op = planOps.find((o) => o.id === opId);
    setDraft(cur
      ? { team_id: cur.team_id, start_hour: cur.start_hour, duration: cur.end_hour - cur.start_hour - (cur.break_hour != null ? 1 : 0),
          break_offset: cur.break_hour != null ? cur.break_hour - cur.start_hour : 4 }
      : { team_id: detail.plan.team_ids[0], start_hour: 9, duration: op?.daily_hours ?? 8, break_offset: 4 });
    setEditing({ opId, date });
  };

  const applyDraft = (remove: boolean) => {
    if (!editing) return;
    const rest = assignments.filter(
      (a) => !(a.operator_id === editing.opId && a.date === editing.date));
    const hasBreak = draft.duration === 8;
    const end_hour = draft.start_hour + draft.duration + (hasBreak ? 1 : 0);
    const break_hour = hasBreak ? draft.start_hour + draft.break_offset : null;
    setAssignments(remove ? rest : [...rest, {
      operator_id: editing.opId, team_id: draft.team_id, date: editing.date,
      start_hour: draft.start_hour, end_hour, break_hour }]);
    setEditing(null);
    setDirty(true);
  };

  const save = async () => {
    setError(null);
    const body = assignments.map(({ operator_id, team_id, date, start_hour, end_hour, break_hour }) =>
      ({ operator_id, team_id, date, start_hour, end_hour, break_hour: break_hour ?? null }));
    try {
      const res = await api<ValidationResult>(`/plans/${detail.plan.id}/assignments`,
        { method: "PUT", body: JSON.stringify(body) });
      setValidation(res);
      setDirty(false);
      onChanged();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <div className="space-y-3">
      {error && <Alert tone="danger" className="text-xs">{error}</Alert>}
      <div className="flex items-center gap-3">
        <Button size="sm" onClick={save} disabled={!dirty}>Salva modifiche</Button>
        {validation && (
          <span className="text-xs text-neutral-600">
            {errors.length === 0 && warnings.length === 0 && validation.gaps.length === 0
              ? "Nessuna violazione"
              : `${errors.length} violazioni, ${warnings.length} avvisi, ${validation.gaps.length} buchi`}
          </span>
        )}
      </div>
      {errors.length > 0 && (
        <Alert tone="danger" className="text-xs space-y-1">
          <div className="font-semibold">Violazioni</div>
          {errors.map((v, i) => (
            <div key={i}>{formatDate(v.date)} — {v.code}: {v.detail}</div>
          ))}
        </Alert>
      )}
      {warnings.length > 0 && (
        <Alert tone="warning" className="text-xs space-y-1">
          <div className="font-semibold">Straordinari da confermare</div>
          {warnings.map((v, i) => (
            <div key={i}>{formatDate(v.date)} — {v.code}: {v.detail}</div>
          ))}
        </Alert>
      )}
      {validation && validation.gaps.length > 0 && (
        <Alert tone="warning" className="text-xs space-y-1">
          <div className="font-semibold">Buchi di copertura</div>
          {validation.gaps.map((g, i) => (
            <div key={i}>{formatDate(g.date)} {g.hour}:00 {teamName(g.team_id)} — mancano {g.missing}
              {g.missing_skill > 0 && `, ${g.missing_skill} bilingue`}</div>
          ))}
        </Alert>
      )}
      <Card>
        <div className="overflow-x-auto">
          <table className="text-sm border-collapse">
            <thead>
              <tr>
                <th className="border border-neutral-200 bg-neutral-50 px-3 py-2 text-left font-medium text-neutral-500 sticky left-0 z-10">Operatore</th>
                {dates.map((d) => (
                  <th key={d} className="border border-neutral-200 bg-neutral-50 px-3 py-2 font-medium text-neutral-500">{formatDateShort(d)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {planOps.map((op) => (
                <tr key={op.id}>
                  <td className="border border-neutral-200 bg-white px-3 py-2 font-medium text-neutral-800 whitespace-nowrap sticky left-0 z-10">{op.name}</td>
                  {dates.map((d) => {
                    const a = cellOf(op.id, d);
                    return (
                      <td key={d} className="border border-neutral-200 px-1.5 py-1.5 cursor-pointer align-middle min-w-28 whitespace-nowrap
                          transition-colors hover:bg-neutral-100"
                        onClick={() => openEditor(op.id, d)}>
                        {a && (
                          <div className={`rounded-md px-2 py-1.5 text-center font-medium text-white ${teamTint(a.team_id)}`}>
                            {`${a.start_hour}-${a.end_hour}${a.break_hour != null ? ` (☕${a.break_hour})` : ""}`}
                            {/* Team name only earns its space when the plan spans more than one. */}
                            {detail.plan.team_ids.length > 1 && (
                              <span className="ml-1 opacity-80">{teamName(a.team_id)}</span>
                            )}
                          </div>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
      {editing && (
        <Card title={`${planOps.find((o) => o.id === editing.opId)?.name ?? ""} — ${formatDate(editing.date)}`}>
          <div className="flex gap-3 items-end flex-wrap">
            <label className="w-40 text-xs text-neutral-600">Team
              <Select className="mt-1" value={draft.team_id}
                onChange={(e) => setDraft({ ...draft, team_id: Number(e.target.value) })}
                options={detail.plan.team_ids.map((id) => ({ value: id, label: String(teamName(id)) }))} />
            </label>
            <label className="w-20 text-xs text-neutral-600">Inizio
              <Input type="number" min={0} max={23} className="mt-1"
                value={draft.start_hour}
                onChange={(e) => setDraft({ ...draft, start_hour: Number(e.target.value) })} />
            </label>
            <label className="w-24 text-xs text-neutral-600">Durata
              <Select className="mt-1" value={draft.duration}
                onChange={(e) => setDraft({ ...draft, duration: Number(e.target.value) })}
                options={[4, 6, 8].map((h) => ({ value: h, label: `${h}h` }))} />
            </label>
            {draft.duration === 8 && (
              <label className="w-28 text-xs text-neutral-600">Pausa dopo
                <Select className="mt-1" value={draft.break_offset}
                  onChange={(e) => setDraft({ ...draft, break_offset: Number(e.target.value) })}
                  options={[3, 4, 5].map((h) => ({ value: h, label: `${h}h` }))} />
              </label>
            )}
            <Button size="sm" onClick={() => applyDraft(false)}>Imposta</Button>
            <Button size="sm" variant="danger" onClick={() => applyDraft(true)}>Rimuovi</Button>
            <Button size="sm" variant="secondary" onClick={() => setEditing(null)}>Annulla</Button>
          </div>
        </Card>
      )}
    </div>
  );
}
