// Testi della conferma prima di eliminare: la cancellazione va a cascata e non si
// recupera, quindi va detto che cosa sparisce oltre alla riga.

const IRREVERSIBLE = "L'operazione non si può annullare.";

export function operatorDeleteWarning(): string {
  return `Si perdono anche le sue assenze e i suoi turni in tutti i piani, anche passati. ${IRREVERSIBLE}`;
}

export function teamDeleteWarning(assignedOperators: number): string {
  const from =
    assignedOperators === 0
      ? "ai piani"
      : assignedOperators === 1
        ? "all'operatore assegnato e ai piani"
        : `ai ${assignedOperators} operatori assegnati e ai piani`;
  return (
    "Si perdono anche la copertura e i turni del team in tutti i piani, e il team " +
    `viene tolto ${from}. ${IRREVERSIBLE}`
  );
}
