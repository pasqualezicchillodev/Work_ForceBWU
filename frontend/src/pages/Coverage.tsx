import { useEffect, useState } from "react";
import { api, Coverage, Team } from "../api/client";
import { Alert, Button, Card, Checkbox, Input, Select, Table, TCell, TH, THead, TRow } from "../components/ui";
import { formatDate, formatHour } from "../lib/format";

const DAYS: [number, string][] = [[0, "Lun"], [1, "Mar"], [2, "Mer"], [3, "Gio"],
  [4, "Ven"], [5, "Sab"], [6, "Dom"]];

function datesBetween(from: string, to: string, weekdays: number[]): string[] {
  const out: string[] = [];
  const d = new Date(`${from}T00:00:00Z`);
  const end = new Date(`${to}T00:00:00Z`);
  while (d <= end) {
    const wd = (d.getUTCDay() + 6) % 7; // getUTCDay: 0=dom → 0=lun
    if (weekdays.includes(wd)) out.push(d.toISOString().slice(0, 10));
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return out;
}

export default function CoveragePage() {
  const [teams, setTeams] = useState<Team[]>([]);
  const [rows, setRows] = useState<Coverage[]>([]);
  const [teamId, setTeamId] = useState(0);
  const [form, setForm] = useState({ from: "", to: "", weekdays: [0, 1, 2, 3, 4] as number[],
    hourFrom: 9, hourTo: 18, required: 1, requiredSkill: 0 });
  const [importResult, setImportResult] = useState<{ imported: number; errors: string[] } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => { api<Team[]>("/teams").then(setTeams); }, []);
  const load = (id: number) =>
    api<Coverage[]>(`/coverage?team_id=${id}`).then(setRows);
  useEffect(() => { if (teamId) load(teamId); }, [teamId]);

  const apply = async () => {
    setError(null);
    try {
      const dates = datesBetween(form.from, form.to, form.weekdays);
      for (const date of dates)
        for (let hour = form.hourFrom; hour < form.hourTo; hour++)
          await api("/coverage", { method: "POST", body: JSON.stringify({
            team_id: teamId, date, hour,
            required: form.required, required_skill: form.requiredSkill }) });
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
      const res = await fetch("http://localhost:8000/api/coverage/import", { method: "POST", body: fd });
      if (!res.ok) throw new Error(await res.text());
      setImportResult(await res.json());
      if (teamId) load(teamId);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const toggleDay = (d: number) => setForm((f) => ({ ...f,
    weekdays: f.weekdays.includes(d) ? f.weekdays.filter((x) => x !== d) : [...f.weekdays, d] }));

  return (
    <div className="space-y-4">
      <h2 className="text-lg font-semibold">Coperture minime</h2>
      {error && <Alert tone="danger">{error}</Alert>}
      <div className="flex gap-4 items-center">
        <div className="w-40">
          <Select value={teamId}
            onChange={(e) => setTeamId(Number(e.target.value))}>
            <option value={0}>Team…</option>
            {teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </Select>
        </div>
        <label className="inline-flex items-center justify-center rounded-md border border-neutral-300 bg-white px-3 py-1.5 text-sm font-medium text-neutral-700 hover:bg-neutral-50 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 focus-visible:ring-offset-2">
          Importa CSV forecast
          <input type="file" accept=".csv" className="hidden"
            onChange={(e) => e.target.files && importCsv(e.target.files[0])} />
        </label>
        {importResult && (
          <span className="text-xs text-neutral-600">
            Importate {importResult.imported} righe
            {importResult.errors.length > 0 && ` — errori: ${importResult.errors.join("; ")}`}
          </span>
        )}
      </div>
      {teamId > 0 && (
        <>
          <Card className="max-w-3xl">
            <div className="space-y-3">
              <div className="flex gap-2 items-center flex-wrap">
                <div className="w-40">
                  <Input type="date" value={form.from}
                    onChange={(e) => setForm({ ...form, from: e.target.value })} />
                </div>
                <span>→</span>
                <div className="w-40">
                  <Input type="date" value={form.to}
                    onChange={(e) => setForm({ ...form, to: e.target.value })} />
                </div>
                {DAYS.map(([d, l]) => (
                  <Checkbox key={d} label={l} checked={form.weekdays.includes(d)}
                    onChange={() => toggleDay(d)} />
                ))}
              </div>
              <div className="flex gap-4 items-center flex-wrap">
                <label className="flex items-center gap-2 text-neutral-700">Dalle
                  <div className="w-16">
                    <Input type="number" min={0} max={23}
                      value={form.hourFrom} onChange={(e) => setForm({ ...form, hourFrom: Number(e.target.value) })} />
                  </div>
                </label>
                <label className="flex items-center gap-2 text-neutral-700">Alle
                  <div className="w-16">
                    <Input type="number" min={1} max={24}
                      value={form.hourTo} onChange={(e) => setForm({ ...form, hourTo: Number(e.target.value) })} />
                  </div>
                </label>
                <label className="flex items-center gap-2 text-neutral-700">Richiesti
                  <div className="w-16">
                    <Input type="number" min={0}
                      value={form.required} onChange={(e) => setForm({ ...form, required: Number(e.target.value) })} />
                  </div>
                </label>
                <label className="flex items-center gap-2 text-neutral-700">Di cui bilingue
                  <div className="w-16">
                    <Input type="number" min={0}
                      value={form.requiredSkill} onChange={(e) => setForm({ ...form, requiredSkill: Number(e.target.value) })} />
                  </div>
                </label>
                <Button onClick={apply} disabled={!form.from || !form.to}>Applica</Button>
              </div>
            </div>
          </Card>
          <Table className="max-w-2xl">
            <THead>
              <TRow><TH>Data</TH><TH>Fascia</TH><TH>Richiesti</TH><TH>Bilingue</TH><TH /></TRow>
            </THead>
            <tbody>
              {rows.map((r) => (
                <TRow key={r.id}>
                  <TCell>{formatDate(r.date)}</TCell>
                  <TCell>{formatHour(r.hour)}–{formatHour(r.hour + 1)}</TCell>
                  <TCell>{r.required}</TCell>
                  <TCell>{r.required_skill}</TCell>
                  <TCell className="text-right">
                    <Button variant="ghost" size="sm" className="text-danger-600 hover:bg-danger-50"
                      onClick={() => { setError(null); api(`/coverage/${r.id}`, { method: "DELETE" }).then(() => load(teamId)).catch((e) => setError(e.message)); }}>
                      Elimina
                    </Button>
                  </TCell>
                </TRow>
              ))}
            </tbody>
          </Table>
        </>
      )}
    </div>
  );
}
