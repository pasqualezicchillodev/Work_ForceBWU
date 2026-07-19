const MONTHS = ["Gen", "Feb", "Mar", "Apr", "Mag", "Giu",
  "Lug", "Ago", "Set", "Ott", "Nov", "Dic"];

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
