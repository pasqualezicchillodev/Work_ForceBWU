import { useEffect, useState } from "react";
import { api, Team } from "../api/client";
import { Alert, Button, Input, SidePanel, Table, TCell, TH, THead, TRow } from "../components/ui";

const DAYS: [string, string][] = [
  ["mon", "Lun"], ["tue", "Mar"], ["wed", "Mer"], ["thu", "Gio"],
  ["fri", "Ven"], ["sat", "Sab"], ["sun", "Dom"],
];

const emptyHours = () => Object.fromEntries(DAYS.map(([k]) => [k, ""]));

function parseHours(text: Record<string, string>) {
  const out: Record<string, [number, number] | null> = {};
  for (const [k, v] of Object.entries(text)) {
    const m = v.trim().match(/^(\d{1,2})\s*-\s*(\d{1,2})$/);
    out[k] = m ? [Number(m[1]), Number(m[2])] : null;
  }
  return out;
}

export default function Teams() {
  const [teams, setTeams] = useState<Team[]>([]);
  const [name, setName] = useState("");
  const [hours, setHours] = useState<Record<string, string>>(emptyHours());
  const [editingId, setEditingId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [panelOpen, setPanelOpen] = useState(true);

  const load = () => api<Team[]>("/teams").then(setTeams);
  useEffect(() => { load(); }, []);

  const save = async () => {
    setError(null);
    try {
      const body = JSON.stringify({ name, service_hours: parseHours(hours) });
      if (editingId) await api(`/teams/${editingId}`, { method: "PUT", body });
      else await api("/teams", { method: "POST", body });
      setName(""); setHours(emptyHours()); setEditingId(null); load();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const edit = (t: Team) => {
    setPanelOpen(true);
    setEditingId(t.id); setName(t.name);
    setHours(Object.fromEntries(DAYS.map(([k]) =>
      [k, t.service_hours[k] ? `${t.service_hours[k]![0]}-${t.service_hours[k]![1]}` : ""])));
  };

  return (
    <div className="space-y-4">
      <h2 className="text-lg font-semibold">Team</h2>
      {error && <Alert tone="danger">{error}</Alert>}
      <div className="flex items-start gap-6">
        <SidePanel title={editingId ? "Modifica team" : "Nuovo team"}
          open={panelOpen} onOpenChange={setPanelOpen}>
          <div className="space-y-3">
            <Input placeholder="Nome team"
              value={name} onChange={(e) => setName(e.target.value)} />
            <div className="space-y-1.5">
              {DAYS.map(([k, label]) => (
                <label key={k} className="flex items-center gap-2 text-xs text-neutral-600">
                  <span className="w-8">{label}</span>
                  <Input className="px-2 py-1" placeholder="7-21"
                    value={hours[k]} onChange={(e) => setHours({ ...hours, [k]: e.target.value })} />
                </label>
              ))}
            </div>
            <Button onClick={save} disabled={!name}>
              {editingId ? "Aggiorna" : "Crea"}
            </Button>
          </div>
        </SidePanel>
        <div className="min-w-0 flex-1">
          <Table>
            <THead>
              <TRow><TH>Nome</TH><TH>Orari</TH><TH /></TRow>
            </THead>
            <tbody>
              {teams.map((t) => (
                <TRow key={t.id}>
                  <TCell>{t.name}</TCell>
                  <TCell className="text-xs">
                    {DAYS.filter(([k]) => t.service_hours[k]).map(([k, l]) =>
                      `${l} ${t.service_hours[k]![0]}-${t.service_hours[k]![1]}`).join(", ") || "—"}
                  </TCell>
                  <TCell className="text-right space-x-2">
                    <Button variant="ghost" size="sm" onClick={() => edit(t)}>Modifica</Button>
                    <Button variant="ghost" size="sm" className="text-danger-600 hover:bg-danger-50"
                      onClick={() => { setError(null); api(`/teams/${t.id}`, { method: "DELETE" }).then(load).catch((e) => setError(e.message)); }}>Elimina</Button>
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
