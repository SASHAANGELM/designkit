// Adapted from shadcn/ui. See THIRD_PARTY_NOTICES.md.
import { Content, Portal } from "@radix-ui/react-tooltip";
import type { ComponentProps } from "react";

export {
  Provider as TooltipProvider,
  Root as Tooltip,
  Trigger as TooltipTrigger,
} from "@radix-ui/react-tooltip";

export function TooltipContent({
  sideOffset = 6,
  ...props
}: ComponentProps<typeof Content>) {
  return (
    <Portal>
      <Content
        data-slot="tooltip-content"
        sideOffset={sideOffset}
        className="z-50 max-w-[150px] rounded-[5px] border border-solid border-studio-border bg-studio-surface px-[8px] py-[5px] text-[11px]"
        {...props}
      />
    </Portal>
  );
}
