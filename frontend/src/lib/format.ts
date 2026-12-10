import { getLang, Lang } from "./i18n";

const MONTHS: Record<Lang, string[]> = {
  it: ["Gen", "Feb", "Mar", "Apr", "Mag", "Giu", "Lug", "Ago", "Set", "Ott", "Nov", "Dic"],
  en: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
};

const MONTHS_FULL: Record<Lang, string[]> = {
  it: ["gennaio", "febbraio", "marzo", "aprile", "maggio", "giugno",
    "luglio", "agosto", "settembre", "ottobre", "novembre", "dicembre"],
  en: ["January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December"],
};

const DOW_SHORT: Record<Lang, string[]> = {
  it: ["Lun", "Mar", "Mer", "Gio", "Ven", "Sab", "Dom"],
  en: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"],
};

const DOW_FULL: Record<Lang, string[]> = {
  it: ["Lunedì", "Martedì", "Mercoledì", "Giovedì", "Venerdì", "Sabato", "Domenica"],
  en: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"],
};

/** Italiano GG-MM-AAAA, inglese AAAA-MM-GG (ISO, senza ambiguità giorno/mese). */
export const formatDate = (iso: string): string => {
  const [y, m, d] = iso.split("-");
  return getLang() === "en" ? `${y}-${m}-${d}` : `${d}-${m}-${y}`;
};

export const formatDateShort = (iso: string): string => {
  const [, m, d] = iso.split("-");
  return getLang() === "en" ? `${m}-${d}` : `${d}-${m}`;
};

export const formatMonthYear = (iso: string): string => {
  const [y, m] = iso.split("-");
  return getLang() === "en" ? `${y}-${m}` : `${m}-${y}`;
};

export const formatDayMonth = (iso: string): string => {
  const [, m, d] = iso.split("-");
  return `${MONTHS[getLang()][Number(m) - 1]} ${Number(d)}`;
};

export const monthName = (iso: string): string => {
  const m = Number(iso.split("-")[1]);
  return MONTHS_FULL[getLang()][m - 1];
};

/** Mese abbreviato in minuscolo (gen, jan), per gli intervalli di una settimana. */
export const monthShort = (month: number): string => MONTHS[getLang()][month - 1].toLowerCase();

/** Nome del giorno della settimana, 0 = lunedì. */
export const dowName = (index: number, full = false): string =>
  (full ? DOW_FULL : DOW_SHORT)[getLang()][index];

export const dowShort = (iso: string): string => {
  const dow = (new Date(`${iso}T00:00:00Z`).getUTCDay() + 6) % 7;
  return dowName(dow);
};

export const initials = (name: string): string =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
