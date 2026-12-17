import { ReactNode } from "react";
import { useT } from "../lib/i18n";
import { Button, Popover } from "./ui";

interface Props {
  x: number;
  y: number;
  /** Domanda, es. "Eliminare il piano X?". */
  question: ReactNode;
  /** Che cosa si perde oltre alla riga. */
  detail: string;
  onCancel: () => void;
  onConfirm: () => void;
}

/** Conferma prima di un'eliminazione che non si può annullare. */
export default function ConfirmDelete({ x, y, question, detail, onCancel, onConfirm }: Props) {
  const t = useT();
  return (
    <Popover x={x} y={y} onDismiss={onCancel} aria-label={t("del.confirmLabel")}>
      <div className="space-y-3">
        <div className="text-sm text-neutral-800">
          {question}
          <div className="mt-1 text-xs text-neutral-500">{detail}</div>
        </div>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" size="sm" autoFocus onClick={onCancel}>
            {t("common.cancel")}
          </Button>
          <Button variant="danger" size="sm" onClick={onConfirm}>
            {t("common.delete")}
          </Button>
        </div>
      </div>
    </Popover>
  );
}
