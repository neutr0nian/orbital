import { SidePanel } from "@/components/layout/side-panel";
import { LoadingSkeleton } from "@/components/loading";
import { lazy, Suspense } from "react";
import { useAssistantEntry } from "./assistant-entry";
const AgentPage = lazy(() => import("./agent-page"));
export function AssistantPanel() {
  const entry = useAssistantEntry();
  return (
    <SidePanel
      id="orb-panel"
      title="Orb"
      open={entry.panelOpen}
      onOpenChange={(open) => {
        if (!open) entry.closePanel();
      }}
      width="30rem"
      showHeader={false}
      modal={false}
      keepMounted
    >
      <Suspense
        fallback={<LoadingSkeleton variant="chat" label="Loading Orb" />}
      >
        <AgentPage surface="panel" />
      </Suspense>
    </SidePanel>
  );
}
