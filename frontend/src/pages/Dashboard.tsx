import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, Plan, Team } from "../api/client";
import { Alert, Badge, Button, Checkbox, Input, SidePanel, Table, TCell, TH, THead, TRow } from "../components/ui";
import { formatDayMonth } from "../lib/format";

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
      {error && <Alert tone="danger">{error}</Alert>}
      <div className="flex items-start gap-6">
        <SidePanel title="Crea piano">
          <div className="space-y-3">
            <Input placeholder="Nome piano"
              value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            <div className="space-y-1.5">
              {teams.map((t) => (
                <Checkbox key={t.id} label={t.name} checked={form.team_ids.includes(t.id)}
                  onChange={() => toggleTeam(t.id)} />
              ))}
            </div>
            <label className="block text-xs text-neutral-600">Dal
              <Input type="date" className="mt-1" value={form.start_date}
                onChange={(e) => setForm({ ...form, start_date: e.target.value })} />
            </label>
            <label className="block text-xs text-neutral-600">Al
              <Input type="date" className="mt-1" value={form.end_date}
                onChange={(e) => setForm({ ...form, end_date: e.target.value })} />
            </label>
            <Button onClick={create}
              disabled={!form.name || !form.team_ids.length || !form.start_date || !form.end_date}>
              Crea piano
            </Button>
          </div>
        </SidePanel>
        <div className="min-w-0 flex-1">
          <Table>
            <THead>
              <TRow><TH>Nome</TH><TH>Periodo</TH><TH>Stato</TH><TH>Alert</TH><TH /></TRow>
            </THead>
            <tbody>
              {plans.map((p) => (
                <TRow key={p.id}>
                  <TCell><Link className="text-brand-600" to={`/plans/${p.id}`}>{p.name}</Link></TCell>
                  <TCell>{formatDayMonth(p.start_date)} → {formatDayMonth(p.end_date)}</TCell>
                  <TCell><Badge tone={p.status === "solved" ? "success" : "neutral"}>
                    {p.status === "solved" ? "Generato" : "Bozza"}
                  </Badge></TCell>
                  <TCell>{p.alerts.length > 0
                    ? <Badge tone="danger">{p.alerts.length}</Badge>
                    : "—"}</TCell>
                  <TCell className="text-right space-x-2">
                    <Button variant="ghost" size="sm" className="text-brand-600 hover:bg-brand-50"
                      onClick={() => run(p.id)} disabled={running === p.id}>
                      {running === p.id ? "In corso…" : "Genera"}
                    </Button>
                    <Button variant="ghost" size="sm" className="text-danger-600 hover:bg-danger-50"
                      onClick={() => { setError(null); api(`/plans/${p.id}`, { method: "DELETE" }).then(load).catch((e) => setError(e.message)); }}>Elimina</Button>
                  </TCell>
                </TRow>
              ))}
            </tbody>
          </Table>
        </div>
      </div>
    </div>
  );
}
