import { t } from "./i18n";

// Testi della conferma prima di eliminare: la cancellazione va a cascata e non si
// recupera, quindi va detto che cosa sparisce oltre alla riga.

export function operatorDeleteWarning(): string {
  return t("del.operator", { irreversible: t("del.irreversible") });
}

export function planDeleteWarning(): string {
  return t("del.plan", { irreversible: t("del.irreversible") });
}

export function teamDeleteWarning(assignedOperators: number): string {
  const from =
    assignedOperators === 0
      ? t("del.from0")
      : assignedOperators === 1
        ? t("del.from1")
        : t("del.fromN", { n: assignedOperators });
  return t("del.team", { from, irreversible: t("del.irreversible") });
}
