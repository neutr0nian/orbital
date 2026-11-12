import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useState } from "react";

export function useConfirmation() {
  const [action, setAction] = useState<{
    message: string;
    run: () => void;
  } | null>(null);
  return {
    confirm: (message: string, run: () => void) => setAction({ message, run }),
    confirmation: (
      <Dialog
        open={!!action}
        onOpenChange={(open) => {
          if (!open) setAction(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Confirm demo change</DialogTitle>
            <DialogDescription>{action?.message}</DialogDescription>
          </DialogHeader>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setAction(null)}>
              Cancel
            </Button>
            <Button
              onClick={() => {
                action?.run();
                setAction(null);
              }}
            >
              Confirm
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    ),
  };
}
