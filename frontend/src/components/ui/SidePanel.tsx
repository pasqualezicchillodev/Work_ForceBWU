import { ReactNode, useState } from "react";

export type SidePanelProps = {
  title: string;
  children: ReactNode;
  /** Uncontrolled initial state; ignored when `open` is provided. */
  defaultOpen?: boolean;
  /** Controlled state, for pages that must force the panel open (e.g. row edit). */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
};

export function SidePanel({
  title, children, defaultOpen = true, open, onOpenChange,
}: SidePanelProps) {
  const [uncontrolled, setUncontrolled] = useState(defaultOpen);
  const isOpen = open ?? uncontrolled;
  const toggle = () => {
    const next = !isOpen;
    setUncontrolled(next);
    onOpenChange?.(next);
  };

  const toggleButton = (
    <button
      onClick={toggle}
      aria-expanded={isOpen}
      aria-label={isOpen ? `Chiudi ${title}` : `Apri ${title}`}
      className="rounded-md p-1 text-neutral-500 transition-colors hover:bg-neutral-100
        hover:text-neutral-900 focus-visible:outline-none focus-visible:ring-2
        focus-visible:ring-brand-600"
    >
      <ChevronIcon dir={isOpen ? "left" : "right"} />
    </button>
  );

  if (!isOpen)
    return (
      <div className="flex w-10 shrink-0 justify-center rounded-lg border border-neutral-200
          bg-surface py-2 shadow-card">
        {toggleButton}
      </div>
    );

  return (
    <div className="w-72 shrink-0 rounded-lg border border-neutral-200 bg-surface shadow-card">
      <div className="flex items-center justify-between border-b border-neutral-200 px-4 py-2.5">
        <h3 className="text-sm font-semibold text-neutral-900">{title}</h3>
        {toggleButton}
      </div>
      <div className="p-4">{children}</div>
    </div>
  );
}

function ChevronIcon({ dir }: { dir: "left" | "right" }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}
      strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4" aria-hidden="true">
      <path d={dir === "left" ? "m15 18-6-6 6-6" : "m9 18 6-6-6-6"} />
    </svg>
  );
}
