import { Button } from "./button.js";
import { Icon } from "./icon.js";

export function SidebarSectionHeading({
  id,
  label,
  controls,
  expanded,
  disabled,
  title,
  onToggle,
}: {
  id: string;
  label: string;
  controls: string;
  expanded: boolean;
  disabled?: boolean;
  title?: string;
  onToggle: () => void;
}) {
  return (
    <h2 id={id} className="m-0 min-w-0 flex-1 text-xs font-[670]">
      <Button
        variant="plain"
        className="flex min-h-7 w-full items-center gap-1.5 rounded-[5px] px-[7px] enabled:hover:bg-studio-surface [&>svg]:size-[13px] [&>svg]:-rotate-90 [&>svg]:text-studio-muted aria-expanded:[&>svg]:rotate-0"
        aria-expanded={expanded}
        aria-controls={controls}
        disabled={disabled}
        title={title}
        onClick={onToggle}
      >
        <Icon name="chevron" />
        {label}
      </Button>
    </h2>
  );
}
