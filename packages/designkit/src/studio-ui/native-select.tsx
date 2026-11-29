// Adapted from shadcn/ui. See THIRD_PARTY_NOTICES.md.
import type { ComponentProps } from "react";

export function NativeSelect({
  className = "",
  ...props
}: ComponentProps<"select">) {
  return (
    <select
      data-slot="native-select"
      className={`w-full rounded-[5px] border border-solid border-studio-border bg-studio-surface p-[6px] text-xs disabled:text-[#797f83] ${className}`}
      {...props}
    />
  );
}
