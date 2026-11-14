import { LoadingSkeleton, OrbitalLoader } from "@/components/loading";
import { OrbAvatar } from "@/components/orb-icon";
import { ProfileAvatar } from "@/components/profile-avatar";
import { Button } from "@/components/ui/button";
import { assistantApi } from "@/features/agent/api";
import { ChatComposer } from "@/features/chat/chat-composer";
import {
  ChatDaySeparator,
  ChatHeader,
  ChatHistory,
  ChatMessageLayout,
} from "@/features/chat/chat-layout";
import { startsMessageDay } from "@/features/chat/message-dates";
import { RichMessage } from "@/features/chat/rich-message";
import { authClient } from "@/lib/auth";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useSearch } from "@tanstack/react-router";
import type {
  AssistantContext,
  AssistantSession,
  AssistantTurn,
  ChatDocument,
} from "@teamspace/shared";
import { Maximize2, Plus, X } from "lucide-react";
import { Fragment, useEffect, useRef, useState } from "react";
import { useAssistantEntry } from "./assistant-entry";
import { AssistantTurnContent } from "./assistant-turn";
export default function AgentPage({
  surface = "page",
}: {
  surface?: "page" | "panel";
}) {
  const search = useSearch({ strict: false }),
    navigate = useNavigate(),
    cache = useQueryClient(),
    entry = useAssistantEntry();
  const currentGeneration = useRef(entry.panelGeneration);
  currentGeneration.current = entry.panelGeneration;
  const sessionId =
    surface === "panel" ? entry.panelSessionId : search.assistantSession;
  const { data: session } = authClient.useSession();
  const [draft, setDraft] = useState<{ id: string; text: string }>(),
    [resetKey, setResetKey] = useState(0);
  const [context, setContext] = useState<AssistantContext>({
    pageId: search.sourcePage,
    conversationId: search.sourceConversation,
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  });
  const handled = useRef<string | null>(null),
    bottom = useRef<HTMLDivElement>(null);
  const config = useQuery({
    queryKey: ["assistant", "config"],
    queryFn: () =>
      assistantApi<{ configured: boolean; model: string }>("/config"),
  });
  const turns = useQuery({
    queryKey: ["assistant", "session", sessionId],
    queryFn: () => assistantApi<AssistantTurn[]>(`/sessions/${sessionId}`),
    enabled: !!sessionId && (surface === "page" || entry.panelOpen),
    refetchInterval: (q) =>
      q.state.data?.some((t) => t.status === "running")
        ? 1000
        : q.state.data?.some((t) => t.status === "awaiting_approval")
          ? 5000
          : 30000,
  });
  const send = useMutation({
    mutationFn: async ({
      prompt,
      promptContent,
      context: ctx,
    }: {
      prompt: string;
      promptContent?: ChatDocument;
      context: AssistantContext;
    }) => {
      const generation = entry.panelGeneration;
      const destinationSessionId =
        sessionId ??
        (await assistantApi<AssistantSession>("/sessions", "POST", {})).id;
      const turn = await assistantApi<AssistantTurn>(
        `/sessions/${destinationSessionId}/messages`,
        "POST",
        { prompt, promptContent, context: ctx, clientId: crypto.randomUUID() },
      );
      return { sessionId: destinationSessionId, turn, ctx, generation };
    },
    onSuccess: async ({ sessionId, ctx, generation }) => {
      if (surface === "panel" && generation !== currentGeneration.current) {
        await cache.invalidateQueries({ queryKey: ["assistant"] });
        return;
      }
      setResetKey((n) => n + 1);
      if (surface === "panel") {
        entry.setPanelSessionId(sessionId);
        entry.setPanelContext(ctx);
      } else
        await navigate({
          to: "/chat",
          search: {
            assistant: true,
            assistantSession: sessionId,
            sourcePage: ctx.pageId,
            sourceConversation: ctx.conversationId,
          },
          replace: true,
        });
      await cache.invalidateQueries({ queryKey: ["assistant"] });
    },
  });
  useEffect(() => {
    setContext(
      surface === "panel"
        ? entry.panelContext
        : {
            pageId: search.sourcePage,
            conversationId: search.sourceConversation,
            timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
          },
    );
  }, [
    surface,
    entry.panelContext,
    search.sourcePage,
    search.sourceConversation,
  ]);
  useEffect(() => {
    const launch = entry.pending;
    if (!launch || launch.target !== surface || handled.current === launch.id)
      return;
    handled.current = launch.id;
    setContext(launch.context);
    setDraft({ id: launch.id, text: launch.prompt });
    setResetKey((n) => n + 1);
    entry.clear();
    send.reset();
    if (launch.prompt.trim())
      send.mutate({ prompt: launch.prompt, context: launch.context });
  }, [entry.pending, surface]);
  const messages = turns.data ?? [],
    busy = send.isPending || messages.some((t) => t.status === "running");
  useEffect(() => {
    bottom.current?.scrollIntoView({ block: "end", behavior: "instant" });
  }, [sessionId, messages.length, messages.at(-1)?.status]);
  function clearContext() {
    setContext({ timezone: context.timezone });
    if (surface === "panel") {
      entry.setPanelContext({ timezone: context.timezone });
      return;
    }
    void navigate({
      to: "/chat",
      search: { assistant: true, assistantSession: sessionId },
      replace: true,
    });
  }
  return (
    <section
      className="flex min-h-0 flex-1 flex-col"
      aria-label="Orb assistant chat"
    >
      <ChatHeader
        className={surface === "panel" ? "pr-2" : undefined}
        title="Orb"
        avatar={<OrbAvatar />}
        actions={
          surface === "panel" ? (
            <>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label="New Orb chat"
                onClick={() => entry.open()}
              >
                <Plus />
              </Button>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label="Open Orb chat in full page"
                onClick={() => {
                  entry.closePanel();
                  void navigate({
                    to: "/chat",
                    search: {
                      assistant: true,
                      assistantSession: sessionId,
                      sourcePage: context.pageId,
                      sourceConversation: context.conversationId,
                    },
                  });
                }}
              >
                <Maximize2 />
              </Button>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label="Close Orb panel"
                onClick={entry.closePanel}
              >
                <X />
              </Button>
            </>
          ) : undefined
        }
        subtitle={
          <p className="type-caption text-muted-foreground">Assistant</p>
        }
      />
      <ChatHistory aria-label="Orb message history">
        {!messages.length && (!sessionId || !turns.isPending) && (
          <div className="space-y-3 px-2 py-4">
            <h2 className="type-section-title">
              What can I help move forward?
            </h2>
            <p className="type-body text-muted-foreground">
              Ask a question, plan work, draft a Page, create tickets or
              schedule a meeting. I’ll ask when I need more detail and show
              changes for approval.
            </p>
            <div className="flex flex-wrap gap-2">
              {[
                "What needs attention in my Teams?",
                "Help me plan a feature",
                "Schedule a call with a teammate",
              ].map((text) => (
                <Button
                  key={text}
                  variant="outline"
                  onClick={() => setDraft({ id: crypto.randomUUID(), text })}
                >
                  {text}
                </Button>
              ))}
            </div>
          </div>
        )}
        {sessionId && turns.isPending && (
          <LoadingSkeleton variant="chat" label="Loading Orb chat" />
        )}
        {messages.map((turn, index) => (
          <Fragment key={turn.id}>
            {startsMessageDay(
              turn.createdAt,
              messages[index - 1]?.createdAt,
            ) && <ChatDaySeparator date={turn.createdAt} />}
            <ChatMessageLayout
              name={session?.user.name ?? "You"}
              own
              date={turn.createdAt}
              avatar={
                <ProfileAvatar
                  name={session?.user.name ?? "You"}
                  image={session?.user.image}
                />
              }
            >
              <RichMessage body={turn.prompt} content={turn.promptContent} />
            </ChatMessageLayout>
            <ChatMessageLayout
              name="Orb"
              date={turn.createdAt}
              avatar={<OrbAvatar />}
            >
              <AssistantTurnContent turn={turn} />
            </ChatMessageLayout>
          </Fragment>
        ))}
        {send.isPending && (
          <p
            role="status"
            className="type-caption flex items-center gap-2 px-2 text-muted-foreground"
          >
            <OrbitalLoader className="size-4" />
            Starting your request…
          </p>
        )}
        {turns.error && (
          <p role="alert" className="type-body px-2 text-destructive">
            {turns.error.message}
          </p>
        )}
        <div ref={bottom} />
      </ChatHistory>
      <ChatComposer
        autoFocus={surface === "page" || entry.panelOpen}
        reply={false}
        pending={busy}
        disabled={!config.data?.configured}
        error={send.error}
        resetKey={resetKey}
        draft={draft}
        label="Message Orb"
        placeholder="Message Orb…"
        onSend={(value) =>
          send.mutate({
            prompt: value.body,
            promptContent: value.content,
            context,
          })
        }
        leadingContent={
          context.pageId || context.conversationId || context.selection ? (
            <div className="type-caption flex flex-wrap items-center gap-2 text-muted-foreground">
              <span>
                Context: {context.pageId ? "Current Page" : "Current chat"}
                {context.selection ? " · Selected text" : ""}
              </span>
              <Button
                type="button"
                variant="ghost"
                size="xs"
                onClick={clearContext}
              >
                Clear
              </Button>
            </div>
          ) : undefined
        }
        footer={
          <p className="type-caption text-muted-foreground">
            {config.data?.configured
              ? "Private chat · context is shared with OpenAI when you send. Changes require approval."
              : "OpenAI is not connected. A server-side API key is required."}
          </p>
        }
      />
    </section>
  );
}
