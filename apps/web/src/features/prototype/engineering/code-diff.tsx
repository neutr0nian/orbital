import { useState } from "react";
import {
  Check,
  ChevronRight,
  FileCode2,
  MessageSquarePlus,
  Plus,
} from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { diffLines, diffStats } from "./diff";
import type { CodeFile, ReviewComment } from "./types";

function Highlight({ code }: { code: string }) {
  const tokens = code.split(
    /("[^"]*"|'[^']*'|\b(?:import|from|export|function|const|return|if|true|false|null|it|expect)\b)/g,
  );
  return (
    <>
      {tokens.map((token, index) => (
        <span
          key={index}
          className={
            /^['"]/.test(token)
              ? "code-string"
              : /^(import|from|export|function|const|return|if|true|false|null|it|expect)$/.test(
                    token,
                  )
                ? "code-keyword"
                : undefined
          }
        >
          {token}
        </span>
      ))}
    </>
  );
}
export function CodeDiff({
  files,
  comments = [],
  reviewedFiles = [],
  onComment,
  onReview,
}: {
  files: CodeFile[];
  comments?: ReviewComment[];
  reviewedFiles?: string[];
  onComment?: (body: string, file: string, line: number) => void;
  onReview?: (file: string) => void;
}) {
  const [selected, setSelected] = useState(files[0]?.path ?? "");
  const [mode, setMode] = useState<"diff" | "code">("diff");
  const [commentLine, setCommentLine] = useState<number>();
  const [body, setBody] = useState("");
  const file = files.find((item) => item.path === selected) ?? files[0];
  if (!file)
    return (
      <p className="p-5 text-muted-foreground">No file changes to review.</p>
    );
  const stats = diffStats([file]);
  const lines =
    mode === "diff"
      ? diffLines(file.before, file.after)
      : file.after.split("\n").map((text, index) => ({
          kind: "same" as const,
          text,
          oldLine: index + 1,
          newLine: index + 1,
        }));
  return (
    <div className="code-review-layout">
      <aside className="code-file-tree" aria-label="Changed files">
        <p className="type-caption mb-3 px-2 text-muted-foreground">
          CHANGED FILES
        </p>
        {files.map((item) => {
          const counts = diffStats([item]);
          return (
            <button
              key={item.path}
              className={item.path === file.path ? "is-selected" : ""}
              onClick={() => {
                setSelected(item.path);
                setCommentLine(undefined);
              }}
            >
              <FileCode2 className="size-3.5 shrink-0" />
              <span className="min-w-0 flex-1">
                <span className="block truncate">
                  {item.path.split("/").at(-1)}
                </span>
                <span className="type-caption block truncate text-muted-foreground">
                  {item.path.slice(0, item.path.lastIndexOf("/"))}
                </span>
              </span>
              {reviewedFiles.includes(item.path) ? (
                <Check className="size-3 text-emerald-600 dark:text-emerald-400" />
              ) : (
                <span className="diff-added-count">+{counts.added}</span>
              )}
            </button>
          );
        })}
      </aside>
      <div className="code-viewer">
        <header className="code-viewer-header">
          <span className="flex min-w-0 items-center gap-1 truncate">
            <FileCode2 className="size-3.5 shrink-0" />
            {file.path}
            <ChevronRight className="size-3 shrink-0 text-muted-foreground" />
          </span>
          <div className="ml-auto flex shrink-0 items-center gap-2">
            <span className="diff-added-count">+{stats.added}</span>
            <span className="diff-removed-count">−{stats.removed}</span>
          </div>
        </header>
        <div className="flex flex-wrap items-center justify-between gap-2 border-b px-3 py-2">
          <div className="flex gap-1">
            <Button
              variant={mode === "diff" ? "secondary" : "ghost"}
              size="xs"
              onClick={() => setMode("diff")}
            >
              Diff
            </Button>
            <Button
              variant={mode === "code" ? "secondary" : "ghost"}
              size="xs"
              onClick={() => setMode("code")}
            >
              Source
            </Button>
          </div>
          {onReview && (
            <label className="type-caption flex cursor-pointer items-center gap-2">
              <Checkbox
                checked={reviewedFiles.includes(file.path)}
                onCheckedChange={() => onReview(file.path)}
              />
              Viewed
            </label>
          )}
        </div>
        <div className="code-lines" aria-label={`${file.path} ${mode}`}>
          <div className="code-hunk">
            @@{" "}
            {mode === "diff" ? "Working changes" : "Read-only source preview"} ·
            TypeScript
          </div>
          {lines.map((line, index) => {
            const number = line.newLine ?? line.oldLine ?? 0;
            return (
              <div key={index}>
                <div className={`code-line code-line-${line.kind}`}>
                  <span className="code-line-number">{line.oldLine ?? ""}</span>
                  <span className="code-line-number">{line.newLine ?? ""}</span>
                  <span className="code-line-sign">
                    {line.kind === "added"
                      ? "+"
                      : line.kind === "removed"
                        ? "−"
                        : " "}
                  </span>
                  <code>
                    <Highlight code={line.text || " "} />
                  </code>
                  {onComment && line.kind !== "removed" && (
                    <button
                      className="code-comment-trigger"
                      aria-label={`Comment on line ${number}`}
                      onClick={() =>
                        setCommentLine(
                          commentLine === number ? undefined : number,
                        )
                      }
                    >
                      <Plus className="size-3" />
                    </button>
                  )}
                </div>
                {comments
                  .filter(
                    (comment) =>
                      comment.file === file.path &&
                      comment.line === number &&
                      line.kind !== "removed",
                  )
                  .map((comment) => (
                    <div key={comment.id} className="code-inline-comment">
                      <strong>Maya Chen</strong>
                      <p>{comment.body}</p>
                    </div>
                  ))}
                {commentLine === number &&
                  onComment &&
                  line.kind !== "removed" && (
                    <form
                      className="code-inline-comment"
                      onSubmit={(event) => {
                        event.preventDefault();
                        if (body.trim()) {
                          onComment(body.trim(), file.path, number);
                          setBody("");
                          setCommentLine(undefined);
                        }
                      }}
                    >
                      <Textarea
                        aria-label={`Review comment for line ${number}`}
                        value={body}
                        onChange={(event) => setBody(event.target.value)}
                        placeholder="Leave a review comment…"
                        required
                      />
                      <div className="mt-2 flex justify-end gap-2">
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => setCommentLine(undefined)}
                        >
                          Cancel
                        </Button>
                        <Button type="submit" size="sm">
                          <MessageSquarePlus />
                          Add comment
                        </Button>
                      </div>
                    </form>
                  )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
