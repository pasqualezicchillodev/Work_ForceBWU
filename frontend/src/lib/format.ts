export const formatDate = (iso: string): string => {
  const [y, m, d] = iso.split("-");
  return `${d}-${m}-${y}`;
};

export const formatDateShort = (iso: string): string => {
  const [, m, d] = iso.split("-");
  return `${d}-${m}`;
};

export const formatHour = (h: number): string => `${String(h).padStart(2, "0")}:00`;
