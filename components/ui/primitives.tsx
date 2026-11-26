import { clsx } from "clsx";
import { Children, cloneElement, forwardRef, isValidElement, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type TextareaHTMLAttributes, type SelectHTMLAttributes } from "react";

type Variant = "primary" | "secondary" | "ghost" | "danger" | "accent";
type Size = "sm" | "md" | "lg" | "icon";

const variants: Record<Variant, string> = {
  primary: "bg-text text-bg hover:opacity-90 disabled:opacity-40",
  accent: "bg-accent text-on-accent hover:bg-accent-hover disabled:opacity-40",
  secondary: "bg-surface text-text border border-border hover:bg-surface-2 hover:border-border-strong disabled:opacity-50",
  ghost: "text-muted hover:text-text hover:bg-surface-2 disabled:opacity-40",
  danger: "bg-danger text-white hover:opacity-90 disabled:opacity-40",
};
const sizes: Record<Size, string> = {
  sm: "h-8 px-3 text-[13px] gap-1.5 rounded-lg",
  md: "h-9 px-3.5 text-sm gap-2 rounded-[10px]",
  lg: "h-11 px-5 text-[15px] gap-2 rounded-xl",
  icon: "h-8 w-8 rounded-lg justify-center",
};

export const Button = forwardRef<HTMLButtonElement, ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: Size; loading?: boolean }>(
  function Button({ variant = "secondary", size = "md", loading, className, children, disabled, ...rest }, ref) {
    return (
      <button
        ref={ref}
        className={clsx(
          "inline-flex shrink-0 items-center font-medium whitespace-nowrap transition-[background,opacity,border-color,color] duration-150 select-none disabled:cursor-not-allowed",
          variants[variant],
          sizes[size],
          className,
        )}
        disabled={disabled || loading}
        aria-busy={loading || undefined}
        {...rest}
      >
        {loading ? <Spinner /> : null}
        {children}
      </button>
    );
  },
);

export function Spinner({ className }: { className?: string }) {
  return <span aria-hidden className={clsx("inline-block size-3.5 animate-spin rounded-full border-2 border-current border-r-transparent", className)} />;
}

const field = "w-full rounded-[10px] border border-border bg-surface px-3 text-sm text-text placeholder:text-subtle transition-colors hover:border-border-strong focus:border-accent focus:outline-none focus-visible:outline-none focus:ring-3 focus:ring-accent/30 disabled:opacity-60 aria-[invalid=true]:border-danger";

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function Input({ className, ...rest }, ref) {
  return <input ref={ref} className={clsx(field, "h-10", className)} {...rest} />;
});

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(function Textarea({ className, ...rest }, ref) {
  return <textarea ref={ref} className={clsx(field, "min-h-24 py-2.5 leading-relaxed", className)} {...rest} />;
});

export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(function Select({ className, ...rest }, ref) {
  return <select ref={ref} className={clsx(field, "h-10 pr-8", className)} {...rest} />;
});

export function Field({ label, hint, error, htmlFor, children }: { label: string; hint?: ReactNode; error?: string | null; htmlFor: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={htmlFor} className="text-[13px] font-medium text-text">
        {label}
      </label>
      {linkField(children, htmlFor, error, hint)}
      {error ? (
        <p id={`${htmlFor}-error`} role="alert" className="text-[13px] text-danger">
          {error}
        </p>
      ) : hint ? (
        <p id={`${htmlFor}-hint`} className="text-[13px] text-muted">{hint}</p>
      ) : null}
    </div>
  );
}

/** Ties the field's error or hint to its input for screen readers (audit G25). */
function linkField(children: ReactNode, id: string, error?: string | null, hint?: ReactNode) {
  const only = Children.count(children) === 1 ? Children.toArray(children)[0] : null;
  if (!isValidElement<{ "aria-describedby"?: string; "aria-invalid"?: boolean }>(only)) return children;
  const describedBy = error ? `${id}-error` : hint ? `${id}-hint` : undefined;
  return cloneElement(only, { "aria-describedby": describedBy, ...(error ? { "aria-invalid": true } : {}) });
}

export function Card({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={clsx("rounded-[var(--radius-card)] border border-border bg-surface", className)}>{children}</div>;
}

type Tone = "neutral" | "accent" | "success" | "warning" | "danger";
const tones: Record<Tone, string> = {
  neutral: "bg-surface-2 text-muted",
  accent: "bg-accent-soft text-accent-text",
  success: "bg-success-soft text-success",
  warning: "bg-warning-soft text-warning",
  danger: "bg-danger-soft text-danger",
};
export function Badge({ tone = "neutral", className, children }: { tone?: Tone; className?: string; children: ReactNode }) {
  return <span className={clsx("inline-flex h-5 items-center gap-1 rounded-md px-1.5 text-[11px] font-medium", tones[tone], className)}>{children}</span>;
}

export function Notice({ tone = "neutral", title, children, action }: { tone?: Tone; title?: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div role={tone === "danger" ? "alert" : "status"} className={clsx("flex items-start gap-3 rounded-xl px-3.5 py-3 text-sm", tones[tone])}>
      <div className="flex-1">
        {title ? <p className="font-medium text-text">{title}</p> : null}
        {children ? <div className={clsx(title && "mt-0.5", "text-[13px] leading-relaxed")}>{children}</div> : null}
      </div>
      {action}
    </div>
  );
}

export function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="inline-flex h-5 min-w-5 items-center justify-center rounded border border-border bg-surface-2 px-1 font-mono text-[11px] text-muted">{children}</kbd>;
}
