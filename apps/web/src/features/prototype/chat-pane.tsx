import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";

/** A docked chat panel with pointer and keyboard resizing, shared by chat tools. */
export function ChatPane({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const panel = useRef<HTMLElement>(null);
  const [width, setWidth] = useState<number>();
  const [maximum, setMaximum] = useState(736);
  const [measuredWidth, setMeasuredWidth] = useState(448);
  useEffect(() => {
    const parent = panel.current?.parentElement;
    if (!parent) return;
    const observer = new ResizeObserver(() => {
      const max = Math.max(320, parent.clientWidth - 320);
      setMaximum(max);
      setMeasuredWidth(panel.current?.clientWidth ?? 448);
      setWidth((value) => (value === undefined ? value : Math.min(value, max)));
    });
    observer.observe(parent);
    if (panel.current) observer.observe(panel.current);
    return () => observer.disconnect();
  }, []);
  const resize = (value: number) =>
    setWidth(Math.max(320, Math.min(maximum, value)));
  return (
    <aside
      ref={panel}
      className="demo-chat-pane"
      aria-label={title}
      style={
        width === undefined
          ? undefined
          : ({ "--chat-pane-width": `${width}px` } as CSSProperties)
      }
    >
      <div
        className="demo-pane-resizer"
        role="separator"
        tabIndex={0}
        aria-label={`Resize ${title} pane`}
        aria-orientation="vertical"
        aria-valuemin={320}
        aria-valuemax={Math.round(maximum)}
        aria-valuenow={Math.round(width ?? measuredWidth)}
        onPointerDown={(event) => {
          if (event.button !== 0) return;
          event.preventDefault();
          event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onPointerMove={(event) => {
          if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
          const right = panel.current?.getBoundingClientRect().right;
          if (right !== undefined) resize(right - event.clientX);
        }}
        onPointerUp={(event) => {
          if (event.currentTarget.hasPointerCapture(event.pointerId))
            event.currentTarget.releasePointerCapture(event.pointerId);
        }}
        onKeyDown={(event) => {
          const current = width ?? panel.current?.clientWidth ?? 448;
          const step = event.shiftKey ? 80 : 20;
          if (event.key === "ArrowLeft") resize(current + step);
          else if (event.key === "ArrowRight") resize(current - step);
          else if (event.key === "Home") resize(320);
          else if (event.key === "End") resize(maximum);
          else return;
          event.preventDefault();
        }}
      />
      <header className="flex items-center justify-between px-4 py-3">
        <h2 className="type-label">{title}</h2>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={`Close ${title}`}
          onClick={onClose}
        >
          <X />
        </Button>
      </header>
      <div className="demo-chat-pane-content flex min-h-0 flex-1 flex-col">
        {children}
      </div>
    </aside>
  );
}
