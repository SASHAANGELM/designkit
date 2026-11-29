// Adapted from shadcn/ui. See THIRD_PARTY_NOTICES.md.
import { Content } from "@radix-ui/react-popover";
import type { ComponentProps } from "react";

export {
  Anchor as PopoverAnchor,
  Close as PopoverClose,
  Portal as PopoverPortal,
  Root as Popover,
  Trigger as PopoverTrigger,
} from "@radix-ui/react-popover";

export function PopoverContent({
  className = "",
  ...props
}: ComponentProps<typeof Content>) {
  return (
    <Content
      data-slot="popover-content"
      collisionPadding={12}
      onOpenAutoFocus={(event) => event.preventDefault()}
      className={`z-10 overflow-auto rounded-lg border border-solid border-studio-border bg-studio-popover p-[5px] shadow-[0_8px_20px_#0005] outline-none ${className}`}
      {...props}
    />
  );
}
