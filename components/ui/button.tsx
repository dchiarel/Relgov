import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";

type Variant = "primary" | "secondary" | "ghost" | "danger";
type Size = "md" | "lg" | "sm";

const base =
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-control font-medium transition-[background-color,border-color,color,transform] duration-150 ease-out-quart active:scale-[0.98] disabled:pointer-events-none disabled:opacity-55 select-none";

const variants: Record<Variant, string> = {
  primary: "bg-brand text-white hover:bg-brand-strong active:bg-brand-deep",
  secondary: "border border-line-strong bg-surface text-ink hover:border-ink-faint hover:bg-sunken",
  ghost: "text-brand hover:bg-brand-soft",
  danger: "border border-danger/30 bg-surface text-danger hover:bg-danger-soft",
};

const sizes: Record<Size, string> = {
  sm: "h-9 px-3 text-sm [&_svg]:size-4",
  md: "h-11 px-4 text-[15px] [&_svg]:size-[18px]",
  lg: "h-12 px-5 text-base [&_svg]:size-5",
};

export function buttonClass(variant: Variant = "primary", size: Size = "md", extra = "") {
  return `${base} ${variants[variant]} ${sizes[size]} ${extra}`;
}

type Common = { variant?: Variant; size?: Size; icon?: ReactNode; children?: ReactNode; className?: string };

export function Button({ variant, size, icon, children, className = "", ...rest }: Common & Omit<ComponentProps<"button">, "children">) {
  return (
    <button className={buttonClass(variant, size, className)} {...rest}>
      {icon}
      {children}
    </button>
  );
}

export function ButtonLink({ variant, size, icon, children, className = "", ...rest }: Common & Omit<ComponentProps<typeof Link>, "children">) {
  return (
    <Link className={buttonClass(variant, size, className)} {...rest}>
      {icon}
      {children}
    </Link>
  );
}
