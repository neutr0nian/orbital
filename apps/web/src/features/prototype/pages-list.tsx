import { useState } from "react";
import { Share2, Star, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import type { Page } from "./model";

export function PagesList({
  pages,
  owner,
  onOpen,
  onShare,
  onRemove,
  onFavorite,
}: {
  pages: Page[];
  owner: string;
  onOpen: (id: string) => void;
  onShare: (ids: string[]) => void;
  onRemove: (ids: string[]) => void;
  onFavorite: (ids: string[], favorite: boolean) => void;
}) {
  const [selection, setSelection] = useState<string[]>([]);
  const selected = pages.filter((page) => selection.includes(page.id));
  const ids = selected.map((page) => page.id);
  const allSelected = pages.length > 0 && selected.length === pages.length;
  const allFavorite = selected.every((page) => page.favorite);
  return (
    <div className="space-y-3">
      <div className="h-10 min-w-0 overflow-x-auto">
        {selected.length > 0 && (
          <div
            role="toolbar"
            aria-label="Selected Page actions"
            className="flex h-10 items-center gap-2 whitespace-nowrap"
          >
            <span className="type-caption px-2">
              {selected.length} selected
            </span>
            <Button variant="outline" onClick={() => onShare(ids)}>
              <Share2 />
              Share
            </Button>
            <Button
              variant="outline"
              onClick={() => onFavorite(ids, !allFavorite)}
            >
              <Star />
              {allFavorite ? "Remove favorites" : "Favorite"}
            </Button>
            <Button variant="outline" onClick={() => onRemove(ids)}>
              <Trash2 />
              Delete
            </Button>
            <Button variant="ghost" onClick={() => setSelection([])}>
              Clear selection
            </Button>
          </div>
        )}
      </div>
      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b">
              <th className="w-10 p-3">
                <Checkbox
                  aria-label="Select all Pages"
                  checked={allSelected}
                  indeterminate={selected.length > 0 && !allSelected}
                  onCheckedChange={(checked) =>
                    setSelection(checked ? pages.map((page) => page.id) : [])
                  }
                />
              </th>
              {["Page", "Owner", "Access", "Actions"].map((label) => (
                <th key={label} className="p-3">
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {pages.map((page) => (
              <tr
                key={page.id}
                aria-selected={ids.includes(page.id)}
                className="border-b last:border-0 hover:bg-accent/30 aria-selected:bg-accent/30"
              >
                <td className="p-3">
                  <Checkbox
                    aria-label={`Select ${page.title}`}
                    checked={ids.includes(page.id)}
                    onCheckedChange={(checked) =>
                      setSelection((current) =>
                        checked
                          ? [...current, page.id]
                          : current.filter((id) => id !== page.id),
                      )
                    }
                  />
                </td>
                <td className="p-3">
                  <button
                    className="type-label text-left hover:underline"
                    onClick={() => onOpen(page.id)}
                  >
                    {page.title}
                  </button>
                </td>
                <td className="p-3">{owner}</td>
                <td className="p-3">
                  <Badge
                    variant="outline"
                    className={
                      page.shared.length
                        ? "demo-access-shared"
                        : "demo-access-private"
                    }
                  >
                    {page.shared.length ? "Shared" : "Private"}
                  </Badge>
                </td>
                <td className="w-24 p-3">
                  <div className="flex items-center gap-1">
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Share ${page.title}`}
                      title="Share Page"
                      onClick={() => onShare([page.id])}
                    >
                      <Share2 />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Delete ${page.title}`}
                      title="Delete Page"
                      onClick={() => onRemove([page.id])}
                    >
                      <Trash2 />
                    </Button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
