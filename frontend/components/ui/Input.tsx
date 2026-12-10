import type {
  InputHTMLAttributes,
  ReactNode,
  SelectHTMLAttributes,
  TextareaHTMLAttributes,
} from "react";

const FIELD_BASE =
  "block w-full rounded-xl border bg-surface text-sm text-text-primary placeholder:text-text-muted transition-colors duration-150 " +
  "focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary " +
  "disabled:bg-surface-muted disabled:text-text-muted disabled:cursor-not-allowed";

const FIELD_BORDER_NORMAL = "border-border-strong hover:border-text-muted";
const FIELD_BORDER_ERROR = "border-danger focus:border-danger focus:ring-danger/20";

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  hasError?: boolean;
  inputSize?: "sm" | "md";
}

export function Input({
  hasError = false,
  inputSize = "md",
  className = "",
  ...props
}: InputProps) {
  const sizeClass = inputSize === "sm" ? "h-9 px-3 py-1.5" : "h-10 px-3.5 py-2";
  return (
    <input
      className={[
        FIELD_BASE,
        sizeClass,
        hasError ? FIELD_BORDER_ERROR : FIELD_BORDER_NORMAL,
        className,
      ]
        .filter(Boolean)
        .join(" ")}
      {...props}
    />
  );
}

export interface TextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  hasError?: boolean;
}

export function Textarea({ hasError = false, className = "", ...props }: TextareaProps) {
  return (
    <textarea
      className={[
        FIELD_BASE,
        "px-3.5 py-2.5 leading-relaxed",
        hasError ? FIELD_BORDER_ERROR : FIELD_BORDER_NORMAL,
        className,
      ]
        .filter(Boolean)
        .join(" ")}
      {...props}
    />
  );
}

export interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  hasError?: boolean;
  selectSize?: "sm" | "md";
}

export function Select({
  hasError = false,
  selectSize = "md",
  className = "",
  children,
  ...props
}: SelectProps) {
  const sizeClass = selectSize === "sm" ? "h-9 px-3 py-1.5" : "h-10 px-3.5 py-2";
  return (
    <select
      className={[
        FIELD_BASE,
        sizeClass,
        hasError ? FIELD_BORDER_ERROR : FIELD_BORDER_NORMAL,
        className,
      ]
        .filter(Boolean)
        .join(" ")}
      {...props}
    >
      {children}
    </select>
  );
}

export interface FormFieldProps {
  id: string;
  label: string;
  hint?: string;
  error?: string | null;
  errorId?: string;
  labelRight?: ReactNode;
  children: ReactNode;
  className?: string;
}

export function FormField({
  id,
  label,
  hint,
  error,
  errorId,
  labelRight,
  children,
  className = "",
}: FormFieldProps) {
  return (
    <div className={className}>
      <div className="flex items-center justify-between gap-2 mb-1.5">
        <label htmlFor={id} className="block text-sm font-medium text-text-primary">
          {label}
        </label>
        {labelRight}
      </div>
      {children}
      {hint && !error && <p className="mt-1.5 text-xs text-text-secondary">{hint}</p>}
      {error && (
        <p id={errorId ?? `${id}-error`} role="alert" className="mt-1.5 text-xs font-medium text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
