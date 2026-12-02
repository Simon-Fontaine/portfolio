/**
 * The small building blocks. Sizes: controls are 32 px high (28 px small),
 * 8 px round; text inside is 14 px (13 px small).
 */
import Link from "next/link";
import type {
  ButtonHTMLAttributes,
  InputHTMLAttributes,
  ReactNode,
  SelectHTMLAttributes,
  TextareaHTMLAttributes,
} from "react";
import { channels } from "~/lib/vocab";
import { Icon, type IconName } from "./icons";

export function cn(...classes: (string | false | null | undefined)[]) {
  return classes.filter(Boolean).join(" ");
}

type Variant = "primary" | "secondary" | "ghost" | "danger";
type Size = "sm" | "md";

const variants: Record<Variant, string> = {
  primary:
    "bg-accent text-accent-ink hover:bg-accent-hover shadow-sm disabled:opacity-50",
  secondary:
    "bg-surface text-ink border border-line hover:bg-hover hover:border-line-strong shadow-sm disabled:opacity-50",
  ghost: "text-ink-2 hover:text-ink hover:bg-hover disabled:opacity-40",
  danger: "text-red hover:bg-red-soft disabled:opacity-40",
};

const sizes: Record<Size, string> = {
  sm: "h-7 px-2.5 gap-1.5 text-sm",
  md: "h-8 px-3 gap-2 text-base",
};

export function buttonClass(
  variant: Variant = "secondary",
  size: Size = "md",
  extra?: string,
) {
  return cn(
    "inline-flex shrink-0 select-none items-center justify-center whitespace-nowrap rounded-md font-medium transition-colors duration-150",
    variants[variant],
    sizes[size],
    extra,
  );
}

export function Button({
  variant = "secondary",
  size = "md",
  icon,
  busy,
  className,
  children,
  type = "button",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant;
  size?: Size;
  icon?: IconName;
  busy?: boolean;
}) {
  return (
    <button
      type={type}
      className={buttonClass(variant, size, className)}
      disabled={busy || props.disabled}
      {...props}
    >
      {busy ? (
        <Spinner size={size === "sm" ? 13 : 15} />
      ) : (
        icon && <Icon name={icon} size={size === "sm" ? 14 : 16} />
      )}
      {children}
    </button>
  );
}

export function ButtonLink({
  href,
  variant = "secondary",
  size = "md",
  icon,
  className,
  children,
  ...props
}: {
  href: string;
  variant?: Variant;
  size?: Size;
  icon?: IconName;
  className?: string;
  children?: ReactNode;
  download?: boolean | string;
  target?: string;
}) {
  const content = (
    <>
      {icon && <Icon name={icon} size={size === "sm" ? 14 : 16} />}
      {children}
    </>
  );
  if (href.startsWith("/api/") || props.download !== undefined)
    return (
      <a
        href={href}
        className={buttonClass(variant, size, className)}
        {...props}
      >
        {content}
      </a>
    );
  return (
    <Link
      href={href}
      className={buttonClass(variant, size, className)}
      {...props}
    >
      {content}
    </Link>
  );
}

export function IconButton({
  icon,
  label,
  size = "md",
  className,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  icon: IconName;
  label: string;
  size?: Size;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={cn(
        "inline-flex shrink-0 items-center justify-center rounded-md text-ink-3 transition-colors duration-150 hover:bg-hover hover:text-ink disabled:opacity-35 disabled:hover:bg-transparent",
        size === "sm" ? "size-7" : "size-8",
        className,
      )}
      {...props}
    >
      <Icon name={icon} size={size === "sm" ? 15 : 17} />
    </button>
  );
}

export function Spinner({ size = 15 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      className="animate-spin"
      aria-hidden="true"
    >
      <circle
        cx="12"
        cy="12"
        r="9"
        fill="none"
        stroke="currentColor"
        strokeOpacity="0.25"
        strokeWidth="3"
      />
      <path
        d="M21 12a9 9 0 0 0-9-9"
        fill="none"
        stroke="currentColor"
        strokeWidth="3"
        strokeLinecap="round"
      />
    </svg>
  );
}

// ── Form controls ────────────────────────────────────────────────────────────

const control =
  "min-w-0 rounded-md border border-line bg-surface px-2.5 text-ink shadow-sm transition-colors duration-150 hover:border-line-strong focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent-soft disabled:bg-sunken disabled:text-ink-2";

export function Input({
  className,
  ...props
}: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={cn(control, "h-8", className)} {...props} />;
}

export function Textarea({
  className,
  ...props
}: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      className={cn(
        control,
        "min-h-16 resize-none py-1.5 leading-relaxed [field-sizing:content]",
        className,
      )}
      {...props}
    />
  );
}

export function Select({
  className,
  children,
  ...props
}: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <span className={cn("relative block", className)}>
      <select
        className={cn(
          control,
          "h-8 w-full cursor-pointer appearance-none pr-8",
        )}
        {...props}
      >
        {children}
      </select>
      <Icon
        name="chevronDown"
        size={15}
        className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-ink-3"
      />
    </span>
  );
}

/** The channel of an application, from the fixed list. */
export function ChannelSelect({
  value,
  onChange,
  className,
}: {
  value: string;
  onChange: (value: string) => void;
  className?: string;
}) {
  const options =
    !value || channels.includes(value) ? channels : [value, ...channels];
  return (
    <Select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className={className}
    >
      <option value="">Choisir…</option>
      {options.map((c) => (
        <option key={c} value={c}>
          {c}
        </option>
      ))}
    </Select>
  );
}

export function Field({
  label,
  hint,
  error,
  children,
  className,
}: {
  label: ReactNode;
  hint?: ReactNode;
  error?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    // biome-ignore lint/a11y/noLabelWithoutControl: the control is a child
    <label className={cn("flex flex-col gap-1.5", className)}>
      <span className="text-sm font-medium text-ink-2">{label}</span>
      {children}
      {error ? (
        <span className="text-sm text-red">{error}</span>
      ) : (
        hint && <span className="text-sm text-ink-3">{hint}</span>
      )}
    </label>
  );
}

export function Checkbox({
  checked,
  onChange,
  label,
  disabled,
  className,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label?: ReactNode;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <label
      className={cn(
        "inline-flex cursor-pointer select-none items-center gap-2",
        disabled && "cursor-default opacity-50",
        className,
      )}
    >
      <span
        className={cn(
          "relative flex size-4 shrink-0 items-center justify-center rounded-[5px] border transition-colors duration-150",
          checked
            ? "border-accent bg-accent text-accent-ink"
            : "border-line-strong bg-surface",
        )}
      >
        <input
          type="checkbox"
          className="absolute inset-0 cursor-pointer opacity-0"
          checked={checked}
          disabled={disabled}
          onChange={(e) => onChange(e.target.checked)}
        />
        {checked && <Icon name="check" size={12} strokeWidth={3} />}
      </span>
      {label && <span>{label}</span>}
    </label>
  );
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  size = "md",
  className,
}: {
  value: T;
  options: { value: T; label: ReactNode; title?: string }[];
  onChange: (value: T) => void;
  size?: Size;
  className?: string;
}) {
  return (
    <div
      role="radiogroup"
      className={cn(
        "inline-flex rounded-md border border-line bg-sunken p-0.5",
        className,
      )}
    >
      {options.map((option) => (
        // biome-ignore lint/a11y/useSemanticElements: a segmented control styled as buttons
        <button
          key={option.value}
          type="button"
          role="radio"
          aria-checked={value === option.value}
          title={option.title}
          onClick={() => onChange(option.value)}
          className={cn(
            "rounded-[5px] px-2.5 font-medium transition-colors duration-150",
            size === "sm" ? "h-6 text-sm" : "h-7 text-base",
            value === option.value
              ? "bg-surface text-ink shadow-sm"
              : "text-ink-2 hover:text-ink",
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

// ── Layout ───────────────────────────────────────────────────────────────────

export function PageHeader({
  title,
  description,
  actions,
  back,
}: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  back?: { href: string; label: string };
}) {
  return (
    <header className="mb-8">
      {back && (
        <Link
          href={back.href}
          className="mb-3 inline-flex items-center gap-1 text-sm text-ink-2 transition-colors hover:text-ink"
        >
          <Icon name="arrowLeft" size={14} />
          {back.label}
        </Link>
      )}
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <h1 className="font-display text-2xl font-semibold tracking-tight">
            {title}
          </h1>
          {description && (
            <div className="mt-1 text-md text-ink-2">{description}</div>
          )}
        </div>
        {actions && <div className="flex items-center gap-2">{actions}</div>}
      </div>
    </header>
  );
}

export function Card({
  title,
  description,
  actions,
  children,
  className,
  bodyClassName,
}: {
  title?: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
}) {
  return (
    <section
      className={cn(
        "rounded-lg border border-line bg-surface shadow-sm",
        className,
      )}
    >
      {(title || actions) && (
        <header className="flex items-start justify-between gap-4 px-5 pt-4">
          <div className="min-w-0">
            {title && <h2 className="text-md font-semibold">{title}</h2>}
            {description && (
              <p className="mt-0.5 text-sm text-ink-2">{description}</p>
            )}
          </div>
          {actions && (
            <div className="-mt-1 -mr-1.5 flex items-center gap-1">
              {actions}
            </div>
          )}
        </header>
      )}
      <div className={cn("px-5 pt-3 pb-5", bodyClassName)}>{children}</div>
    </section>
  );
}

export function Empty({
  icon,
  title,
  children,
  action,
  className,
}: {
  icon?: IconName;
  title: ReactNode;
  children?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-col items-center rounded-lg border border-dashed border-line-strong px-6 py-10 text-center",
        className,
      )}
    >
      {icon && (
        <span className="mb-3 flex size-10 items-center justify-center rounded-full bg-sunken text-ink-3">
          <Icon name={icon} size={20} />
        </span>
      )}
      <p className="text-md font-medium">{title}</p>
      {children && (
        <div className="mt-1 max-w-sm text-base text-ink-2">{children}</div>
      )}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function Badge({
  children,
  tone = "grey",
  className,
}: {
  children: ReactNode;
  tone?: Tone;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex h-5 shrink-0 items-center gap-1 rounded-full px-2 text-xs font-medium whitespace-nowrap",
        tones[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

export type Tone =
  | "grey"
  | "blue"
  | "violet"
  | "amber"
  | "green"
  | "red"
  | "accent";

export const tones: Record<Tone, string> = {
  grey: "bg-sunken text-ink-2",
  blue: "bg-blue-soft text-blue",
  violet: "bg-violet-soft text-violet",
  amber: "bg-amber-soft text-amber",
  green: "bg-green-soft text-green",
  red: "bg-red-soft text-red",
  accent: "bg-accent-soft text-accent",
};

export const dotTones: Record<Tone, string> = {
  grey: "bg-ink-3",
  blue: "bg-blue",
  violet: "bg-violet",
  amber: "bg-amber",
  green: "bg-green",
  red: "bg-red",
  accent: "bg-accent",
};
