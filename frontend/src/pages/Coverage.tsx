import { useEffect, useState } from "react";
import { api, Coverage, Team } from "../api/client";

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
      {error && <div className="rounded border border-red-300 bg-red-50 text-red-800 px-3 py-2 text-xs">{error}</div>}
      <div className="flex gap-4 items-center">
        <select className="border rounded px-2 py-1" value={teamId}
          onChange={(e) => setTeamId(Number(e.target.value))}>
          <option value={0}>Team…</option>
          {teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select>
        <label className="rounded border px-3 py-1 cursor-pointer bg-gray-50">
          Importa CSV forecast
          <input type="file" accept=".csv" className="hidden"
            onChange={(e) => e.target.files && importCsv(e.target.files[0])} />
        </label>
        {importResult && (
          <span className="text-xs">
            Importate {importResult.imported} righe
            {importResult.errors.length > 0 && ` — errori: ${importResult.errors.join("; ")}`}
          </span>
        )}
      </div>
      {teamId > 0 && (
        <>
          <div className="rounded border p-4 space-y-2 max-w-3xl">
            <div className="flex gap-2 items-center flex-wrap">
              <input type="date" className="border rounded px-2 py-1" value={form.from}
                onChange={(e) => setForm({ ...form, from: e.target.value })} />
              <span>→</span>
              <input type="date" className="border rounded px-2 py-1" value={form.to}
                onChange={(e) => setForm({ ...form, to: e.target.value })} />
              {DAYS.map(([d, l]) => (
                <label key={d} className="text-xs">
                  <input type="checkbox" checked={form.weekdays.includes(d)}
                    onChange={() => toggleDay(d)} /> {l}
                </label>
              ))}
            </div>
            <div className="flex gap-2 items-center flex-wrap">
              <label>Dalle <input type="number" min={0} max={23} className="border rounded px-2 py-1 w-16"
                value={form.hourFrom} onChange={(e) => setForm({ ...form, hourFrom: Number(e.target.value) })} /></label>
              <label>Alle <input type="number" min={1} max={24} className="border rounded px-2 py-1 w-16"
                value={form.hourTo} onChange={(e) => setForm({ ...form, hourTo: Number(e.target.value) })} /></label>
              <label>Richiesti <input type="number" min={0} className="border rounded px-2 py-1 w-16"
                value={form.required} onChange={(e) => setForm({ ...form, required: Number(e.target.value) })} /></label>
              <label>Di cui bilingue <input type="number" min={0} className="border rounded px-2 py-1 w-16"
                value={form.requiredSkill} onChange={(e) => setForm({ ...form, requiredSkill: Number(e.target.value) })} /></label>
              <button className="rounded bg-blue-600 text-white px-3 py-1" onClick={apply}
                disabled={!form.from || !form.to}>Applica</button>
            </div>
          </div>
          <table className="w-full max-w-2xl text-left">
            <thead><tr className="border-b"><th>Data</th><th>Fascia</th><th>Richiesti</th><th>Bilingue</th><th /></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="border-b">
                  <td className="py-1">{r.date}</td>
                  <td>{r.hour}:00–{r.hour + 1}:00</td>
                  <td>{r.required}</td>
                  <td>{r.required_skill}</td>
                  <td className="text-right">
                    <button className="text-red-600"
                      onClick={() => { setError(null); api(`/coverage/${r.id}`, { method: "DELETE" }).then(() => load(teamId)).catch((e) => setError(e.message)); }}>
                      Elimina
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </div>
  );
}
