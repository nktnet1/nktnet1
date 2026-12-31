// Local shadcn/ui-style primitives: Radix behaviour and Tailwind styling.
import { cva, type VariantProps } from "class-variance-authority";
import { type ClassValue, clsx } from "clsx";
import { Check } from "lucide-react";
import {
  DropdownMenu,
  Popover as PopoverPrimitive,
  Tabs as TabsPrimitive,
  Tooltip as TooltipPrimitive,
} from "radix-ui";
import type { ComponentProps } from "react";
import { twMerge } from "tailwind-merge";

const cn = (...inputs: ClassValue[]) => twMerge(clsx(inputs));
export const buttonVariants = cva(
  "inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-md border border-line bg-panel text-sm font-medium text-ink shadow-xs transition-colors outline-none hover:bg-subtle focus-visible:ring-2 focus-visible:ring-link focus-visible:ring-offset-2 focus-visible:ring-offset-canvas disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      size: {
        default: "h-9 px-3",
        icon: "size-9",
      },
    },
    defaultVariants: { size: "default" },
  },
);

export const Button = ({
  className,
  size,
  ...props
}: ComponentProps<"button"> & VariantProps<typeof buttonVariants>) => (
  <button
    type="button"
    data-slot="button"
    className={cn(buttonVariants({ size }), className)}
    {...props}
  />
);

export const Input = ({ className, ...props }: ComponentProps<"input">) => (
  <input
    data-slot="input"
    className={cn(
      "h-9 w-full min-w-0 rounded-md border border-line bg-panel px-3 text-sm text-ink shadow-xs outline-none placeholder:text-muted focus-visible:ring-2 focus-visible:ring-link focus-visible:ring-offset-2 focus-visible:ring-offset-canvas",
      className,
    )}
    {...props}
  />
);

export const TooltipProvider = TooltipPrimitive.Provider;
export const Tooltip = TooltipPrimitive.Root;
export const TooltipTrigger = TooltipPrimitive.Trigger;
export const TooltipContent = ({
  className,
  ...props
}: ComponentProps<typeof TooltipPrimitive.Content>) => (
  <TooltipPrimitive.Portal>
    <TooltipPrimitive.Content
      data-slot="tooltip-content"
      side="bottom"
      sideOffset={8}
      align="end"
      collisionPadding={12}
      className={cn(
        "z-50 max-w-(--radix-tooltip-content-available-width) rounded-md border border-line bg-panel px-3 py-1.5 text-sm text-ink shadow-md [overflow-wrap:anywhere]",
        className,
      )}
      {...props}
    />
  </TooltipPrimitive.Portal>
);

export const Menu = DropdownMenu.Root;
export const MenuTrigger = DropdownMenu.Trigger;
export const MenuRadioGroup = DropdownMenu.RadioGroup;
const itemClass =
  "relative flex cursor-default select-none items-center gap-2 rounded-sm px-2 py-1.5 text-sm outline-none data-highlighted:bg-subtle data-disabled:pointer-events-none data-disabled:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0";

export const MenuContent = ({
  className,
  ...props
}: ComponentProps<typeof DropdownMenu.Content>) => (
  <DropdownMenu.Portal>
    <DropdownMenu.Content
      data-slot="dropdown-menu-content"
      sideOffset={5}
      align="end"
      collisionPadding={12}
      className={cn(
        "z-50 max-h-(--radix-dropdown-menu-content-available-height) min-w-36 overflow-y-auto rounded-md border border-line bg-panel p-1 text-ink shadow-lg",
        className,
      )}
      {...props}
    />
  </DropdownMenu.Portal>
);

export const MenuRadioItem = ({
  children,
  ...props
}: ComponentProps<typeof DropdownMenu.RadioItem>) => (
  <DropdownMenu.RadioItem className={itemClass} {...props}>
    {children}
    <span className="ml-auto flex size-4 shrink-0 items-center justify-center">
      <DropdownMenu.ItemIndicator>
        <Check aria-hidden="true" />
      </DropdownMenu.ItemIndicator>
    </span>
  </DropdownMenu.RadioItem>
);

export const Popover = PopoverPrimitive.Root;
export const PopoverTrigger = PopoverPrimitive.Trigger;
export const PopoverContent = ({
  className,
  ...props
}: ComponentProps<typeof PopoverPrimitive.Content>) => (
  <PopoverPrimitive.Portal>
    <PopoverPrimitive.Content
      data-slot="popover-content"
      sideOffset={5}
      align="end"
      collisionPadding={12}
      className={cn(
        "z-50 max-h-(--radix-popover-content-available-height) overflow-y-auto rounded-md border border-line bg-panel p-1 text-ink shadow-lg",
        className,
      )}
      {...props}
    />
  </PopoverPrimitive.Portal>
);

export const Tabs = TabsPrimitive.Root;

export const TabsList = (props: ComponentProps<typeof TabsPrimitive.List>) => (
  <TabsPrimitive.List
    data-slot="tabs-list"
    className="mt-5 inline-flex min-h-9 w-fit max-w-full items-center gap-1 rounded-lg bg-subtle p-1 text-muted"
    {...props}
  />
);

export const TabsTrigger = (
  props: ComponentProps<typeof TabsPrimitive.Trigger>,
) => (
  <TabsPrimitive.Trigger
    data-slot="tabs-trigger"
    className="inline-flex h-full flex-1 cursor-pointer items-center justify-center whitespace-nowrap rounded-md border border-transparent px-2 py-1 sm:px-3 text-sm font-medium transition-colors outline-none hover:text-ink focus-visible:ring-2 focus-visible:ring-link data-[state=active]:border-line data-[state=active]:bg-panel data-[state=active]:text-ink data-[state=active]:shadow-xs"
    {...props}
  />
);

export const TabsContent = (
  props: ComponentProps<typeof TabsPrimitive.Content>,
) => (
  <TabsPrimitive.Content
    data-slot="tabs-content"
    className="rounded-md outline-none focus-visible:ring-2 focus-visible:ring-link"
    {...props}
  />
);
