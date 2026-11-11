import { Button } from "@/components/ui/button";
import { Check, FileText, MessageSquare } from "lucide-react";
import { useContext, useState } from "react";

import { OrbIcon } from "@/components/orb-icon";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";

import { PreviewStep } from "./demo-context";
import { useTypedText } from "./demo-elements";

export function FindPreview() {
  const step = useContext(PreviewStep);
  const [open, setOpen] = useState(false);
  const [manualQuery, setQuery] = useState("");
  const [selected, setSelected] = useState("");
  const typed = useTypedText("onboarding", step !== null && step >= 2, false);
  const query = step === null ? manualQuery : typed;
  const expanded = step === null ? open : step >= 1;
  const matches = results.filter(
    (result) =>
      !query ||
      (query.length > 1 && "onboarding".startsWith(query.toLowerCase())) ||
      result.title.toLowerCase().includes(query.toLowerCase()),
  );
  return (
    <div className="showcase-window demo-global-search">
      <div className="demo-app-topbar">
        <span className="type-label">Home</span>
        <Button
          variant="outline"
          className="h-9 w-full min-w-0 justify-start gap-2 bg-muted/20 text-muted-foreground hover:bg-accent/40"
          aria-label="Open demo global search"
          onClick={() => setOpen(true)}
        >
          <OrbIcon className="size-4 shrink-0" />
          <span className="truncate">Search anything or ask Orb</span>
          <kbd className="type-caption ml-auto">⌘K</kbd>
        </Button>
      </div>
      <div className="demo-search-app-background" aria-hidden="true">
        <div>Hello, Maya</div>
        <div className="demo-mini-stats">
          <span>
            My open tickets<strong>4</strong>
          </span>
          <span>
            In progress<strong>3</strong>
          </span>
        </div>
        <div className="demo-mini-task">
          Build the first-project checklist<small>ORB-024 · Launch crew</small>
        </div>
      </div>
      {expanded && (
        <div className="demo-search-scrim">
          <div className="demo-search-dialog" aria-label="Demo search results">
            <div className="flex h-12 shrink-0 items-center gap-1 border-b px-3">
              <Button size="sm" variant="secondary">
                Everywhere
              </Button>
            </div>
            <Command
              shouldFilter={false}
              className="h-auto min-h-0 flex-1 rounded-none p-2"
            >
              <CommandInput
                value={query}
                onValueChange={setQuery}
                placeholder="Search anything or ask Orb…"
                aria-label="Search the product demo"
              />
              <CommandList className="min-h-0 max-h-none flex-1">
                <CommandGroup heading="Orb">
                  <CommandItem
                    onSelect={() =>
                      setSelected("Orb opened with your search context")
                    }
                  >
                    <OrbIcon />
                    <span>
                      {query ? `Ask Orb: ${query}` : "Ask Orb anything"}
                    </span>
                  </CommandItem>
                </CommandGroup>
                {matches.map((result) => (
                  <CommandGroup
                    key={result.title}
                    heading={
                      result.detail.startsWith("ORB-")
                        ? "Tickets"
                        : result.detail.split(" · ")[0]
                    }
                  >
                    <CommandItem onSelect={() => setSelected(result.title)}>
                      <result.icon />
                      <span>
                        <span className="block">{result.title}</span>
                        <span className="type-caption text-muted-foreground">
                          {result.detail}
                        </span>
                      </span>
                    </CommandItem>
                  </CommandGroup>
                ))}
                <CommandEmpty>No demo results found.</CommandEmpty>
              </CommandList>
            </Command>
            <div className="demo-palette-footer">
              <span>{selected || "Find something, or ask Orb to help."}</span>
              <button
                onClick={() => setOpen(false)}
                aria-label="Close demo search"
              >
                esc
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

const results = [
  { icon: FileText, title: "Onboarding brief", detail: "Pages · Launch crew" },
  {
    icon: MessageSquare,
    title: "Checklist review",
    detail: "Conversation · Launch crew",
  },
  {
    icon: Check,
    title: "Build the first-project checklist",
    detail: "ORB-024 · In progress",
  },
];
