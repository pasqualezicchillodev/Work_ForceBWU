import { useEffect, useState } from "react";
import { api, Absence, Operator } from "../api/client";

const TYPES: [string, string][] = [["vacation", "Ferie"], ["permit", "Permesso"], ["sick", "Malattia"]];
const empty = { operator_id: 0, type: "vacation", start_date: "", end_date: "" };

export default function Absences() {
  const [absences, setAbsences] = useState<Absence[]>([]);
  const [operators, setOperators] = useState<Operator[]>([]);
  const [form, setForm] = useState(empty);
  const [error, setError] = useState<string | null>(null);

  const load = () => api<Absence[]>("/absences").then(setAbsences);
  useEffect(() => { load(); api<Operator[]>("/operators").then(setOperators); }, []);

  const save = async () => {
    setError(null);
    try {
      await api("/absences", { method: "POST", body: JSON.stringify(form) });
      setForm(empty); load();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const opName = (id: number) => operators.find((o) => o.id === id)?.name ?? id;
  const typeLabel = (t: string) => TYPES.find(([k]) => k === t)?.[1] ?? t;

  return (
    <div className="space-y-4">
      <h2 className="text-lg font-semibold">Assenze</h2>
      {error && <div className="rounded border border-red-300 bg-red-50 text-red-800 px-3 py-2 text-xs">{error}</div>}
      <div className="rounded border p-4 flex gap-2 items-end flex-wrap max-w-2xl">
        <select className="border rounded px-2 py-1" value={form.operator_id}
          onChange={(e) => setForm({ ...form, operator_id: Number(e.target.value) })}>
          <option value={0}>Operatore…</option>
          {operators.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
        </select>
        <select className="border rounded px-2 py-1" value={form.type}
          onChange={(e) => setForm({ ...form, type: e.target.value })}>
          {TYPES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
        <input type="date" className="border rounded px-2 py-1" value={form.start_date}
          onChange={(e) => setForm({ ...form, start_date: e.target.value })} />
        <input type="date" className="border rounded px-2 py-1" value={form.end_date}
          onChange={(e) => setForm({ ...form, end_date: e.target.value })} />
        <button className="rounded bg-blue-600 text-white px-3 py-1" onClick={save}
          disabled={!form.operator_id || !form.start_date || !form.end_date}>Aggiungi</button>
      </div>
      <table className="w-full max-w-2xl text-left">
        <thead><tr className="border-b"><th>Operatore</th><th>Tipo</th><th>Dal</th><th>Al</th><th /></tr></thead>
        <tbody>
          {absences.map((a) => (
            <tr key={a.id} className="border-b">
              <td className="py-1">{opName(a.operator_id)}</td>
              <td>{typeLabel(a.type)}</td>
              <td>{a.start_date}</td>
              <td>{a.end_date}</td>
              <td className="text-right">
                <button className="text-red-600"
                  onClick={() => { setError(null); api(`/absences/${a.id}`, { method: "DELETE" }).then(load).catch((e) => setError(e.message)); }}>Elimina</button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
