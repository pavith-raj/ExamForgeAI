import type { HTMLAttributes, ReactNode, TableHTMLAttributes, TdHTMLAttributes, ThHTMLAttributes } from "react";

export function TableContainer({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <div className={["w-full overflow-x-auto rounded-xl border border-border bg-surface", className].join(" ")}>
      {children}
    </div>
  );
}

export function Table({ className = "", children, ...props }: TableHTMLAttributes<HTMLTableElement>) {
  return (
    <table className={["w-full text-left text-sm border-collapse", className].join(" ")} {...props}>
      {children}
    </table>
  );
}

export function TableHead({ className = "", children, ...props }: HTMLAttributes<HTMLTableSectionElement>) {
  return (
    <thead className={["bg-surface-muted border-b border-border", className].join(" ")} {...props}>
      {children}
    </thead>
  );
}

export function TableRow({ className = "", children, ...props }: HTMLAttributes<HTMLTableRowElement>) {
  return (
    <tr
      className={["border-b border-border last:border-none hover:bg-surface-muted/60 transition-colors", className].join(" ")}
      {...props}
    >
      {children}
    </tr>
  );
}

export function TableHeaderCell({
  className = "",
  children,
  ...props
}: ThHTMLAttributes<HTMLTableCellElement>) {
  return (
    <th
      className={["px-4 py-3 text-xs font-semibold uppercase tracking-wider text-text-secondary", className].join(" ")}
      {...props}
    >
      {children}
    </th>
  );
}

export function TableCell({ className = "", children, ...props }: TdHTMLAttributes<HTMLTableCellElement>) {
  return (
    <td className={["px-4 py-3.5 text-sm text-text-primary align-middle", className].join(" ")} {...props}>
      {children}
    </td>
  );
}
