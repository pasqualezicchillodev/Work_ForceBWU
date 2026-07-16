import { useEffect, useState } from "react";
import { api, Assignment, Operator, PlanDetail, Team, ValidationResult } from "../api/client";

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

const TEAM_COLORS = ["bg-blue-100", "bg-green-100", "bg-amber-100", "bg-purple-100", "bg-pink-100"];

interface Props {
  detail: PlanDetail;
  teams: Team[];
  operators: Operator[];
  onChanged: () => void;
}

export default function ScheduleGrid({ detail, teams, operators, onChanged }: Props) {
  const [assignments, setAssignments] = useState<Assignment[]>(detail.assignments);
  const [editing, setEditing] = useState<{ opId: number; date: string } | null>(null);
  const [draft, setDraft] = useState({ team_id: 0, start_hour: 9, duration: 8 });
  const [validation, setValidation] = useState<ValidationResult | null>(null);
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => { setAssignments(detail.assignments); setDirty(false); setEditing(null); setValidation(null); setError(null); }, [detail]);

  const dates = datesOf(detail.plan);
  const planOps = operators.filter((o) => o.team_ids.some((t) => detail.plan.team_ids.includes(t)));
  const teamName = (id: number) => teams.find((t) => t.id === id)?.name ?? id;
  const teamColor = (id: number) =>
    TEAM_COLORS[detail.plan.team_ids.indexOf(id) % TEAM_COLORS.length];
  const cellOf = (opId: number, date: string) =>
    assignments.find((a) => a.operator_id === opId && a.date === date);

  const openEditor = (opId: number, date: string) => {
    const cur = cellOf(opId, date);
    setDraft(cur
      ? { team_id: cur.team_id, start_hour: cur.start_hour, duration: cur.end_hour - cur.start_hour }
      : { team_id: detail.plan.team_ids[0], start_hour: 9, duration: 8 });
    setEditing({ opId, date });
  };

  const applyDraft = (remove: boolean) => {
    if (!editing) return;
    const rest = assignments.filter(
      (a) => !(a.operator_id === editing.opId && a.date === editing.date));
    setAssignments(remove ? rest : [...rest, {
      operator_id: editing.opId, team_id: draft.team_id, date: editing.date,
      start_hour: draft.start_hour, end_hour: draft.start_hour + draft.duration }]);
    setEditing(null);
    setDirty(true);
  };

  const save = async () => {
    setError(null);
    const body = assignments.map(({ operator_id, team_id, date, start_hour, end_hour }) =>
      ({ operator_id, team_id, date, start_hour, end_hour }));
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
      {error && (
        <div className="rounded border border-red-300 bg-red-50 text-red-800 px-3 py-2 text-xs">{error}</div>
      )}
      <div className="flex items-center gap-3">
        <button className="rounded bg-blue-600 text-white px-3 py-1 disabled:opacity-50"
          onClick={save} disabled={!dirty}>Salva modifiche</button>
        {validation && (
          <span className="text-xs">
            {validation.violations.length === 0 && validation.gaps.length === 0
              ? "Nessuna violazione"
              : `${validation.violations.length} violazioni, ${validation.gaps.length} buchi`}
          </span>
        )}
      </div>
      {validation && validation.violations.length > 0 && (
        <div className="rounded border border-red-300 bg-red-50 p-2 text-xs space-y-1">
          {validation.violations.map((v, i) => (
            <div key={i}>⛔ {v.date} — {v.code}: {v.detail}</div>
          ))}
        </div>
      )}
      {validation && validation.gaps.length > 0 && (
        <div className="rounded border border-amber-300 bg-amber-50 p-2 text-xs space-y-1">
          {validation.gaps.map((g, i) => (
            <div key={i}>⚠️ {g.date} {g.hour}:00 {teamName(g.team_id)} — mancano {g.missing}
              {g.missing_skill > 0 && `, ${g.missing_skill} bilingue`}</div>
          ))}
        </div>
      )}
      <div className="overflow-x-auto">
        <table className="text-xs border-collapse">
          <thead>
            <tr>
              <th className="border px-2 py-1 bg-gray-50 sticky left-0">Operatore</th>
              {dates.map((d) => <th key={d} className="border px-2 py-1 bg-gray-50">{d.slice(5)}</th>)}
            </tr>
          </thead>
          <tbody>
            {planOps.map((op) => (
              <tr key={op.id}>
                <td className="border px-2 py-1 font-medium sticky left-0 bg-white">{op.name}</td>
                {dates.map((d) => {
                  const a = cellOf(op.id, d);
                  return (
                    <td key={d} className={`border px-1 py-1 cursor-pointer text-center min-w-16
                        ${a ? teamColor(a.team_id) : "hover:bg-gray-100"}`}
                      onClick={() => openEditor(op.id, d)}>
                      {a ? `${a.start_hour}–${a.end_hour} ${teamName(a.team_id)}` : ""}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {editing && (
        <div className="rounded border p-3 flex gap-2 items-end flex-wrap bg-gray-50">
          <span className="text-xs font-medium">
            {planOps.find((o) => o.id === editing.opId)?.name} — {editing.date}
          </span>
          <select className="border rounded px-2 py-1" value={draft.team_id}
            onChange={(e) => setDraft({ ...draft, team_id: Number(e.target.value) })}>
            {detail.plan.team_ids.map((id) => <option key={id} value={id}>{teamName(id)}</option>)}
          </select>
          <label>Inizio <input type="number" min={0} max={23} className="border rounded px-2 py-1 w-16"
            value={draft.start_hour}
            onChange={(e) => setDraft({ ...draft, start_hour: Number(e.target.value) })} /></label>
          <label>Durata <select className="border rounded px-2 py-1" value={draft.duration}
            onChange={(e) => setDraft({ ...draft, duration: Number(e.target.value) })}>
            {[4, 6, 8].map((h) => <option key={h} value={h}>{h}h</option>)}
          </select></label>
          <button className="rounded bg-blue-600 text-white px-3 py-1" onClick={() => applyDraft(false)}>Imposta</button>
          <button className="rounded bg-red-600 text-white px-3 py-1" onClick={() => applyDraft(true)}>Rimuovi</button>
          <button className="rounded border px-3 py-1" onClick={() => setEditing(null)}>Annulla</button>
        </div>
      )}
    </div>
  );
}
