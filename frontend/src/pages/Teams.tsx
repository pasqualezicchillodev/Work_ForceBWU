import { useEffect, useState } from "react";
import { api, Operator, Team } from "../api/client";
import { Alert, Button, Card, Icon, Input, PageScroll } from "../components/ui";
import ConfirmDelete from "../components/ConfirmDelete";
import { teamDeleteWarning } from "../lib/deleteWarning";
import { dowName, initials } from "../lib/format";
import { tn, useT } from "../lib/i18n";
import { DAYS, parseHours } from "../lib/serviceHours";

const emptyHours = () => Object.fromEntries(DAYS.map((k) => [k, ""]));

export default function Teams() {
  const t = useT();
  const [teams, setTeams] = useState<Team[]>([]);
  const [operators, setOperators] = useState<Operator[]>([]);
  const [name, setName] = useState("");
  const [hours, setHours] = useState<Record<string, string>>(emptyHours());
  const [editingId, setEditingId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<{
    team: Team;
    assigned: number;
    x: number;
    y: number;
  } | null>(null);
  const [formOpen, setFormOpen] = useState(true);

  const load = () => api<Team[]>("/teams").then(setTeams);
  useEffect(() => {
    load();
    api<Operator[]>("/operators").then(setOperators);
  }, []);

  const save = async () => {
    setError(null);
    const parsed = parseHours(hours);
    if (parsed.error !== undefined) {
      setError(parsed.error);
      return;
    }
    try {
      const body = JSON.stringify({ name, service_hours: parsed.hours });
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

  const edit = (team: Team) => {
    setFormOpen(true);
    setEditingId(team.id);
    setName(team.name);
    setHours(
      Object.fromEntries(
        DAYS.map((k) => [
          k,
          team.service_hours[k] ? `${team.service_hours[k]![0]}-${team.service_hours[k]![1]}` : "",
        ]),
      ),
    );
  };

  return (
    <PageScroll className="space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-neutral-900">{t("common.team")}</h1>
          <p className="mt-0.5 text-sm text-neutral-500">
            {tn("count.team", teams.length)} · {t("teams.subtitle")}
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
          {t("teams.new")}
        </Button>
      </div>

      {error && <Alert tone="danger">{error}</Alert>}

      <div className="flex items-start gap-5">
        <div className="min-w-0 flex-1 space-y-3">
          {teams.map((team) => {
            const assigned = operators.filter((o) => o.team_ids.includes(team.id));
            return (
              <div
                key={team.id}
                className="rounded-xl border border-neutral-200 bg-surface p-4 shadow-card"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <span className="flex h-10 w-10 items-center justify-center rounded-full bg-brand-100 text-sm font-semibold text-brand-800">
                      {initials(team.name)}
                    </span>
                    <div>
                      <div className="font-semibold text-neutral-900">{team.name}</div>
                      <div className="text-xs text-neutral-500">
                        {tn("teams.operators", assigned.length)} ·{" "}
                        {tn("teams.openDays", DAYS.filter((k) => team.service_hours[k]).length)}
                      </div>
                    </div>
                  </div>
                  <div className="flex gap-1">
                    <Button variant="ghost" size="sm" onClick={() => edit(team)}>
                      {t("common.edit")}
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="text-danger-600 hover:bg-danger-50"
                      onClick={(e) => {
                        const r = e.currentTarget.getBoundingClientRect();
                        setConfirmDelete({
                          team,
                          assigned: assigned.length,
                          x: r.right - 268,
                          y: r.bottom + 6,
                        });
                      }}
                    >
                      {t("common.delete")}
                    </Button>
                  </div>
                </div>

                <div className="mt-4 space-y-1.5">
                  {DAYS.map((k, i) => {
                    const h = team.service_hours[k];
                    return (
                      <div key={k} className="flex items-center gap-2 text-xs">
                        <span className="w-8 text-neutral-500">{dowName(i)}</span>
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
                              {t("teams.closed")}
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
          {confirmDelete && (
            <ConfirmDelete
              x={confirmDelete.x}
              y={confirmDelete.y}
              question={
                <>
                  {t("del.teamQ")} <span className="font-semibold">{confirmDelete.team.name}</span>?
                </>
              }
              detail={teamDeleteWarning(confirmDelete.assigned)}
              onCancel={() => setConfirmDelete(null)}
              onConfirm={() => {
                const id = confirmDelete.team.id;
                setConfirmDelete(null);
                setError(null);
                api(`/teams/${id}`, { method: "DELETE" })
                  .then(load)
                  .catch((e) => setError(e.message));
              }}
            />
          )}
          {teams.length === 0 && (
            <p className="text-sm text-neutral-500">{t("teams.none")}</p>
          )}
        </div>

        {formOpen && (
          <Card
            title={editingId ? t("teams.edit") : t("teams.new")}
            className="w-[280px] shrink-0"
          >
            <div className="space-y-3">
              <Input
                placeholder={t("teams.name")}
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
              <div className="space-y-1.5">
                {DAYS.map((k, i) => (
                  <label key={k} className="flex items-center gap-2 text-xs text-neutral-600">
                    <span className="w-8">{dowName(i)}</span>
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
                {editingId ? t("common.update") : t("common.create")}
              </Button>
            </div>
          </Card>
        )}
      </div>
    </PageScroll>
  );
}
