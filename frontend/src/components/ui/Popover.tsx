import { HTMLAttributes, ReactNode, useEffect } from "react";

export type PopoverProps = HTMLAttributes<HTMLDivElement> & {
  x: number;
  y: number;
  onDismiss: () => void;
  children: ReactNode;
};

/** Fixed-position card anchored to click coords; backdrop click dismisses. */
export function Popover({
  x,
  y,
  onDismiss,
  children,
  className = "",
  style,
  ...props
}: PopoverProps) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onDismiss();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onDismiss]);

  return (
    <>
      <div className="fixed inset-0 z-40" onClick={onDismiss} aria-hidden="true" />
      <div
        role="dialog"
        className={`fixed z-50 w-[268px] rounded-xl border border-neutral-200 bg-surface p-3 shadow-elevated ${className}`}
        style={{ left: x, top: y, ...style }}
        onClick={(e) => e.stopPropagation()}
        {...props}
      >
        {children}
      </div>
    </>
  );
}
