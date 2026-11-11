import { OrbitalLoader } from "@/components/loading";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { OptionPicker } from "@/components/ui/option-picker";
import { Textarea } from "@/components/ui/textarea";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { MessageSquarePlus } from "lucide-react";
import { useState, type FormEvent } from "react";
import { accessApi } from "./api";

export function FeedbackDialog() {
  const [open, setOpen] = useState(false);
  const [category, setCategory] = useState("general");
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || !message.trim()) return;
    setPending(true);
    setError("");
    try {
      await accessApi("/feedback", "POST", {
        category,
        message: message.trim(),
      });
      setSent(true);
      setMessage("");
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : "Unable to send feedback.",
      );
    } finally {
      setPending(false);
    }
  }
  function changeOpen(value: boolean) {
    setOpen(value);
    if (value) {
      setSent(false);
      setError("");
    }
  }
  return (
    <>
      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              variant="ghost"
              size="icon"
              className="size-10 text-muted-foreground"
              aria-label="Give feedback"
              onClick={() => changeOpen(true)}
            />
          }
        >
          <MessageSquarePlus className="size-5" />
        </TooltipTrigger>
        <TooltipContent side="right">Give feedback</TooltipContent>
      </Tooltip>
      <Dialog open={open} onOpenChange={changeOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Share feedback</DialogTitle>
            <DialogDescription>Help us make Orbital better.</DialogDescription>
          </DialogHeader>
          {sent ? (
            <div className="space-y-4">
              <p role="status" className="type-body">
                Thank you. Your feedback is with the Orbital team.
              </p>
              <Button onClick={() => changeOpen(false)}>Done</Button>
            </div>
          ) : (
            <form onSubmit={submit}>
              <fieldset disabled={pending} className="space-y-4">
                <Field>
                  <span className="type-label">Category</span>
                  <OptionPicker
                    label="Feedback category"
                    value={category}
                    onChange={setCategory}
                    options={[
                      { value: "general", label: "General feedback" },
                      { value: "bug", label: "Report a bug" },
                      { value: "idea", label: "Suggest an idea" },
                    ]}
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor="feedback-message">
                    Your feedback
                  </FieldLabel>
                  <Textarea
                    id="feedback-message"
                    value={message}
                    onChange={(event) => setMessage(event.target.value)}
                    placeholder="What could work better?"
                    rows={5}
                    required
                    maxLength={5000}
                  />
                </Field>
                {error && (
                  <p role="alert" className="type-body text-destructive">
                    {error}
                  </p>
                )}
                <Button type="submit" disabled={!message.trim()}>
                  {pending && <OrbitalLoader className="size-4" />}Send feedback
                </Button>
              </fieldset>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
