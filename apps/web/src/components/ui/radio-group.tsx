import { Radio as RadioPrimitive } from "@base-ui/react/radio";
import { RadioGroup } from "@base-ui/react/radio-group";
import { cn } from "cn";

export { RadioGroup };
export function RadioGroupItem({
  className,
  ...props
}: RadioPrimitive.Root.Props<string>) {
  return (
    <RadioPrimitive.Root
      data-slot="radio-group-item"
      className={cn(
        "inline-flex size-3.5 shrink-0 cursor-pointer items-center justify-center rounded-full border border-input bg-background text-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring/50 data-checked:border-primary data-disabled:opacity-50",
        className,
      )}
      {...props}
    >
      <RadioPrimitive.Indicator className="size-1.5 rounded-full bg-primary" />
    </RadioPrimitive.Root>
  );
}
