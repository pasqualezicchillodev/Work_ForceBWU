import { HTMLAttributes } from "react";

export type AlertTone = "danger" | "warning" | "info" | "success";

export type AlertProps = HTMLAttributes<HTMLDivElement> & {
  tone: AlertTone;
};

const toneStyles: Record<AlertTone, string> = {
  danger: "border-danger-200 bg-danger-50 text-danger-800",
  warning: "border-warning-200 bg-warning-50 text-warning-800",
  info: "border-info-200 bg-info-50 text-info-800",
  success: "border-success-200 bg-success-50 text-success-800",
};

export function Alert({ tone, className = "", children, ...props }: AlertProps) {
  return (
    <div
      role={tone === "danger" ? "alert" : "status"}
      className={`rounded-lg border px-3 py-2.5 text-sm ${toneStyles[tone]} ${className}`}
      {...props}
    >
      {children}
    </div>
  );
}
