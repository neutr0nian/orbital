import DemoOrb from "../orb";
import { useDemo } from "../store";
export default function EngineeringWorkspace({
  taskId,
}: {
  taskId?: string;
  onOpenPR: (id: string) => void;
}) {
  const { data } = useDemo();
  return (
    <DemoOrb
      sessionId={
        data.sessions.find((session) => session.taskId === taskId)?.id ??
        "engineering-onboarding"
      }
      engineering
      key={taskId}
      onConsume={() => {}}
      onOpenTask={() => {}}
    />
  );
}
