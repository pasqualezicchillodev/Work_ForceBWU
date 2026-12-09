import { formatDate } from "./format";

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

/** Messaggio in chat dopo la conferma di un'azione di Frank: se l'azione ha
 * cancellato turni già presenti (estensione del piano), li elenca. */
export function actionDoneMessage(label: string, result: unknown): string {
  const lines = [`✅ Eseguito: ${label}`];
  const dropped = (result as { dropped?: DroppedShift[] } | null)?.dropped;
  if (Array.isArray(dropped) && dropped.length > 0) {
    const n = dropped.length;
    lines.push(
      `⚠️ ${n === 1 ? "1 turno già presente non è stato mantenuto" : `${n} turni già presenti non sono stati mantenuti`}` +
        " (ore da contratto, team o assenze cambiati):",
    );
    for (const s of dropped) {
      lines.push(`• ${s.name ?? `Operatore ${s.operator_id}`}, ${formatDate(s.date)}, ${s.start_hour}–${s.end_hour}`);
    }
  }
  return lines.join("\n");
}
