import { SelectHTMLAttributes, forwardRef } from "react";

export type SelectOption = { value: string | number; label: string };

export type SelectProps = SelectHTMLAttributes<HTMLSelectElement> & {
  options?: SelectOption[];
};

export const Select = forwardRef<HTMLSelectElement, SelectProps>(function Select(
  { className = "", options, children, ...props },
  ref,
) {
  return (
    <select
      ref={ref}
      className={`block w-full rounded-md border border-neutral-300 bg-surface px-2.5 py-1.5 text-sm text-neutral-900 focus:outline-none focus:ring-2 focus:ring-brand-600 focus:border-brand-600 disabled:cursor-not-allowed disabled:bg-neutral-100 disabled:text-neutral-400 ${className}`}
      {...props}
    >
      {options
        ? options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))
        : children}
    </select>
  );
});
