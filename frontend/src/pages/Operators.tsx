import { useEffect, useState } from "react";
import { api, Operator, Team } from "../api/client";

const empty = { name: "", weekly_hours: 40, max_days_per_week: 5,
  overtime_allowed: false, max_overtime_hours: 0, skills: "", team_ids: [] as number[] };

export default function Operators() {
  const [operators, setOperators] = useState<Operator[]>([]);
  const [teams, setTeams] = useState<Team[]>([]);
  const [form, setForm] = useState(empty);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = () => api<Operator[]>("/operators").then(setOperators);
  useEffect(() => { load(); api<Team[]>("/teams").then(setTeams); }, []);

  const save = async () => {
    setError(null);
    try {
      const body = JSON.stringify({
        ...form,
        skills: form.skills.split(",").map((s) => s.trim()).filter(Boolean),
      });
      if (editingId) await api(`/operators/${editingId}`, { method: "PUT", body });
      else await api("/operators", { method: "POST", body });
      setForm(empty); setEditingId(null); load();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const edit = (o: Operator) => {
    setEditingId(o.id);
    setForm({ ...o, skills: o.skills.join(", ") });
  };

  const toggleTeam = (id: number) =>
    setForm((f) => ({ ...f, team_ids: f.team_ids.includes(id)
      ? f.team_ids.filter((t) => t !== id) : [...f.team_ids, id] }));

  return (
    <div className="space-y-4">
      <h2 className="text-lg font-semibold">Operatori</h2>
      {error && <div className="rounded border border-red-300 bg-red-50 text-red-800 px-3 py-2 text-xs">{error}</div>}
      <div className="rounded border p-4 space-y-2 max-w-xl">
        <input className="border rounded px-2 py-1 w-full" placeholder="Nome"
          value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        <div className="flex gap-2 items-center flex-wrap">
          <label>Ore/sett <input type="number" className="border rounded px-2 py-1 w-16"
            value={form.weekly_hours}
            onChange={(e) => setForm({ ...form, weekly_hours: Number(e.target.value) })} /></label>
          <label>Max giorni <input type="number" className="border rounded px-2 py-1 w-14"
            value={form.max_days_per_week}
            onChange={(e) => setForm({ ...form, max_days_per_week: Number(e.target.value) })} /></label>
          <label><input type="checkbox" checked={form.overtime_allowed}
            onChange={(e) => setForm({ ...form, overtime_allowed: e.target.checked })} /> Straordinario</label>
          {form.overtime_allowed && (
            <label>Max extra <input type="number" className="border rounded px-2 py-1 w-14"
              value={form.max_overtime_hours}
              onChange={(e) => setForm({ ...form, max_overtime_hours: Number(e.target.value) })} /></label>
          )}
        </div>
        <input className="border rounded px-2 py-1 w-full" placeholder="Skill (es. english)"
          value={form.skills} onChange={(e) => setForm({ ...form, skills: e.target.value })} />
        <div className="flex gap-3 flex-wrap">
          {teams.map((t) => (
            <label key={t.id}><input type="checkbox" checked={form.team_ids.includes(t.id)}
              onChange={() => toggleTeam(t.id)} /> {t.name}</label>
          ))}
        </div>
        <button className="rounded bg-blue-600 text-white px-3 py-1" onClick={save} disabled={!form.name}>
          {editingId ? "Aggiorna" : "Crea"}
        </button>
      </div>
      <table className="w-full max-w-2xl text-left">
        <thead><tr className="border-b"><th>Nome</th><th>Ore</th><th>Skill</th><th>Team</th><th /></tr></thead>
        <tbody>
          {operators.map((o) => (
            <tr key={o.id} className="border-b">
              <td className="py-1">{o.name}</td>
              <td>{o.weekly_hours}h{o.overtime_allowed ? ` +${o.max_overtime_hours}` : ""}</td>
              <td>{o.skills.join(", ") || "—"}</td>
              <td>{o.team_ids.map((id) => teams.find((t) => t.id === id)?.name).join(", ")}</td>
              <td className="text-right space-x-2">
                <button className="text-blue-600" onClick={() => edit(o)}>Modifica</button>
                <button className="text-red-600"
                  onClick={() => { setError(null); api(`/operators/${o.id}`, { method: "DELETE" }).then(load).catch((e) => setError(e.message)); }}>Elimina</button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
