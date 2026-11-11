import { LoadingSkeleton } from "@/components/loading";
import { OrbIcon } from "@/components/orb-icon";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useAssistantEntry } from "@/features/agent/assistant-entry";
import { useQuery } from "@tanstack/react-query";
import { Link, useParams } from "@tanstack/react-router";
import { Share2 } from "lucide-react";
import { useState } from "react";
import { pagesApi, type Page } from "./api";
import { EditablePageTitle } from "./editable-page-title";
import LiveEditor from "./page-editor";
import { PageShareDialog } from "./page-sharing";
export default function PageDetail() {
  const assistant = useAssistantEntry();
  const { pageId } = useParams({ from: "/_workspace/pages/$pageId" });
  const [sharing, setSharing] = useState(false);
  const page = useQuery({
    queryKey: ["pages", pageId],
    queryFn: () => pagesApi<Page>(`/${pageId}`),
    refetchInterval: 5000,
    retry: 1,
  });
  if (page.isPending)
    return <LoadingSkeleton variant="editor" label="Loading page" />;
  if (page.isError)
    return (
      <div className="space-y-4 p-6">
        <p role="alert" className="type-body text-destructive">
          {page.error.message}
        </p>
        <Button variant="outline" onClick={() => void page.refetch()}>
          Retry
        </Button>
        <Button
          variant="ghost"
          render={<Link to="/pages" />}
          nativeButton={false}
        >
          All pages
        </Button>
      </div>
    );
  const data = page.data;
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b px-6 py-4">
        <div className="flex min-w-0 items-center gap-3">
          <EditablePageTitle key={pageId} page={data} />
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="ghost"
            onClick={() => assistant.open("", { pageId })}
          >
            <OrbIcon />
            Ask Orb
          </Button>
          <Badge variant="outline">
            {data.role === "owner"
              ? "Owner"
              : data.role === "editor"
                ? "Can edit"
                : "View only"}
          </Badge>
          {data.role === "owner" && (
            <Button variant="outline" onClick={() => setSharing(true)}>
              <Share2 />
              Share
            </Button>
          )}
        </div>
      </header>
      <LiveEditor key={pageId} id={pageId} canEdit={data.role !== "viewer"} />
      <PageShareDialog id={pageId} open={sharing} onOpenChange={setSharing} />
    </div>
  );
}
