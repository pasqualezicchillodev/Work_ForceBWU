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
