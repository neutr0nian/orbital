import { Button } from "@/components/ui/button";
import { ArrowUp, Bold, CaseSensitive, ImagePlus, Italic } from "lucide-react";
import { useEffect, useState } from "react";

import { ProfileAvatar } from "@/components/profile-avatar";
import { ChatComposerSurface } from "@/features/chat/chat-layout";

const personImages: Record<string, string> = {
  Maya: "/avatars/rocket.svg",
  Alex: "/avatars/planet.svg",
};
export function Person({ name }: { name: string }) {
  return (
    <ProfileAvatar
      name={name}
      image={personImages[name] ?? "/avatars/comet.svg"}
    />
  );
}
export function useTypedText(text: string, active: boolean, complete = false) {
  const [length, setLength] = useState(0);
  useEffect(() => {
    setLength(0);
    if (!active || complete) return;
    const timer = window.setInterval(
      () =>
        setLength((value) => {
          if (value >= text.length) {
            clearInterval(timer);
            return value;
          }
          return value + 1;
        }),
      32,
    );
    return () => clearInterval(timer);
  }, [text, active, complete]);
  if (complete) return text;
  if (active) return text.slice(0, length);
  return "";
}
export function TypedLine({
  text,
  active,
  complete,
  name,
}: {
  text: string;
  active: boolean;
  complete: boolean;
  name: string;
}) {
  const typed = useTypedText(text, active, complete);
  return (
    <span className="demo-typed-line">
      <span className="demo-type-reserve" aria-hidden="true">
        {text}
      </span>
      <span className="demo-type-ink">
        {typed}
        {active && (
          <span
            className={`demo-typing-caret ${name === "Alex" ? "demo-caret-alex" : ""}`}
          >
            <span>{name}</span>
          </span>
        )}
      </span>
    </span>
  );
}
export function DemoComposer({
  value,
  placeholder = "Write a message…",
  onChange,
  onSend,
}: {
  value: string;
  placeholder?: string;
  onChange?: (value: string) => void;
  onSend?: () => void;
}) {
  const [formatting, setFormatting] = useState(false);
  return (
    <div className="demo-product-composer">
      <ChatComposerSurface>
        {formatting && (
          <div className="flex gap-1 pb-2" aria-label="Demo formatting options">
            <Bold className="size-4" />
            <Italic className="size-4" />
          </div>
        )}
        <div className="flex items-end gap-2">
          <input
            className="type-body min-w-0 flex-1 bg-transparent px-1 py-1 outline-none"
            aria-label={placeholder}
            value={value}
            onChange={(e) => onChange?.(e.target.value)}
            readOnly={!onChange}
            placeholder={placeholder}
          />
          <div className="flex shrink-0 items-center gap-2 py-0.5">
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Demo image support"
              disabled
            >
              <ImagePlus />
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Demo formatting options"
              aria-expanded={formatting}
              onClick={() => setFormatting(!formatting)}
            >
              <CaseSensitive />
            </Button>
            <Button
              size="icon-sm"
              aria-label="Send demo message"
              disabled={!value || !onSend}
              onClick={onSend}
            >
              <ArrowUp />
            </Button>
          </div>
        </div>
      </ChatComposerSurface>
    </div>
  );
}
