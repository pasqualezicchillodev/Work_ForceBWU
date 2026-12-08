import { useEffect, useState } from "react";
import { api, Operator, Team } from "../api/client";
import { Alert, Button, Card, Icon, Input, PageScroll } from "../components/ui";
import { initials } from "../lib/format";

const DAYS: [string, string][] = [
  ["mon", "Lun"],
  ["tue", "Mar"],
  ["wed", "Mer"],
  ["thu", "Gio"],
  ["fri", "Ven"],
  ["sat", "Sab"],
  ["sun", "Dom"],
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
  const [operators, setOperators] = useState<Operator[]>([]);
  const [name, setName] = useState("");
  const [hours, setHours] = useState<Record<string, string>>(emptyHours());
  const [editingId, setEditingId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(true);

  const load = () => api<Team[]>("/teams").then(setTeams);
  useEffect(() => {
    load();
    api<Operator[]>("/operators").then(setOperators);
  }, []);

  const save = async () => {
    setError(null);
    try {
      const body = JSON.stringify({ name, service_hours: parseHours(hours) });
      if (editingId) await api(`/teams/${editingId}`, { method: "PUT", body });
      else await api("/teams", { method: "POST", body });
      setName("");
      setHours(emptyHours());
      setEditingId(null);
      load();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const edit = (t: Team) => {
    setFormOpen(true);
    setEditingId(t.id);
    setName(t.name);
    setHours(
      Object.fromEntries(
        DAYS.map(([k]) => [
          k,
          t.service_hours[k] ? `${t.service_hours[k]![0]}-${t.service_hours[k]![1]}` : "",
        ]),
      ),
    );
  };

  return (
    <PageScroll className="space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-neutral-900">Team</h1>
          <p className="mt-0.5 text-sm text-neutral-500">
            {teams.length} team · orari di servizio e operatori assegnati
          </p>
        </div>
        <Button
          onClick={() => {
            setEditingId(null);
            setName("");
            setHours(emptyHours());
            setFormOpen(true);
          }}
          className="gap-1.5"
        >
          <Icon name="plus" size={14} />
          Nuovo team
        </Button>
      </div>

      {error && <Alert tone="danger">{error}</Alert>}

      <div className="flex items-start gap-5">
        <div className="min-w-0 flex-1 space-y-3">
          {teams.map((t) => {
            const assigned = operators.filter((o) => o.team_ids.includes(t.id));
            return (
              <div
                key={t.id}
                className="rounded-xl border border-neutral-200 bg-surface p-4 shadow-card"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <span className="flex h-10 w-10 items-center justify-center rounded-full bg-brand-100 text-sm font-semibold text-brand-800">
                      {initials(t.name)}
                    </span>
                    <div>
                      <div className="font-semibold text-neutral-900">{t.name}</div>
                      <div className="text-xs text-neutral-500">
                        {assigned.length} operatori ·{" "}
                        {DAYS.filter(([k]) => t.service_hours[k]).length} giorni aperti
                      </div>
                    </div>
                  </div>
                  <div className="flex gap-1">
                    <Button variant="ghost" size="sm" onClick={() => edit(t)}>
                      Modifica
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="text-danger-600 hover:bg-danger-50"
                      onClick={() => {
                        setError(null);
                        api(`/teams/${t.id}`, { method: "DELETE" })
                          .then(load)
                          .catch((e) => setError(e.message));
                      }}
                    >
                      Elimina
                    </Button>
                  </div>
                </div>

                <div className="mt-4 space-y-1.5">
                  {DAYS.map(([k, label]) => {
                    const h = t.service_hours[k];
                    return (
                      <div key={k} className="flex items-center gap-2 text-xs">
                        <span className="w-8 text-neutral-500">{label}</span>
                        <div className="relative h-5 flex-1 overflow-hidden rounded bg-neutral-100">
                          {h ? (
                            <div
                              className={`absolute top-0.5 bottom-0.5 flex items-center justify-center rounded text-[9px] font-semibold ${
                                k === "sat"
                                  ? "bg-brand-300 text-brand-900"
                                  : "bg-brand-600 text-white"
                              }`}
                              style={{
                                left: `${(h[0] / 24) * 100}%`,
                                width: `${((h[1] - h[0]) / 24) * 100}%`,
                              }}
                            >
                              {h[0]}:00 – {h[1]}:00
                            </div>
                          ) : (
                            <span className="absolute inset-0 flex items-center px-2 text-neutral-400">
                              Chiuso
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {assigned.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-1.5 border-t border-neutral-100 pt-3">
                    {assigned.map((o) => (
                      <span
                        key={o.id}
                        className="inline-flex items-center gap-1.5 rounded-full bg-neutral-100 px-2 py-0.5 text-[11px] text-neutral-700"
                      >
                        <span className="flex h-4 w-4 items-center justify-center rounded-full bg-brand-200 text-[8px] font-bold text-brand-800">
                          {initials(o.name)}
                        </span>
                        {o.name}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
          {teams.length === 0 && (
            <p className="text-sm text-neutral-500">Nessun team. Creane uno.</p>
          )}
        </div>

        {formOpen && (
          <Card
            title={editingId ? "Modifica team" : "Nuovo team"}
            className="w-[280px] shrink-0"
          >
            <div className="space-y-3">
              <Input
                placeholder="Nome team"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
              <div className="space-y-1.5">
                {DAYS.map(([k, label]) => (
                  <label key={k} className="flex items-center gap-2 text-xs text-neutral-600">
                    <span className="w-8">{label}</span>
                    <Input
                      className="px-2 py-1"
                      placeholder="7-21"
                      value={hours[k]}
                      onChange={(e) => setHours({ ...hours, [k]: e.target.value })}
                    />
                  </label>
                ))}
              </div>
              <Button onClick={save} disabled={!name} className="w-full">
                {editingId ? "Aggiorna" : "Crea"}
              </Button>
            </div>
          </Card>
        )}
      </div>
    </PageScroll>
  );
}
