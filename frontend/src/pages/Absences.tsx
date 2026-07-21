import { useEffect, useState } from "react";
import { api, Absence, Operator } from "../api/client";
import { Alert, Button, Input, Select, SidePanel, Table, TCell, TH, THead, TRow } from "../components/ui";
import { formatDate } from "../lib/format";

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
      {error && <Alert tone="danger">{error}</Alert>}
      <div className="flex items-start gap-6">
        <SidePanel title="Registra assenza">
          <div className="space-y-3">
            <label className="block text-xs text-neutral-600">Operatore
              <Select className="mt-1" value={form.operator_id}
                onChange={(e) => setForm({ ...form, operator_id: Number(e.target.value) })}>
                <option value={0}>Operatore…</option>
                {operators.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
              </Select>
            </label>
            <label className="block text-xs text-neutral-600">Tipo
              <Select className="mt-1" value={form.type}
                onChange={(e) => setForm({ ...form, type: e.target.value })}>
                {TYPES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              </Select>
            </label>
            <label className="block text-xs text-neutral-600">Dal
              <Input type="date" className="mt-1" value={form.start_date}
                onChange={(e) => setForm({ ...form, start_date: e.target.value })} />
            </label>
            <label className="block text-xs text-neutral-600">Al
              <Input type="date" className="mt-1" value={form.end_date}
                onChange={(e) => setForm({ ...form, end_date: e.target.value })} />
            </label>
            <Button onClick={save}
              disabled={!form.operator_id || !form.start_date || !form.end_date}>Aggiungi</Button>
          </div>
        </SidePanel>
        <div className="min-w-0 flex-1">
          <Table>
            <THead>
              <TRow><TH>Operatore</TH><TH>Tipo</TH><TH>Dal</TH><TH>Al</TH><TH /></TRow>
            </THead>
            <tbody>
              {absences.map((a) => (
                <TRow key={a.id}>
                  <TCell>{opName(a.operator_id)}</TCell>
                  <TCell>{typeLabel(a.type)}</TCell>
                  <TCell>{formatDate(a.start_date)}</TCell>
                  <TCell>{formatDate(a.end_date)}</TCell>
                  <TCell className="text-right">
                    <Button variant="ghost" size="sm" className="text-danger-600 hover:bg-danger-50"
                      onClick={() => { setError(null); api(`/absences/${a.id}`, { method: "DELETE" }).then(load).catch((e) => setError(e.message)); }}>Elimina</Button>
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
