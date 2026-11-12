import { PagesList } from "./pages-list";
import { PageShareDialog } from "./page-share-dialog";
import { Pencil, Star } from "lucide-react";
import { useConfirmation } from "./confirmation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { ProfileAvatar } from "@/components/profile-avatar";
import { useState } from "react";
import { DemoEditor } from "./editor";
import { id } from "./model";
import { useDemo } from "./store";
export default function DemoPages({
  selected,
  select,
  askOrb,
}: {
  selected?: string;
  select: (id?: string) => void;
  askOrb: (text: string) => void;
}) {
  const { data, setData, saved } = useDemo();
  const { confirm, confirmation } = useConfirmation();
  const [renaming, setRenaming] = useState(false);
  const [sharingIds, setSharingIds] = useState<string[]>([]);
  const page = data.pages.find((item) => item.id === selected);
  const patch = (title: string, html: string, shared = page?.shared ?? []) =>
    setData((current) => ({
      ...current,
      pages: current.pages.map((item) =>
        item.id === page?.id ? { ...item, title, html, shared } : item,
      ),
    }));
  const remove = (ids: string[]) => {
    confirm(
      `Delete ${ids.length === 1 ? "this demo Page" : `${ids.length} demo Pages`}? Reset demo restores the examples.`,
      () => {
        setData((current) => ({
          ...current,
          pages: current.pages.filter((item) => !ids.includes(item.id)),
        }));
        if (selected && ids.includes(selected)) select();
      },
    );
  };
  const shareDialog = sharingIds.length > 0 && (
    <PageShareDialog
      key={sharingIds.join(",")}
      count={sharingIds.length}
      initial={
        sharingIds.length === 1
          ? (data.pages.find((item) => item.id === sharingIds[0])?.shared ?? [])
          : []
      }
      recipients={[
        ...new Set([
          ...data.conversations
            .filter((item) => item.team)
            .map((item) => item.name),
          ...data.people.slice(1).map((item) => item.name),
        ]),
      ]}
      onClose={() => setSharingIds([])}
      onSave={(names) => {
        setData((current) => ({
          ...current,
          pages: current.pages.map((item) =>
            sharingIds.includes(item.id)
              ? {
                  ...item,
                  shared:
                    sharingIds.length === 1
                      ? names
                      : [...new Set([...item.shared, ...names])],
                }
              : item,
          ),
        }));
        setSharingIds([]);
      }}
    />
  );
  if (page)
    return (
      <section className="demo-page min-w-0 flex-1 space-y-3">
        {confirmation}
        <header className="flex flex-wrap items-center gap-3 border-b p-4">
          {renaming ? (
            <Input
              autoFocus
              aria-label="Page title"
              className="type-page-title min-w-0 flex-1"
              value={page.title}
              onChange={(event) => patch(event.target.value, page.html)}
              onBlur={() => {
                if (!page.title.trim()) patch("Untitled", page.html);
                setRenaming(false);
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter") event.currentTarget.blur();
              }}
            />
          ) : (
            <button
              className="flex min-w-0 flex-1 items-center gap-3 text-left"
              aria-label="Rename page"
              onClick={() => setRenaming(true)}
            >
              <h1 className="type-page-title truncate">{page.title}</h1>
              <Pencil className="size-3.5 text-muted-foreground" />
            </button>
          )}
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={page.favorite ? "Unfavorite page" : "Favorite page"}
            onClick={() =>
              setData((current) => ({
                ...current,
                pages: current.pages.map((item) =>
                  item.id === page.id
                    ? { ...item, favorite: !item.favorite }
                    : item,
                ),
              }))
            }
          >
            <Star
              className={page.favorite ? "fill-current text-amber-500" : ""}
            />
          </Button>
          <Button
            variant="ghost"
            onClick={() => askOrb(`Help plan work from Page: ${page.title}`)}
          >
            Ask Orb
          </Button>
          <Badge variant="outline" className="demo-role-owner">
            Owner
          </Badge>
          <Button variant="outline" onClick={() => setSharingIds([page.id])}>
            Share
          </Button>
        </header>
        <div className="flex flex-wrap items-center gap-2 px-4">
          <Badge variant="outline">Local editing</Badge>
          <span className="type-caption text-muted-foreground">
            {saved
              ? "Saved in this browser"
              : "Storage full · changes only in memory"}
          </span>
          <div className="ml-auto flex items-center gap-1">
            {data.people.slice(0, 2).map((person) => (
              <ProfileAvatar key={person.id} {...person} showNameOnHover />
            ))}
            <span className="type-caption text-muted-foreground">
              Illustrative collaborators
            </span>
          </div>
        </div>
        <div className="px-4 pb-5">
          <DemoEditor
            key={page.id}
            label="Page content"
            initial={page.html}
            onChange={(html) => patch(page.title, html)}
          />
        </div>
        {shareDialog}
      </section>
    );
  return (
    <div className="space-y-5 p-4 sm:p-6">
      {confirmation}
      <div className="flex justify-end">
        <Button
          onClick={() => {
            const pageId = id();
            setData((current) => ({
              ...current,
              pages: [
                ...current.pages,
                { id: pageId, title: "Untitled", html: "", shared: [] },
              ],
            }));
            select(pageId);
          }}
        >
          + New page
        </Button>
      </div>
      {shareDialog}
      <PagesList
        pages={data.pages}
        owner={data.people[0].name}
        onOpen={select}
        onShare={setSharingIds}
        onRemove={remove}
        onFavorite={(ids, favorite) =>
          setData((current) => ({
            ...current,
            pages: current.pages.map((item) =>
              ids.includes(item.id) ? { ...item, favorite } : item,
            ),
          }))
        }
      />
    </div>
  );
}
