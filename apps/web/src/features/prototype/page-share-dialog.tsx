import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

/** Single-page access editing; bulk sharing adds recipients without removing existing access. */
export function PageShareDialog({
  count,
  initial,
  recipients,
  onSave,
  onClose,
}: {
  count: number;
  initial: string[];
  recipients: string[];
  onSave: (names: string[]) => void;
  onClose: () => void;
}) {
  const [names, setNames] = useState(initial);
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {count === 1 ? "Share Page" : `Share ${count} Pages`}
          </DialogTitle>
          <DialogDescription>
            {count === 1
              ? "Choose who can edit this Page."
              : "Add editors to the selected Pages. Existing access is preserved."}{" "}
            No invitations are sent in the demo.
          </DialogDescription>
        </DialogHeader>
        {recipients.map((name) => (
          <label key={name} className="flex items-center gap-3">
            <Checkbox
              checked={names.includes(name)}
              onCheckedChange={(checked) =>
                setNames((current) =>
                  checked
                    ? [...current, name]
                    : current.filter((value) => value !== name),
                )
              }
            />
            {name}
          </label>
        ))}
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={() => onSave(names)}>Save access</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
