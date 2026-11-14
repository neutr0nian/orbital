import { LoadingSkeleton, OrbitalLoader } from "@/components/loading";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { FileText, Plus, Share2, Trash2 } from "lucide-react";
import { useState } from "react";
import { pagesApi, type Page } from "./api";
import { PageShareDialog } from "./page-sharing";
export default function PagesHome() {
  const cache = useQueryClient();
  const navigate = useNavigate();
  const [deleting, setDeleting] = useState<Page | null>(null);
  const [sharing, setSharing] = useState<Page | null>(null);
  const [selection, setSelection] = useState<string[]>([]);
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const [shareQueue, setShareQueue] = useState<Page[]>([]);
  const list = useQuery({
    queryKey: ["pages", "list"],
    queryFn: () => pagesApi<Page[]>(),
    refetchInterval: 5000,
  });
  const create = useMutation({
    mutationFn: (title: string) =>
      pagesApi<{ id: string }>("", "POST", { title }),
    onSuccess: async (data) => {
      await cache.invalidateQueries({ queryKey: ["pages"] });
      await navigate({ to: "/pages/$pageId", params: { pageId: data.id } });
    },
  });
  const remove = useMutation({
    mutationFn: (id: string) => pagesApi(`/${id}`, "DELETE"),
    onSuccess: async () => {
      setDeleting(null);
      await cache.invalidateQueries({ queryKey: ["pages"] });
    },
  });
  const rows = list.data;
  const selected = (rows ?? []).filter((page) => selection.includes(page.id));
  const owned = selected.filter((page) => page.role === "owner");
  const bulkRemove = useMutation({
    mutationFn: async () => {
      const results = await Promise.allSettled(
        owned.map((page) => pagesApi(`/${page.id}`, "DELETE")),
      );
      const removed = owned
        .filter((_, index) => results[index].status === "fulfilled")
        .map((page) => page.id);
      setSelection((current) => current.filter((id) => !removed.includes(id)));
      await cache.invalidateQueries({ queryKey: ["pages"] });
      if (results.some((result) => result.status === "rejected"))
        throw new Error(
          "Some Pages could not be deleted. Your remaining selection is ready to retry.",
        );
    },
    onSuccess: () => setBulkDeleting(false),
  });
  return (
    <div className="relative flex flex-col gap-6 p-6">
      <div className="flex h-8 items-center justify-end gap-4">
        <Button
          disabled={create.isPending}
          onClick={() => create.mutate("Untitled")}
        >
          <Plus />
          {create.isPending ? (
            <>
              <OrbitalLoader className="size-4" />
              Creating…
            </>
          ) : (
            "New page"
          )}
        </Button>
      </div>
      {create.error && (
        <p role="alert" className="type-body text-destructive">
          {create.error.message}
        </p>
      )}
      {list.error && (
        <div className="space-y-2">
          <p role="alert" className="type-body text-destructive">
            {list.error.message}
          </p>
          <Button variant="outline" onClick={() => void list.refetch()}>
            Retry
          </Button>
        </div>
      )}
      {selected.length > 0 && (
        <div
          role="toolbar"
          aria-label="Selected Page actions"
          className="absolute top-6 right-36 left-6 flex h-8 items-center gap-2 overflow-x-auto whitespace-nowrap"
        >
          <span className="type-caption px-2">{selected.length} selected</span>
          <Button
            variant="outline"
            disabled={!owned.length}
            onClick={() => {
              setSharing(owned[0]);
              setShareQueue(owned.slice(1));
            }}
          >
            <Share2 />
            Share{owned.length > 1 ? " selected Pages" : ""}
          </Button>
          <Button
            variant="outline"
            disabled={!owned.length}
            onClick={() => {
              bulkRemove.reset();
              setBulkDeleting(true);
            }}
          >
            <Trash2 />
            Delete
          </Button>
          <Button variant="ghost" onClick={() => setSelection([])}>
            Clear selection
          </Button>
          {owned.length !== selected.length && (
            <span className="sr-only">
              Only Pages you own can be shared or deleted.
            </span>
          )}
        </div>
      )}
      <div className="rounded-lg border">
        <Table className="min-w-[640px]">
          <TableCaption className="sr-only">Pages you can access</TableCaption>
          <TableHeader>
            <TableRow>
              <TableHead className="w-10">
                <Checkbox
                  aria-label="Select all Pages"
                  checked={!!rows?.length && selected.length === rows.length}
                  indeterminate={
                    selected.length > 0 && selected.length < (rows?.length ?? 0)
                  }
                  onCheckedChange={(checked) =>
                    setSelection(
                      checked ? (rows ?? []).map((page) => page.id) : [],
                    )
                  }
                />
              </TableHead>
              <TableHead>Page</TableHead>
              <TableHead>Owner</TableHead>
              <TableHead>Access</TableHead>
              <TableHead>Updated</TableHead>
              <TableHead className="w-px whitespace-nowrap text-right">
                Actions
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {list.isPending && (
              <TableRow>
                <TableCell
                  colSpan={6}
                  className="py-10 text-center text-muted-foreground"
                >
                  <LoadingSkeleton variant="table" label="Loading pages" />
                </TableCell>
              </TableRow>
            )}
            {!list.isPending && !rows?.length && !list.isError && (
              <TableRow>
                <TableCell
                  colSpan={6}
                  className="py-10 text-center text-muted-foreground"
                >
                  No pages yet. Create your first page.
                </TableCell>
              </TableRow>
            )}
            {rows?.map((page) => (
              <TableRow key={page.id}>
                <TableCell>
                  <Checkbox
                    aria-label={`Select ${page.title}`}
                    checked={selection.includes(page.id)}
                    onCheckedChange={(checked) =>
                      setSelection((current) =>
                        checked
                          ? [...current, page.id]
                          : current.filter((id) => id !== page.id),
                      )
                    }
                  />
                </TableCell>
                <TableCell>
                  <Link
                    to="/pages/$pageId"
                    params={{ pageId: page.id }}
                    className="type-label flex max-w-64 items-center gap-2 hover:underline focus-visible:outline-2 focus-visible:outline-ring"
                  >
                    <FileText className="size-4 shrink-0" />
                    <span className="min-w-0 truncate">{page.title}</span>
                  </Link>
                </TableCell>
                <TableCell>{page.ownerName}</TableCell>
                <TableCell>
                  <Badge variant="outline">
                    {page.role === "owner"
                      ? "Owner"
                      : page.role === "editor"
                        ? "Editor"
                        : "Viewer"}
                  </Badge>
                </TableCell>
                <TableCell className="whitespace-nowrap text-muted-foreground">
                  {new Date(page.updatedAt).toLocaleString()}
                </TableCell>
                <TableCell>
                  {page.role === "owner" && (
                    <div className="flex justify-end gap-1">
                      <Button
                        size="icon-sm"
                        variant="ghost"
                        aria-label={`Share ${page.title}`}
                        title="Share page"
                        onClick={() => setSharing(page)}
                      >
                        <Share2 />
                      </Button>
                      <Button
                        size="icon-sm"
                        variant="ghost"
                        aria-label={`Delete ${page.title}`}
                        title="Delete page"
                        onClick={() => {
                          remove.reset();
                          setDeleting(page);
                        }}
                      >
                        <Trash2 />
                      </Button>
                    </div>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      {sharing && (
        <PageShareDialog
          key={sharing.id}
          id={sharing.id}
          open
          onOpenChange={(open) => {
            if (!open) {
              setSharing(shareQueue[0] ?? null);
              setShareQueue((current) => current.slice(1));
            }
          }}
        />
      )}
      <Dialog
        open={bulkDeleting}
        onOpenChange={(open) => {
          if (!bulkRemove.isPending) setBulkDeleting(open);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete {owned.length} Pages?</DialogTitle>
            <DialogDescription>
              This permanently deletes the selected Pages you own and their
              content for everyone.
            </DialogDescription>
          </DialogHeader>
          {bulkRemove.error && (
            <p role="alert" className="type-body text-destructive">
              {bulkRemove.error.message}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <Button
              variant="outline"
              disabled={bulkRemove.isPending}
              onClick={() => setBulkDeleting(false)}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              disabled={bulkRemove.isPending || !owned.length}
              onClick={() => bulkRemove.mutate()}
            >
              {bulkRemove.isPending ? "Deleting…" : "Delete Pages"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
      <Dialog
        open={!!deleting}
        onOpenChange={(open) => {
          if (!open && !remove.isPending) setDeleting(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete page?</DialogTitle>
            <DialogDescription>
              “{deleting?.title}” and its content will be permanently deleted
              for everyone.
            </DialogDescription>
          </DialogHeader>
          {remove.error && (
            <p role="alert" className="type-body text-destructive">
              {remove.error.message}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setDeleting(null)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              disabled={remove.isPending}
              onClick={() => deleting && remove.mutate(deleting.id)}
            >
              {remove.isPending ? "Deleting…" : "Delete page"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
