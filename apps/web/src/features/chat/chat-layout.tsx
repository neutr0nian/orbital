import { cn } from "cn";
import type { ComponentProps, ReactNode } from "react";
import { messageDayLabel } from "./message-dates";
export function ChatHeader({
  avatar,
  title,
  subtitle,
  actions,
  titleAs: Title = "h1",
  className,
}: {
  avatar: ReactNode;
  title: string;
  titleAs?: "h1" | "h4";
  subtitle?: ReactNode;
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <header
      className={cn(
        "flex shrink-0 items-center justify-between gap-3 border-b px-6 py-2",
        className,
      )}
    >
      <div className="flex min-w-0 items-center gap-3">
        {avatar}
        <div className="min-w-0">
          <Title className="type-title truncate">{title}</Title>
          {subtitle}
        </div>
      </div>
      {actions && <div className="flex items-center gap-1">{actions}</div>}
    </header>
  );
}
export function ChatHistory({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      role="log"
      aria-live="polite"
      className={cn(
        "min-h-0 flex-1 space-y-1 overflow-y-auto px-4 py-3",
        className,
      )}
      {...props}
    />
  );
}
export function ChatDaySeparator({ date }: { date: string }) {
  return (
    <div
      className="flex items-center gap-3 px-2 py-3"
      role="separator"
      aria-label={messageDayLabel(date)}
    >
      <span className="h-px flex-1 bg-border" />
      <span className="type-caption shrink-0 text-muted-foreground">
        {messageDayLabel(date)}
      </span>
      <span className="h-px flex-1 bg-border" />
    </div>
  );
}
export function ChatMessageLayout({
  avatar,
  name,
  own = false,
  date,
  metadata,
  actions,
  children,
  className,
  ...props
}: Omit<ComponentProps<"article">, "children"> & {
  avatar: ReactNode;
  name: string;
  own?: boolean;
  date?: string;
  metadata?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <article
      className={cn(
        "group flex min-w-0 items-start gap-3 rounded-lg px-2 py-1.5",
        className,
      )}
      {...props}
    >
      <div className="shrink-0 pt-0.5">{avatar}</div>
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex min-h-6 flex-wrap items-center gap-2">
          <span className="type-label">
            {name}
            {own ? " (you)" : ""}
          </span>
          {metadata}
          {date && (
            <time
              dateTime={date}
              title={new Date(date).toLocaleDateString()}
              className="type-caption text-muted-foreground"
            >
              {new Date(date).toLocaleTimeString(undefined, {
                hour: "numeric",
                minute: "2-digit",
              })}
            </time>
          )}
          {actions}
        </div>
        {children}
      </div>
    </article>
  );
}

export function ChatComposerSurface({ children }: { children: ReactNode }) {
  return (
    <div className="rounded-lg border bg-muted/30 p-2 focus-within:ring-2 focus-within:ring-ring/50">
      {children}
    </div>
  );
}
