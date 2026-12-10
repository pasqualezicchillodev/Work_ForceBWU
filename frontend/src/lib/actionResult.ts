import { formatDate } from "./format";
import { t, tn } from "./i18n";

/** Turno che l'estensione di un piano non ha potuto tenere fisso ed è stato cancellato. */
export interface DroppedShift {
  operator_id: number;
  name: string | null;
  team_id: number;
  date: string;
  start_hour: number;
  end_hour: number;
  break_hour?: number | null;
}

/** Messaggio in chat dopo la conferma di un'azione dell'assistente: se l'azione ha
 * cancellato turni già presenti (estensione del piano), li elenca. */
export function actionDoneMessage(label: string, result: unknown): string {
  const lines = [t("action.done", { label })];
  const dropped = (result as { dropped?: DroppedShift[] } | null)?.dropped;
  if (Array.isArray(dropped) && dropped.length > 0) {
    lines.push(tn("action.dropped", dropped.length));
    for (const s of dropped) {
      const who = s.name ?? t("action.operatorFallback", { id: s.operator_id });
      lines.push(`• ${who}, ${formatDate(s.date)}, ${s.start_hour}–${s.end_hour}`);
    }
  }
  return lines.join("\n");
}
