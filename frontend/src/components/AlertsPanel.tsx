import { GapAlert, Operator, PlanAlert, SoftAlert } from "../api/client";
import { Badge, Card } from "./ui";
import { Icon } from "./ui/Icon";
import { dowShort, monthName } from "../lib/format";

export const REASON_LABELS: Record<string, string> = {
  missing_skill: "non ha la skill richiesta",
  not_eligible: "non abilitato su questo team",
  absent: "assente (ferie/permesso/malattia)",
  already_covering: "già in turno su questa fascia",
  assigned_other_team: "in turno su altro team nella stessa fascia",
  already_assigned_today: "già in turno oggi in altra fascia",
  week_days_limit: "raggiunto il massimo di giorni settimanali",
  week_hours_limit: "raggiunto il monte ore settimanale",
  available_tradeoff: "disponibile, escluso per bilanciamento complessivo",
};

export const SOFT_LABELS: Record<string, string> = {
  weekend_fairness: "Weekend distribuiti in modo non equo",
  evening_fairness: "Turni serali distribuiti in modo non equo",
  week_homogeneity: "Orari di inizio non uniformi nella settimana",
  stability: "Orari instabili tra giorni consecutivi",
};

interface DayMiss {
  date: string;
  missing: number;
}

interface Props {
  alerts: PlanAlert[];
  operators?: Operator[];
  dayMiss?: DayMiss[];
  onExplain?: (alert: GapAlert) => void;
}

function pad(h: number) {
  return h < 10 ? `0${h}` : String(h);
}

export default function AlertsPanel({ alerts, dayMiss = [], onExplain }: Props) {
  const gaps = alerts.filter((a): a is GapAlert => a.type === "COVERAGE_GAP");
  const softs = alerts.filter((a): a is SoftAlert => a.type === "SOFT_VIOLATION");
  const criticalDays = dayMiss
    .filter((d) => d.missing >= 6)
    .map((d) => `${dowShort(d.date)} ${Number(d.date.slice(8))} · ${d.missing} h`);

  if (alerts.length === 0)
    return (
      <p className="text-neutral-500">Nessun alert: coperture e vincoli rispettati.</p>
    );

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_280px]">
      <div className="space-y-3">
        {gaps.map((a, i) => (
          <div
            key={`g${i}`}
            className="overflow-hidden rounded-xl border border-danger-100 bg-white shadow-card"
          >
            <div className="bg-danger-50 px-3 py-2">
              <Badge tone="danger" className="mb-1">
                Buco copertura
              </Badge>
              <div className="font-medium text-neutral-900">
                {dowShort(a.date)} {Number(a.date.slice(8))} {monthName(a.date)} ·{" "}
                {pad(a.hour)}:00–{pad(a.hour + 1)}:00
              </div>
              <div className="mt-0.5 text-xs text-neutral-600">
                {a.missing > 0 && `mancano ${a.missing} operatori`}
                {a.missing_skill > 0 &&
                  `${a.missing > 0 ? " · " : ""}${a.missing_skill} bilingue`}
              </div>
            </div>
            <div className="space-y-1.5 px-3 py-2.5">
              {a.reasons.map((r) => (
                <div key={r.operator_id} className="flex items-start gap-2 text-xs">
                  <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-danger-500" />
                  <span>
                    <span className="font-medium text-neutral-800">{r.name}</span>
                    <span className="text-neutral-500">
                      {" "}
                      · {REASON_LABELS[r.reason] ?? r.reason}
                    </span>
                  </span>
                </div>
              ))}
              {onExplain && (
                <button
                  type="button"
                  className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-brand-700 hover:underline"
                  onClick={() => onExplain(a)}
                >
                  <Icon name="chat" size={12} />
                  Spiega con l&apos;assistente
                </button>
              )}
            </div>
          </div>
        ))}
        {softs.map((a, i) => (
          <div
            key={`s${i}`}
            className="overflow-hidden rounded-xl border border-warning-100 bg-white shadow-card"
          >
            <div className="bg-warning-50 px-3 py-2">
              <Badge tone="warning" className="mb-1">
                Vincolo soft
              </Badge>
              <div className="font-medium text-neutral-900">
                {SOFT_LABELS[a.kind] ?? a.kind}
              </div>
              <div className="mt-0.5 text-xs text-neutral-600">
                {a.spread !== undefined && `spread ${a.spread}`}
                {a.excess !== undefined && `eccesso ${a.excess}`}
                {a.changes !== undefined && `cambi ${a.changes}`}
              </div>
            </div>
            {a.counts && (
              <div className="space-y-1.5 px-3 py-2.5">
                {a.counts.map((c) => (
                  <div key={c.operator_id} className="flex items-start gap-2 text-xs">
                    <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-warning-500" />
                    <span>
                      <span className="font-medium text-neutral-800">{c.name}</span>
                      <span className="text-neutral-500">
                        {" "}
                        ·{" "}
                        {c.distinct_starts !== undefined
                          ? `${c.distinct_starts} orari diversi`
                          : `${c.count} turni`}
                      </span>
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>

      <Card title="Riepilogo">
        <div className="space-y-2">
          <div className="text-xs font-medium uppercase tracking-wide text-neutral-500">
            Giorni critici
          </div>
          {criticalDays.length === 0 ? (
            <p className="text-sm text-neutral-500">Nessun giorno critico</p>
          ) : (
            <ul className="space-y-1 text-sm text-neutral-800">
              {criticalDays.map((d) => (
                <li key={d} className="flex items-center gap-2">
                  <span className="h-1.5 w-1.5 rounded-full bg-danger-500" />
                  {d}
                </li>
              ))}
            </ul>
          )}
        </div>
      </Card>
    </div>
  );
}
