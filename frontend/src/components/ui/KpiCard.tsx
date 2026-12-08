import { HTMLAttributes, ReactNode } from "react";

export type KpiCardProps = HTMLAttributes<HTMLDivElement> & {
  label: string;
  value: ReactNode;
  unit?: string;
  footer?: ReactNode;
};

export function KpiCard({
  label,
  value,
  unit,
  footer,
  className = "",
  ...props
}: KpiCardProps) {
  return (
    <div
      className={`rounded-xl border border-neutral-200 bg-surface p-4 shadow-card ${className}`}
      {...props}
    >
      <div className="text-[11px] font-medium uppercase tracking-wide text-neutral-500">
        {label}
      </div>
      <div className="mt-1.5 flex items-baseline gap-1">
        <span className="text-2xl font-semibold tabular-nums text-neutral-900">{value}</span>
        {unit && <span className="text-sm text-neutral-500">{unit}</span>}
      </div>
      {footer && <div className="mt-3">{footer}</div>}
    </div>
  );
}
