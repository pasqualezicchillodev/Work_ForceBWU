import { GapAlert, Operator, PlanAlert, SoftAlert } from "../api/client";
import { Alert } from "./ui";
import { formatDate, formatHour } from "../lib/format";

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

const SOFT_LABELS: Record<string, string> = {
  weekend_fairness: "Weekend distribuiti in modo non equo",
  evening_fairness: "Turni serali distribuiti in modo non equo",
  week_homogeneity: "Orari di inizio non uniformi nella settimana",
  stability: "Orari instabili tra giorni consecutivi",
};

interface Props {
  alerts: PlanAlert[];
  operators: Operator[];
  onExplain?: (alert: GapAlert) => void;
}

export default function AlertsPanel({ alerts, onExplain }: Props) {
  const gaps = alerts.filter((a): a is GapAlert => a.type === "COVERAGE_GAP");
  const softs = alerts.filter((a): a is SoftAlert => a.type === "SOFT_VIOLATION");
  if (alerts.length === 0)
    return <p className="text-neutral-500">Nessun alert: coperture e vincoli rispettati.</p>;
  return (
    <div className="space-y-3 max-w-2xl">
      {gaps.map((a, i) => (
        <Alert key={`g${i}`} tone="danger" className="space-y-1">
          <div className="font-medium">
            Buco copertura — {formatDate(a.date)} {formatHour(a.hour)}–{formatHour(a.hour + 1)}
            {a.missing > 0 && ` · mancano ${a.missing} operatori`}
            {a.missing_skill > 0 && ` · mancano ${a.missing_skill} bilingue (${a.skill})`}
          </div>
          <ul className="text-xs list-disc pl-4">
            {a.reasons.map((r) => (
              <li key={r.operator_id}>
                <b>{r.name}</b>: {REASON_LABELS[r.reason] ?? r.reason}
              </li>
            ))}
          </ul>
          {onExplain && (
            <button className="text-xs text-brand-700 underline" onClick={() => onExplain(a)}>
              Spiega con l'assistente →
            </button>
          )}
        </Alert>
      ))}
      {softs.map((a, i) => (
        <Alert key={`s${i}`} tone="warning" className="space-y-1">
          <div className="font-medium">
            Vincolo soft sacrificato — {SOFT_LABELS[a.kind] ?? a.kind}
            {a.spread !== undefined && ` (spread ${a.spread})`}
            {a.excess !== undefined && ` (eccesso ${a.excess})`}
          </div>
          {a.counts && (
            <ul className="text-xs list-disc pl-4">
              {a.counts.map((c) => (
                <li key={c.operator_id}>
                  <b>{c.name}</b>:{" "}
                  {c.distinct_starts !== undefined
                    ? `${c.distinct_starts} orari diversi`
                    : `${c.count} turni`}
                </li>
              ))}
            </ul>
          )}
        </Alert>
      ))}
    </div>
  );
}
