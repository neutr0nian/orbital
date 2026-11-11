import { cn } from "@/lib/utils";
import { ChevronDown } from "lucide-react";
import { Button } from "./button";
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "./combobox";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "./dropdown-menu";
export function OptionPicker({
  value,
  onChange,
  options,
  label,
  disabled,
  searchable = false,
  className,
}: {
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string; searchText?: string }[];
  label: string;
  disabled?: boolean;
  searchable?: boolean;
  className?: string;
}) {
  if (searchable) {
    return (
      <Combobox
        items={options}
        value={options.find((option) => option.value === value) ?? null}
        onValueChange={(option) => {
          if (option) onChange(option.value);
        }}
        itemToStringLabel={(option) => option.label}
        filter={(option, query) =>
          `${option.label} ${option.searchText ?? ""}`
            .toLowerCase()
            .includes(query.toLowerCase())
        }
        disabled={disabled}
      >
        <ComboboxInput
          className="w-full min-w-0"
          aria-label={label}
          placeholder={`Search ${label.toLowerCase()}…`}
        />
        <ComboboxContent className="min-w-0">
          <ComboboxEmpty>No matches found.</ComboboxEmpty>
          <ComboboxList>
            {(option: (typeof options)[number]) => (
              <ComboboxItem key={option.value} value={option}>
                <span className="min-w-0 flex-1 truncate text-left">
                  {option.label}
                </span>
              </ComboboxItem>
            )}
          </ComboboxList>
        </ComboboxContent>
      </Combobox>
    );
  }
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger
        disabled={disabled}
        render={
          <Button
            type="button"
            variant="outline"
            aria-label={label}
            className={cn("w-full min-w-0 justify-between", className)}
          />
        }
      >
        <span className="truncate">
          {options.find((o) => o.value === value)?.label ?? "Choose…"}
        </span>
        <ChevronDown className="size-4 shrink-0" />
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="start"
        className="max-h-72 max-w-sm overflow-y-auto"
      >
        <DropdownMenuRadioGroup value={value} onValueChange={onChange}>
          {options.map((o) => (
            <DropdownMenuRadioItem key={o.value} value={o.value} closeOnClick>
              <span className="truncate">{o.label}</span>
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
