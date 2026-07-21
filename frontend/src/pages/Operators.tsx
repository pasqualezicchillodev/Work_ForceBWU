import { useEffect, useState } from "react";
import { api, Operator, Team } from "../api/client";
import { Alert, Badge, Button, Checkbox, Input, Select, SidePanel, Table, TCell, TH, THead, TRow } from "../components/ui";

const empty = { name: "", daily_hours: 8, max_days_per_week: 5,
  overtime_allowed: false, skills: "", team_ids: [] as number[] };

const DAILY_HOURS_OPTIONS = [
  { value: 4, label: "4" },
  { value: 6, label: "6" },
  { value: 8, label: "8" },
];

export default function Operators() {
  const [operators, setOperators] = useState<Operator[]>([]);
  const [teams, setTeams] = useState<Team[]>([]);
  const [form, setForm] = useState(empty);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [panelOpen, setPanelOpen] = useState(true);
  const [importResult, setImportResult] = useState<{ imported: number; errors: string[] } | null>(null);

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
    setPanelOpen(true);
    setEditingId(o.id);
    setForm({
      name: o.name,
      daily_hours: o.daily_hours,
      max_days_per_week: o.max_days_per_week,
      overtime_allowed: o.overtime_allowed,
      skills: o.skills.join(", "),
      team_ids: o.team_ids,
    });
  };

  const toggleTeam = (id: number) =>
    setForm((f) => ({ ...f, team_ids: f.team_ids.includes(id)
      ? f.team_ids.filter((t) => t !== id) : [...f.team_ids, id] }));

  const importCsv = async (file: File) => {
    setError(null); setImportResult(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("http://localhost:8000/api/operators/import", { method: "POST", body: fd });
      if (!res.ok) throw new Error(await res.text());
      setImportResult(await res.json());
      load();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <div className="space-y-4">
      <h2 className="text-lg font-semibold">Operatori</h2>
      {error && <Alert tone="danger">{error}</Alert>}
      <div className="flex items-start gap-6">
        <SidePanel title={editingId ? "Modifica operatore" : "Nuovo operatore"}
          open={panelOpen} onOpenChange={setPanelOpen}>
        <div className="space-y-3">
          <Input placeholder="Nome"
            value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          <div className="flex gap-4 items-center flex-wrap">
            <label className="flex items-center gap-2 text-neutral-700">
              Ore giornaliere
              <div className="w-20">
                <Select options={DAILY_HOURS_OPTIONS}
                  value={form.daily_hours}
                  onChange={(e) => setForm({ ...form, daily_hours: Number(e.target.value) })} />
              </div>
            </label>
            <label className="flex items-center gap-2 text-neutral-700">
              Max giorni
              <div className="w-16">
                <Input type="number"
                  value={form.max_days_per_week}
                  onChange={(e) => setForm({ ...form, max_days_per_week: Number(e.target.value) })} />
              </div>
            </label>
            <Checkbox label="Straordinario consentito" checked={form.overtime_allowed}
              onChange={(e) => setForm({ ...form, overtime_allowed: e.target.checked })} />
          </div>
          <Input placeholder="Skill (es. english)"
            value={form.skills} onChange={(e) => setForm({ ...form, skills: e.target.value })} />
          <div className="flex gap-3 flex-wrap">
            {teams.map((t) => (
              <Checkbox key={t.id} label={t.name} checked={form.team_ids.includes(t.id)}
                onChange={() => toggleTeam(t.id)} />
            ))}
          </div>
          <Button onClick={save} disabled={!form.name}>
            {editingId ? "Aggiorna" : "Crea"}
          </Button>
          <div className="space-y-2 border-t border-neutral-200 pt-3">
            <label className="inline-flex cursor-pointer items-center justify-center rounded-md
              border border-neutral-300 bg-white px-3 py-1.5 text-sm font-medium text-neutral-700
              hover:bg-neutral-50 focus-visible:outline-none focus-visible:ring-2
              focus-visible:ring-brand-600 focus-visible:ring-offset-2">
              Importa CSV operatori
              <input type="file" accept=".csv" className="hidden"
                onChange={(e) => { if (e.target.files) { importCsv(e.target.files[0]); e.target.value = ""; } }} />
            </label>
            {importResult && (
              <p className="text-xs text-neutral-600">
                Importate {importResult.imported} righe
                {importResult.errors.length > 0 && ` — errori: ${importResult.errors.join("; ")}`}
              </p>
            )}
          </div>
        </div>
        </SidePanel>
        <div className="min-w-0 flex-1">
          <Table>
            <THead>
              <TRow><TH>Nome</TH><TH>Ore</TH><TH>Skill</TH><TH>Team</TH><TH /></TRow>
            </THead>
            <tbody>
              {operators.map((o) => (
                <TRow key={o.id}>
                  <TCell>{o.name}</TCell>
                  <TCell>
                    <div className="flex items-center gap-1.5">
                      {o.daily_hours}h/g
                      {o.overtime_allowed && <Badge tone="warning">straordinari</Badge>}
                    </div>
                  </TCell>
                  <TCell>{o.skills.join(", ") || "—"}</TCell>
                  <TCell>{o.team_ids.map((id) => teams.find((t) => t.id === id)?.name).join(", ")}</TCell>
                  <TCell className="text-right space-x-2">
                    <Button variant="ghost" size="sm" onClick={() => edit(o)}>Modifica</Button>
                    <Button variant="ghost" size="sm" className="text-danger-600 hover:bg-danger-50"
                      onClick={() => { setError(null); api(`/operators/${o.id}`, { method: "DELETE" }).then(load).catch((e) => setError(e.message)); }}>Elimina</Button>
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
