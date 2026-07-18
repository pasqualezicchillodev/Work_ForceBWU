import {
  HTMLAttributes,
  TableHTMLAttributes,
  TdHTMLAttributes,
  ThHTMLAttributes,
} from "react";

/**
 * Styled table primitives. Usage:
 *
 *   <Table>
 *     <THead>
 *       <TRow><TH>Name</TH><TH>Team</TH></TRow>
 *     </THead>
 *     <tbody>
 *       <TRow><TCell>...</TCell><TCell>...</TCell></TRow>
 *     </tbody>
 *   </Table>
 *
 * `tbody` is plain native markup on purpose — TRow/TCell work inside either
 * thead or tbody, no separate wrapper needed.
 */
export function Table({
  className = "",
  children,
  ...props
}: TableHTMLAttributes<HTMLTableElement>) {
  return (
    <div className="overflow-x-auto rounded-lg border border-neutral-200">
      <table className={`w-full text-left text-sm ${className}`} {...props}>
        {children}
      </table>
    </div>
  );
}

export function THead({
  className = "",
  children,
  ...props
}: HTMLAttributes<HTMLTableSectionElement>) {
  return (
    <thead className={`bg-neutral-50 ${className}`} {...props}>
      {children}
    </thead>
  );
}

export function TRow({
  className = "",
  children,
  ...props
}: HTMLAttributes<HTMLTableRowElement>) {
  return (
    <tr
      className={`border-b border-neutral-200 last:border-0 hover:bg-neutral-50 transition-colors ${className}`}
      {...props}
    >
      {children}
    </tr>
  );
}

export function TH({
  className = "",
  children,
  ...props
}: ThHTMLAttributes<HTMLTableCellElement>) {
  return (
    <th
      scope="col"
      className={`px-3 py-2 text-xs font-medium text-neutral-500 whitespace-nowrap ${className}`}
      {...props}
    >
      {children}
    </th>
  );
}

export function TCell({
  className = "",
  children,
  ...props
}: TdHTMLAttributes<HTMLTableCellElement>) {
  return (
    <td className={`px-3 py-2 text-neutral-700 ${className}`} {...props}>
      {children}
    </td>
  );
}
