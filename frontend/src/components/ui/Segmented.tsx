import { HTMLAttributes } from "react";

export type SegmentedOption<T extends string> = {
  value: T;
  label: string;
};

export type SegmentedProps<T extends string> = Omit<
  HTMLAttributes<HTMLDivElement>,
  "onChange"
> & {
  options: SegmentedOption<T>[];
  value: T;
  onChange: (value: T) => void;
};

export function Segmented<T extends string>({
  options,
  value,
  onChange,
  className = "",
  ...props
}: SegmentedProps<T>) {
  return (
    <div
      role="tablist"
      className={`inline-flex items-center gap-0.5 rounded-full bg-neutral-100 p-0.5 ${className}`}
      {...props}
    >
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(opt.value)}
            className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors ${
              active
                ? "bg-brand-600 text-white"
                : "text-neutral-600 hover:text-neutral-900"
            }`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}
