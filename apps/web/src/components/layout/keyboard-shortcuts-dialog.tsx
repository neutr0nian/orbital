import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

const shortcuts = [
  ["Search or ask Orb", "⌘ / Ctrl + K"],
  ["Open Orb panel", "⌘ / Ctrl + J"],
  ["Toggle sidebar", "⌘ / Ctrl + B"],
  ["Send message", "Enter"],
  ["New line in message", "Shift + Enter"],
  ["Insert blocks, Pages or tickets", "/"],
  ["Mention a participant or Orb", "@"],
  ["Bold", "⌘ / Ctrl + B (in editor)"],
  ["Italic", "⌘ / Ctrl + I"],
  ["Underline", "⌘ / Ctrl + U"],
  ["Close a dialog or menu", "Esc"],
];

export function KeyboardShortcutsDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85svh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Keyboard shortcuts</DialogTitle>
          <DialogDescription>
            Use ⌘ on Mac or Ctrl on Windows and Linux. Editor shortcuts apply
            while typing.
          </DialogDescription>
        </DialogHeader>
        <dl className="space-y-3">
          {shortcuts.map(([label, keys]) => (
            <div
              key={label}
              className="flex items-center justify-between gap-4"
            >
              <dt className="type-body">{label}</dt>
              <dd>
                <kbd className="type-caption whitespace-nowrap rounded border bg-muted px-2 py-1">
                  {keys}
                </kbd>
              </dd>
            </div>
          ))}
        </dl>
      </DialogContent>
    </Dialog>
  );
}
