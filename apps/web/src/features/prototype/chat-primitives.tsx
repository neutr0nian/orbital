import type { ReactNode } from "react";

/** Shared geometry for people and Orb conversations, including docked panels. */
export function ChatHeader({
  avatar,
  title,
  subtitle,
  actions,
}: {
  avatar: ReactNode;
  title: string;
  subtitle?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header className="demo-conversation-header">
      <div className="shrink-0">{avatar}</div>
      <div className="min-w-0 flex-1">
        <h1 className="type-title truncate">{title}</h1>
        {subtitle && (
          <div className="type-caption text-muted-foreground">{subtitle}</div>
        )}
      </div>
      <div className="flex shrink-0 items-center gap-1">{actions}</div>
    </header>
  );
}
export function MessageFrame({
  avatar,
  name,
  metadata,
  children,
}: {
  avatar: ReactNode;
  name: string;
  metadata?: ReactNode;
  children: ReactNode;
}) {
  return (
    <>
      <div className="demo-message-avatar">{avatar}</div>
      <div className="demo-message-content">
        <div className="demo-message-meta">
          <strong className="type-label">{name}</strong>
          {metadata}
        </div>
        {children}
      </div>
    </>
  );
}
