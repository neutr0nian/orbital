import { OrbitalLoader } from "@/components/loading";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Pencil } from "lucide-react";
import { useRef, useState } from "react";
import { pagesApi, type Page } from "./api";

export function EditablePageTitle({ page }: { page: Page }) {
  const cache = useQueryClient();
  const [draft, setDraft] = useState<{ title: string; version: number } | null>(
    null,
  );
  const [validation, setValidation] = useState("");
  const saving = useRef(false);
  const cancelled = useRef(false);
  const update = useMutation({
    mutationFn: (input: { title: string; version: number }) =>
      pagesApi(`/${page.id}`, "PATCH", input),
    onSuccess: async (_, input) => {
      cache.setQueryData<Page>(["pages", page.id], (current) =>
        current
          ? { ...current, title: input.title, version: input.version + 1 }
          : current,
      );
      setDraft(null);
      await cache.invalidateQueries({ queryKey: ["pages"] });
    },
    onSettled: () => {
      saving.current = false;
    },
  });
  function save() {
    if (!draft || cancelled.current || saving.current) return;
    const title = draft.title.trim();
    if (!title) {
      setValidation("Enter a page title.");
      return;
    }
    if (title === page.title) {
      setDraft(null);
      return;
    }
    saving.current = true;
    setValidation("");
    update.mutate({ title, version: draft.version });
  }
  if (!draft)
    return (
      <>
        <h1 className="type-page-title truncate">{page.title}</h1>
        {page.role !== "viewer" && (
          <Button
            variant="ghost"
            size="icon"
            aria-label="Rename page"
            onClick={() => {
              cancelled.current = false;
              update.reset();
              setValidation("");
              setDraft({ title: page.title, version: page.version });
            }}
          >
            <Pencil />
          </Button>
        )}
      </>
    );
  return (
    <div className="min-w-0 space-y-1">
      <Input
        aria-label="Page title"
        autoFocus
        onFocus={(event) => event.currentTarget.select()}
        value={draft.title}
        maxLength={200}
        readOnly={update.isPending}
        aria-invalid={!!(validation || update.error)}
        aria-describedby={
          validation || update.error ? `title-error-${page.id}` : undefined
        }
        className="type-page-title h-10 w-full min-w-0 sm:w-96"
        onChange={(event) => {
          setDraft({ ...draft, title: event.target.value });
          setValidation("");
        }}
        onBlur={save}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing) return;
          if (event.key === "Enter") {
            event.preventDefault();
            save();
          }
          if (event.key === "Escape" && !saving.current) {
            event.preventDefault();
            cancelled.current = true;
            setDraft(null);
          }
        }}
      />
      {(validation || update.error) && (
        <p
          id={`title-error-${page.id}`}
          role="alert"
          className="type-caption text-destructive"
        >
          {validation || update.error?.message}
        </p>
      )}
      {update.isPending && (
        <span role="status" className="type-caption text-muted-foreground">
          <OrbitalLoader className="size-4" label="Saving title" />
        </span>
      )}
    </div>
  );
}
