import { LoadingSkeleton } from "@/components/loading";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { pagesApi, type Page } from "@/features/pages/api";
import { sprintApi } from "@/features/sprints/api";
import { useQuery } from "@tanstack/react-query";
import { FileText, Ticket } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { api } from "./api";
export type ChatResource = {
  id: string;
  type: "page" | "ticket";
  title: string;
  href: string;
};
export function ResourcePicker({
  conversationId,
  type,
  onClose,
  onSelect,
}: {
  conversationId?: string;
  type: "page" | "ticket" | null;
  onClose: () => void;
  onSelect: (resource: ChatResource) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState(""),
    [term, setTerm] = useState(""),
    [kind, setKind] = useState<"page" | "ticket">("page");
  useEffect(() => {
    if (type) {
      setKind(type);
      setQuery("");
      setTerm("");
    }
  }, [type]);
  useEffect(() => {
    const timer = setTimeout(() => setTerm(query.trim()), 200);
    return () => clearTimeout(timer);
  }, [query]);
  const results = useQuery({
    queryKey: ["chat", "resources", conversationId, kind, term],
    enabled: !!type,
    queryFn: async (): Promise<ChatResource[]> => {
      if (conversationId)
        return api<ChatResource[]>(
          `/conversations/${conversationId}/resources?type=${kind}&q=${encodeURIComponent(term)}`,
        );
      if (kind === "page")
        return (await pagesApi<Page[]>())
          .filter((p) => p.title.toLowerCase().includes(term.toLowerCase()))
          .slice(0, 20)
          .map((p) => ({
            id: p.id,
            type: "page",
            title: p.title,
            href: `/pages/${p.id}`,
          }));
      if (term.length < 2) return [];
      return (
        await sprintApi<
          { id: string; number: number; title: string; teamId: string }[]
        >(`/search?q=${encodeURIComponent(term)}`)
      ).map((t) => ({
        id: t.id,
        type: "ticket",
        title: `ORB-${t.number} · ${t.title}`,
        href: `/sprints/tickets?team=${t.teamId}&q=ORB-${t.number}`,
      }));
    },
  });
  return (
    <Dialog
      open={!!type}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent initialFocus={inputRef}>
        <DialogHeader>
          <DialogTitle>Insert a link</DialogTitle>
          <DialogDescription>
            Find a Page or ticket you can access. Posting a link doesn’t change
            who can open it.
          </DialogDescription>
        </DialogHeader>
        <div className="flex gap-2">
          <Button
            variant={kind === "page" ? "secondary" : "ghost"}
            aria-pressed={kind === "page"}
            onClick={() => setKind("page")}
          >
            <FileText />
            Pages
          </Button>
          <Button
            variant={kind === "ticket" ? "secondary" : "ghost"}
            aria-pressed={kind === "ticket"}
            onClick={() => setKind("ticket")}
          >
            <Ticket />
            Tickets
          </Button>
        </div>
        <Input
          ref={inputRef}
          aria-label="Find a Page or ticket"
          placeholder={
            kind === "page" ? "Search Pages…" : "Search ticket key or title…"
          }
          maxLength={200}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <div className="max-h-72 space-y-1 overflow-y-auto">
          {results.isPending && <LoadingSkeleton label="Finding links" />}
          {results.error && (
            <div>
              <p role="alert" className="type-body text-destructive">
                {results.error.message}
              </p>
              <Button variant="outline" onClick={() => void results.refetch()}>
                Retry
              </Button>
            </div>
          )}
          {!results.isPending && !results.isError && !results.data?.length && (
            <p className="type-body p-3 text-muted-foreground">
              No accessible {kind === "page" ? "Pages" : "tickets"} found.
            </p>
          )}
          {results.data?.map((resource) => (
            <Button
              key={resource.id}
              variant="ghost"
              className="h-auto w-full justify-start py-3 text-left whitespace-normal"
              onClick={() => onSelect(resource)}
            >
              {kind === "page" ? <FileText /> : <Ticket />}
              <span className="min-w-0 break-words">{resource.title}</span>
            </Button>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}
