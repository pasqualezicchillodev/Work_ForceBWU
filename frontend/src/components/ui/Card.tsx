import { HTMLAttributes } from "react";

export type CardProps = HTMLAttributes<HTMLDivElement> & {
  title?: string;
};

export function Card({ title, className = "", children, ...props }: CardProps) {
  return (
    <div
      className={`rounded-lg border border-neutral-200 bg-surface shadow-card ${className}`}
      {...props}
    >
      {title && (
        <div className="border-b border-neutral-200 px-4 py-2.5">
          <h3 className="text-sm font-semibold text-neutral-900">{title}</h3>
        </div>
      )}
      <div className="p-4">{children}</div>
    </div>
  );
}
