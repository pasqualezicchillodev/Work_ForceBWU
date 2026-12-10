import { dowName } from "./format";
import { t } from "./i18n";

export const DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;

export type ServiceHours = Record<string, [number, number] | null>;

// Testo del form ("9-18", vuoto = chiuso) -> orari di servizio. Un testo non
// riconosciuto o fuori da 0 <= apertura < chiusura <= 24 è un errore da mostrare,
// non un giorno chiuso in silenzio.
export function parseHours(
  text: Record<string, string>,
): { hours: ServiceHours; error?: undefined } | { error: string; hours?: undefined } {
  const hours: ServiceHours = {};
  for (const [i, k] of DAYS.entries()) {
    const label = dowName(i);
    const v = (text[k] ?? "").trim();
    if (!v) {
      hours[k] = null;
      continue;
    }
    const m = v.match(/^(\d{1,2})\s*-\s*(\d{1,2})$/);
    if (!m) return { error: t("hours.invalid", { day: label, value: v }) };
    const [open, close] = [Number(m[1]), Number(m[2])];
    if (!(open < close && close <= 24)) return { error: t("hours.order", { day: label }) };
    hours[k] = [open, close];
  }
  return { hours };
}
