import { GapAlert, Operator, PlanAlert, SoftAlert } from "../api/client";
import { Badge, Card } from "./ui";
import { Icon } from "./ui/Icon";
import { dowShort, monthName } from "../lib/format";
import { tryT, useT } from "../lib/i18n";

/** Motivo per cui un operatore non copre un buco; un codice sconosciuto resta com'è. */
export const reasonLabel = (reason: string): string => tryT(`reason.${reason}`) ?? reason;

/** Titolo di un vincolo soft; un tipo sconosciuto resta com'è. */
export const softLabel = (kind: string): string => tryT(`soft.${kind}`) ?? kind;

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
  const t = useT();
  const gaps = alerts.filter((a): a is GapAlert => a.type === "COVERAGE_GAP");
  const softs = alerts.filter((a): a is SoftAlert => a.type === "SOFT_VIOLATION");
  const criticalDays = dayMiss
    .filter((d) => d.missing >= 6)
    .map((d) => `${dowShort(d.date)} ${Number(d.date.slice(8))} · ${d.missing} h`);

  if (alerts.length === 0)
    return (
      <p className="text-neutral-500">{t("alerts.none")}</p>
    );

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_280px]">
      <div className="space-y-3">
        {gaps.map((a, i) => (
          <div
            key={`g${i}`}
            className="overflow-hidden rounded-xl border border-danger-100 bg-surface shadow-card"
          >
            <div className="bg-danger-50 px-3 py-2">
              <Badge tone="danger" className="mb-1">
                {t("alerts.gapBadge")}
              </Badge>
              <div className="font-medium text-neutral-900">
                {dowShort(a.date)} {Number(a.date.slice(8))} {monthName(a.date)} ·{" "}
                {pad(a.hour)}:00–{pad(a.hour + 1)}:00
              </div>
              <div className="mt-0.5 text-xs text-neutral-600">
                {a.missing > 0 && t("alerts.missing", { n: a.missing })}
                {a.missing_skill > 0 &&
                  `${a.missing > 0 ? " · " : ""}${t("alerts.missingSkill", { n: a.missing_skill })}`}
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
                      · {reasonLabel(r.reason)}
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
                  {t("alerts.explain")}
                </button>
              )}
            </div>
          </div>
        ))}
        {softs.map((a, i) => (
          <div
            key={`s${i}`}
            className="overflow-hidden rounded-xl border border-warning-100 bg-surface shadow-card"
          >
            <div className="bg-warning-50 px-3 py-2">
              <Badge tone="warning" className="mb-1">
                {t("alerts.softBadge")}
              </Badge>
              <div className="font-medium text-neutral-900">
                {softLabel(a.kind)}
              </div>
              <div className="mt-0.5 text-xs text-neutral-600">
                {a.spread !== undefined && t("alerts.spread", { n: a.spread })}
                {a.excess !== undefined && t("alerts.excess", { n: a.excess })}
                {a.changes !== undefined && t("alerts.changes", { n: a.changes })}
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
                          ? t("alerts.starts", { n: c.distinct_starts })
                          : t("alerts.shifts", { n: c.count ?? 0 })}
                      </span>
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>

      <Card title={t("alerts.summary")}>
        <div className="space-y-2">
          <div className="text-xs font-medium uppercase tracking-wide text-neutral-500">
            {t("alerts.criticalDays")}
          </div>
          {criticalDays.length === 0 ? (
            <p className="text-sm text-neutral-500">{t("alerts.noCritical")}</p>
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
