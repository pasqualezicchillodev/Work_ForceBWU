// Messaggio da mostrare per una risposta di errore del backend. Le HTTPException
// hanno `detail` stringa; gli errori di validazione di FastAPI (422) hanno una lista
// di oggetti con `msg`, che pydantic prefissa con "Value error, ".
export function apiErrorMessage(text: string): string {
  let detail: unknown;
  try {
    detail = JSON.parse(text)?.detail;
  } catch {
    return text; // corpo non-JSON: si usa il testo grezzo
  }
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail)) {
    const msgs = detail
      .map((d) => (typeof d?.msg === "string" ? d.msg.replace(/^Value error, /, "") : null))
      .filter((m): m is string => !!m);
    if (msgs.length) return msgs.join("; ");
  }
  return text;
}
