export const DAYS: [string, string][] = [
  ["mon", "Lun"],
  ["tue", "Mar"],
  ["wed", "Mer"],
  ["thu", "Gio"],
  ["fri", "Ven"],
  ["sat", "Sab"],
  ["sun", "Dom"],
];

export type ServiceHours = Record<string, [number, number] | null>;

// Testo del form ("9-18", vuoto = chiuso) -> orari di servizio. Un testo non
// riconosciuto o fuori da 0 <= apertura < chiusura <= 24 è un errore da mostrare,
// non un giorno chiuso in silenzio.
export function parseHours(
  text: Record<string, string>,
): { hours: ServiceHours; error?: undefined } | { error: string; hours?: undefined } {
  const hours: ServiceHours = {};
  for (const [k, label] of DAYS) {
    const v = (text[k] ?? "").trim();
    if (!v) {
      hours[k] = null;
      continue;
    }
    const m = v.match(/^(\d{1,2})\s*-\s*(\d{1,2})$/);
    if (!m) return { error: `${label}: orario «${v}» non valido, usa il formato 9-18` };
    const [open, close] = [Number(m[1]), Number(m[2])];
    if (!(open < close && close <= 24))
      return { error: `${label}: l'apertura deve precedere la chiusura, entro le 24` };
    hours[k] = [open, close];
  }
  return { hours };
}
