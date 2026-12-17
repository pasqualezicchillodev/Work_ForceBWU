import { ApiError } from "../api/client";
import { t, tryT } from "./i18n";

/** Azione dell'assistente in attesa di conferma, come la restituisce /assistant/chat. */
export interface PendingAction {
  id: number;
  tool_name: string;
  payload: Record<string, unknown>;
  /** nomi di operatori, team e piani a cui puntano gli id del payload
   * ("inesistente" se l'id non esiste) */
  labels?: Record<string, string | string[]>;
  batch_id?: string | null;
}

export interface PendingField {
  key: string;
  label: string;
  value: string;
  /** l'id grezzo, quando `value` mostra il nome risolto dal server */
  ids: string | null;
}

function fieldValue(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (Array.isArray(value)) return value.length ? value.join(", ") : null;
  if (typeof value === "boolean") return value ? t("common.yes") : t("common.no");
  return String(value);
}

/** Righe della card di conferma: gli id diventano nomi, così un riferimento
 * sbagliato si riconosce prima di confermare. */
export function pendingFields(
  payload: Record<string, unknown>,
  labels: Record<string, string | string[]> = {},
): PendingField[] {
  const fields: PendingField[] = [];
  for (const [key, raw] of Object.entries(payload)) {
    const rawValue = fieldValue(raw);
    if (rawValue === null) continue;
    const named = key in labels ? fieldValue(labels[key]) : null;
    fields.push({
      key,
      label: tryT(`field.${key}`) ?? key,
      value: named ?? rawValue,
      ids: named === null ? null : rawValue,
    });
  }
  return fields;
}

/** Vero solo se il backend ha chiuso lo stato dell'azione (fallimento confermato o 409 già risolta). */
export function isTerminalActionError(err: unknown): boolean {
  return err instanceof ApiError && (err.actionStatus === "failed" || err.status === 409);
}

/** Aggiorna il lotto di azioni in attesa dopo una conferma/rifiuto/errore: tiene separati i batch
 * diversi e quando un batch non ha più card aperte restituisce i suoi id per `/assistant/resume`. */
export function resolveBatchStep(
  pending: PendingAction[],
  resolvedByBatch: Record<string, number[]>,
  actionId: number,
  removed: boolean,
): { pending: PendingAction[]; resolvedByBatch: Record<string, number[]>; readyToResume: number[] | null } {
  if (!removed) return { pending, resolvedByBatch, readyToResume: null };
  const target = pending.find((a) => a.id === actionId);
  const batchKey = target?.batch_id ?? "";
  const nextPending = pending.filter((a) => a.id !== actionId);
  const prevIds = resolvedByBatch[batchKey] ?? [];
  const nextIds = prevIds.includes(actionId) ? prevIds : [...prevIds, actionId];
  const stillOpen = nextPending.some((a) => (a.batch_id ?? "") === batchKey);
  if (!stillOpen) {
    const rest = { ...resolvedByBatch };
    delete rest[batchKey];
    return { pending: nextPending, resolvedByBatch: rest, readyToResume: nextIds };
  }
  return {
    pending: nextPending,
    resolvedByBatch: { ...resolvedByBatch, [batchKey]: nextIds },
    readyToResume: null,
  };
}
