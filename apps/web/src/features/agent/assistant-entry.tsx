import { OrbIcon } from "@/components/orb-icon";
import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { useNavigate, useRouterState, useSearch } from "@tanstack/react-router";
import type { AssistantContext } from "@teamspace/shared";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
type Launch = {
  id: string;
  prompt: string;
  context: AssistantContext;
  target: "page" | "panel";
};
type Entry = {
  pending: Launch | null;
  clear: () => void;
  startNewChat: () => void;
  open: (prompt?: string, context?: AssistantContext) => void;
  panelOpen: boolean;
  panelGeneration: string;
  closePanel: () => void;
  togglePanel: () => void;
  panelSessionId?: string;
  setPanelSessionId: (id: string | undefined) => void;
  panelContext: AssistantContext;
  setPanelContext: (value: AssistantContext) => void;
};
const Context = createContext<Entry | null>(null);
export function AssistantEntryProvider({ children }: { children: ReactNode }) {
  const [pending, setPending] = useState<Launch | null>(null),
    [panelOpen, setPanelOpen] = useState(false),
    [panelGeneration, setPanelGeneration] = useState(() => crypto.randomUUID()),
    [panelSessionId, setPanelSessionId] = useState<string>(),
    [panelContext, setPanelContext] = useState<AssistantContext>({});
  const navigate = useNavigate(),
    path = useRouterState({ select: (s) => s.location.pathname }),
    search = useSearch({ strict: false });
  const open = useCallback(
    (prompt = "", extra: AssistantContext = {}) => {
      const context = {
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        ...(path.startsWith("/pages/") ? { pageId: path.split("/")[2] } : {}),
        ...(path === "/chat" && !search.assistant && search.conversation
          ? { conversationId: search.conversation }
          : {}),
        ...(search.assistant
          ? {
              pageId: search.sourcePage,
              conversationId: search.sourceConversation,
            }
          : {}),
        ...extra,
      };
      setPanelGeneration(crypto.randomUUID());
      setPanelContext(context);
      setPanelSessionId(undefined);
      setPending({ id: crypto.randomUUID(), prompt, context, target: "panel" });
      setPanelOpen(true);
    },
    [
      path,
      search.assistant,
      search.conversation,
      search.sourcePage,
      search.sourceConversation,
    ],
  );
  const startNewChat = useCallback(() => {
    setPending({
      id: crypto.randomUUID(),
      prompt: "",
      context: { timezone: Intl.DateTimeFormat().resolvedOptions().timeZone },
      target: "page",
    });
    setPanelOpen(false);
    void navigate({ to: "/chat", search: { assistant: true } });
  }, [navigate]);
  const clear = useCallback(() => setPending(null), []),
    closePanel = useCallback(() => setPanelOpen(false), []);
  const togglePanel = useCallback(() => {
    if (panelOpen) setPanelOpen(false);
    else if (panelSessionId || panelContext.timezone) setPanelOpen(true);
    else open();
  }, [panelOpen, panelSessionId, panelContext.timezone, open]);
  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if (
        (event.metaKey || event.ctrlKey) &&
        event.key.toLowerCase() === "j" &&
        !event.isComposing
      ) {
        event.preventDefault();
        open();
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [open]);
  useEffect(() => {
    if (path === "/chat" && search.assistant) setPanelOpen(false);
  }, [path, search.assistant]);
  const value = useMemo(
    () => ({
      pending,
      clear,
      startNewChat,
      open,
      panelOpen,
      panelGeneration,
      closePanel,
      togglePanel,
      panelSessionId,
      setPanelSessionId,
      panelContext,
      setPanelContext,
    }),
    [
      pending,
      clear,
      startNewChat,
      open,
      panelOpen,
      panelGeneration,
      closePanel,
      togglePanel,
      panelSessionId,
      panelContext,
    ],
  );
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
export function useAssistantEntry() {
  const value = useContext(Context);
  if (!value) throw Error("AssistantEntryProvider required");
  return value;
}
export function AssistantShortcut() {
  const entry = useAssistantEntry();
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            variant="ghost"
            size="icon"
            aria-label="Orb assistant panel"
            aria-expanded={entry.panelOpen}
            aria-controls="orb-panel"
            aria-keyshortcuts="Meta+J Control+J"
            onClick={entry.togglePanel}
          />
        }
      >
        <OrbIcon className="size-5" />
      </TooltipTrigger>
      <TooltipContent side="bottom" align="end">
        Open Orb · ⌘J / Ctrl+J
      </TooltipContent>
    </Tooltip>
  );
}
