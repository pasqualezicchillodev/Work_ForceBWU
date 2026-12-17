/** Un nome scritto in chat che il backend non ha saputo attribuire con certezza. */
export interface NameDoubt {
  text: string;
  candidates: { id: number; name: string }[];
}

/** Il messaggio a pezzi, come lo restituisce /assistant/chat in `name_doubts`. */
export type DoubtPart = string | NameDoubt;

/** L'id dell'operatore scelto, oppure "none" se per l'utente non è un operatore. */
export type DoubtChoice = number | "none";

/** Il messaggio dopo le scelte: `content` va al backend (segnaposto per gli operatori scelti),
 * `display` resta a schermo con i nomi veri; `ignored` sono le parole dichiarate non operatori. */
export function resolveDoubts(parts: DoubtPart[], choices: DoubtChoice[]) {
  let content = "";
  let display = "";
  const ignored: string[] = [];
  let n = 0;
  for (const part of parts) {
    if (typeof part === "string") {
      content += part;
      display += part;
      continue;
    }
    const choice = choices[n++];
    const picked = part.candidates.find((c) => c.id === choice);
    if (picked) {
      content += `[OP_${picked.id}]`;
      display += picked.name;
    } else {
      content += part.text;
      display += part.text;
      ignored.push(part.text);
    }
  }
  return { content, display, ignored };
}

/** Il nome di un candidato; se due hanno lo stesso nome si aggiunge l'id per distinguerli. */
export function candidateLabel(doubt: NameDoubt, c: { id: number; name: string }): string {
  return doubt.candidates.filter((x) => x.name === c.name).length > 1 ? `${c.name} (id ${c.id})` : c.name;
}

/** Un messaggio della chat. `content` è ciò che torna al backend (con i segnaposto); `display`,
 * se c'è, è ciò che si legge; `ignored` sono le parole dichiarate «non è un operatore» per
 * questo messaggio soltanto; `visibility` limita un messaggio alla sola UI o al solo backend. */
export interface ChatMsg {
  role: "user" | "assistant";
  content: string;
  display?: string;
  ignored?: string[];
  visibility?: "ui" | "backend";
}

/** I messaggi come li vuole /assistant/chat. */
export function toRequest(messages: ChatMsg[]) {
  return messages
    .filter((m) => m.visibility !== "ui")
    .map(({ role, content, ignored }) => ({ role, content, ignored_words: ignored ?? [] }));
}

export function dropAt(messages: ChatMsg[], index: number): ChatMsg[] {
  return messages.filter((_, i) => i !== index);
}

/** Il messaggio dubbio esce dalla sua posizione e quello risolto va in fondo: il backend cerca
 * i dubbi solo nell'ultimo messaggio, e ciò che è arrivato nel frattempo resta. */
export function replaceDoubtful(messages: ChatMsg[], index: number, resolved: ChatMsg): ChatMsg[] {
  return [...dropAt(messages, index), resolved];
}

/** Salva il messaggio come il backend l'ha mascherato, tenendo a schermo il testo scritto. */
export function saveMasked(messages: ChatMsg[], index: number, masked: string): ChatMsg[] {
  if (!masked || !messages[index]) return messages;
  return messages.map((m, i) => (i === index ? { ...m, content: masked, display: m.display ?? m.content } : m));
}

/** Il testo da rimettere nella casella con «Modifica messaggio», senza perdere una bozza. */
export function editedInput(original: string, draft: string): string {
  return draft.trim() ? `${original} ${draft}` : original;
}
