import { Button } from "@/components/ui/button";
import { restoreAppHistory, updateAppHistory } from "@/lib/app-history";
import {
  useCanGoBack,
  useRouter,
  useRouterState,
} from "@tanstack/react-router";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { useEffect, useRef, useState } from "react";
const storageKey = "orbital-navigation-history";
export function HistoryNavigation() {
  const router = useRouter();
  const index = useRouterState({
    select: (state) => state.location.state.__TSR_index,
  });
  const canBack = useCanGoBack();
  const [known, setKnown] = useState(() => {
    const location = router.history.location;
    let saved: unknown = null;
    try {
      saved = JSON.parse(sessionStorage.getItem(storageKey) ?? "null");
    } catch {
      /* Storage is optional. */
    }
    return restoreAppHistory(
      saved,
      location.state.__TSR_index,
      location.state.__TSR_key ?? location.state.key ?? location.href,
    );
  });
  const current = useRef(known);
  useEffect(() => {
    const save = () => {
      try {
        sessionStorage.setItem(storageKey, JSON.stringify(current.current));
      } catch {
        /* History still works without storage. */
      }
    };
    save();
    return router.history.subscribe(({ location, action }) => {
      current.current = updateAppHistory(
        current.current,
        location.state.__TSR_index,
        location.state.__TSR_key ?? location.state.key ?? location.href,
        action.type,
      );
      save();
      setKnown(current.current);
    });
  }, [router]);
  return (
    <div
      className="flex shrink-0 items-center gap-0"
      role="group"
      aria-label="Navigation history"
    >
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label="Back"
        title="Back"
        disabled={!canBack}
        onClick={() => router.history.back()}
      >
        <ArrowLeft />
      </Button>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label="Forward"
        title="Forward"
        disabled={index >= known.max}
        onClick={() => router.history.forward()}
      >
        <ArrowRight />
      </Button>
    </div>
  );
}
