import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, Plan, Team } from "../api/client";

const empty = { name: "", team_ids: [] as number[], start_date: "", end_date: "" };

export default function Dashboard() {
  const [plans, setPlans] = useState<Plan[]>([]);
  const [teams, setTeams] = useState<Team[]>([]);
  const [form, setForm] = useState(empty);
  const [running, setRunning] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = () => api<Plan[]>("/plans").then(setPlans);
  useEffect(() => { load(); api<Team[]>("/teams").then(setTeams); }, []);

  const create = async () => {
    setError(null);
    try {
      await api("/plans", { method: "POST", body: JSON.stringify(form) });
      setForm(empty); load();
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
    setForm((f) => ({ ...f, team_ids: f.team_ids.includes(id)
      ? f.team_ids.filter((t) => t !== id) : [...f.team_ids, id] }));

  return (
    <div className="space-y-4">
      <h2 className="text-lg font-semibold">Piani</h2>
      {error && <div className="rounded border border-red-300 bg-red-50 text-red-800 px-3 py-2 text-xs">{error}</div>}
      <div className="rounded border p-4 flex gap-2 items-end flex-wrap max-w-3xl">
        <input className="border rounded px-2 py-1" placeholder="Nome piano"
          value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        {teams.map((t) => (
          <label key={t.id}><input type="checkbox" checked={form.team_ids.includes(t.id)}
            onChange={() => toggleTeam(t.id)} /> {t.name}</label>
        ))}
        <input type="date" className="border rounded px-2 py-1" value={form.start_date}
          onChange={(e) => setForm({ ...form, start_date: e.target.value })} />
        <input type="date" className="border rounded px-2 py-1" value={form.end_date}
          onChange={(e) => setForm({ ...form, end_date: e.target.value })} />
        <button className="rounded bg-blue-600 text-white px-3 py-1" onClick={create}
          disabled={!form.name || !form.team_ids.length || !form.start_date || !form.end_date}>
          Crea piano
        </button>
      </div>
      <table className="w-full max-w-3xl text-left">
        <thead><tr className="border-b"><th>Nome</th><th>Periodo</th><th>Stato</th><th>Alert</th><th /></tr></thead>
        <tbody>
          {plans.map((p) => (
            <tr key={p.id} className="border-b">
              <td className="py-1"><Link className="text-blue-600" to={`/plans/${p.id}`}>{p.name}</Link></td>
              <td>{p.start_date} → {p.end_date}</td>
              <td>{p.status === "solved" ? "Generato" : "Bozza"}</td>
              <td>{p.alerts.length > 0
                ? <span className="rounded bg-red-100 text-red-700 px-2">{p.alerts.length}</span>
                : "—"}</td>
              <td className="text-right space-x-2">
                <button className="text-blue-600" onClick={() => run(p.id)} disabled={running === p.id}>
                  {running === p.id ? "In corso…" : "Genera"}
                </button>
                <button className="text-red-600"
                  onClick={() => { setError(null); api(`/plans/${p.id}`, { method: "DELETE" }).then(load).catch((e) => setError(e.message)); }}>Elimina</button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
