import { useEffect, useState } from "react";
import { api, Team } from "../api/client";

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
    setEditingId(t.id); setName(t.name);
    setHours(Object.fromEntries(DAYS.map(([k]) =>
      [k, t.service_hours[k] ? `${t.service_hours[k]![0]}-${t.service_hours[k]![1]}` : ""])));
  };

  return (
    <div className="space-y-4">
      <h2 className="text-lg font-semibold">Team</h2>
      {error && <div className="rounded border border-red-300 bg-red-50 text-red-800 px-3 py-2 text-xs">{error}</div>}
      <div className="rounded border p-4 space-y-2 max-w-xl">
        <input className="border rounded px-2 py-1 w-full" placeholder="Nome team"
          value={name} onChange={(e) => setName(e.target.value)} />
        <div className="grid grid-cols-7 gap-1">
          {DAYS.map(([k, label]) => (
            <label key={k} className="text-xs text-center">
              {label}
              <input className="border rounded px-1 py-0.5 w-full" placeholder="7-21"
                value={hours[k]} onChange={(e) => setHours({ ...hours, [k]: e.target.value })} />
            </label>
          ))}
        </div>
        <button className="rounded bg-blue-600 text-white px-3 py-1" onClick={save} disabled={!name}>
          {editingId ? "Aggiorna" : "Crea"}
        </button>
      </div>
      <table className="w-full max-w-xl text-left">
        <thead><tr className="border-b"><th>Nome</th><th>Orari</th><th /></tr></thead>
        <tbody>
          {teams.map((t) => (
            <tr key={t.id} className="border-b">
              <td className="py-1">{t.name}</td>
              <td className="text-xs">
                {DAYS.filter(([k]) => t.service_hours[k]).map(([k, l]) =>
                  `${l} ${t.service_hours[k]![0]}-${t.service_hours[k]![1]}`).join(", ") || "—"}
              </td>
              <td className="text-right space-x-2">
                <button className="text-blue-600" onClick={() => edit(t)}>Modifica</button>
                <button className="text-red-600"
                  onClick={() => { setError(null); api(`/teams/${t.id}`, { method: "DELETE" }).then(load).catch((e) => setError(e.message)); }}>Elimina</button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
