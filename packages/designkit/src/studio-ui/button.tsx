// Adapted from shadcn/ui. See THIRD_PARTY_NOTICES.md.
import type { ComponentProps } from "react";

const variants = {
  plain: "",
  default:
    "border-0 bg-studio-primary text-white enabled:hover:bg-studio-primary-hover",
  outline:
    "border border-solid border-studio-border bg-studio-surface enabled:hover:border-studio-accent",
  ghost:
    "border-0 bg-transparent text-studio-muted enabled:hover:bg-studio-surface enabled:hover:text-inherit",
};

export function Button({
  className = "",
  variant = "default",
  type = "button",
  ...props
}: ComponentProps<"button"> & { variant?: keyof typeof variants }) {
  return (
    <button
      data-slot="button"
      data-variant={variant}
      type={type}
      className={
        variant === "plain"
          ? className
          : `inline-flex shrink-0 items-center justify-center gap-[7px] rounded-[5px] font-[650] whitespace-nowrap ${variants[variant]} ${className}`
      }
      {...props}
    />
  );
}
