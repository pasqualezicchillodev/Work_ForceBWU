const MONTHS = ["Gen", "Feb", "Mar", "Apr", "Mag", "Giu",
  "Lug", "Ago", "Set", "Ott", "Nov", "Dic"];

const MONTHS_FULL = ["gennaio", "febbraio", "marzo", "aprile", "maggio", "giugno",
  "luglio", "agosto", "settembre", "ottobre", "novembre", "dicembre"];

const DOW_SHORT = ["Lun", "Mar", "Mer", "Gio", "Ven", "Sab", "Dom"];

export const formatDate = (iso: string): string => {
  const [y, m, d] = iso.split("-");
  return `${d}-${m}-${y}`;
};

export const formatDateShort = (iso: string): string => {
  const [, m, d] = iso.split("-");
  return `${d}-${m}`;
};

export const formatDayMonth = (iso: string): string => {
  const [, m, d] = iso.split("-");
  return `${MONTHS[Number(m) - 1]} ${Number(d)}`;
};

export const monthName = (iso: string): string => {
  const m = Number(iso.split("-")[1]);
  return MONTHS_FULL[m - 1];
};

export const dowShort = (iso: string): string => {
  const dow = (new Date(`${iso}T00:00:00Z`).getUTCDay() + 6) % 7;
  return DOW_SHORT[dow];
};

export const initials = (name: string): string =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
