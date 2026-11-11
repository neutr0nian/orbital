import { Skeleton } from "@/components/ui/skeleton";
import { OrbitalMark } from "./orbital-mark";

export function OrbitalLoader({
  label = "Loading",
  className = "size-5",
}: {
  label?: string;
  className?: string;
}) {
  return (
    <span
      role="status"
      aria-label={label}
      className={`inline-flex shrink-0 items-center justify-center ${className}`}
    >
      <OrbitalMark animated className="size-full" />
    </span>
  );
}

export function LoadingSkeleton({
  variant = "list",
  rows = 3,
  label = "Loading content",
}: {
  variant?: "chat" | "table" | "editor" | "board" | "list";
  rows?: number;
  label?: string;
}) {
  return (
    <div role="status" aria-label={label} className="w-full space-y-4">
      <span className="sr-only">{label}</span>
      <div aria-hidden="true">
        {variant === "chat" ? (
          <div className="space-y-4 p-4">
            {Array.from({ length: rows }, (_, i) => (
              <div key={i} className="flex gap-3">
                <Skeleton className="size-8 shrink-0 rounded-full" />
                <div className="flex-1 space-y-2">
                  <Skeleton className="h-3 w-28" />
                  <Skeleton className={`h-4 ${i % 2 ? "w-1/2" : "w-3/4"}`} />
                </div>
              </div>
            ))}
          </div>
        ) : variant === "board" ? (
          <div className="grid grid-cols-1 gap-4 p-2 sm:grid-cols-3">
            {[0, 1, 2].map((i) => (
              <div key={i} className="space-y-4 rounded-lg border p-4">
                <Skeleton className="h-4 w-24" />
                <Skeleton className="h-24 w-full" />
                <Skeleton className="h-24 w-full" />
              </div>
            ))}
          </div>
        ) : variant === "editor" ? (
          <div className="space-y-6 p-6">
            <Skeleton className="h-8 w-1/3" />
            <Skeleton className="h-9 w-full" />
            <div className="mx-auto max-w-3xl space-y-3 pt-6">
              {[0, 1, 2, 3, 4].map((i) => (
                <Skeleton
                  key={i}
                  className={`h-4 ${i === 4 ? "w-2/3" : "w-full"}`}
                />
              ))}
            </div>
          </div>
        ) : variant === "table" ? (
          <div className="divide-y rounded-lg border">
            {Array.from({ length: rows + 1 }, (_, i) => (
              <div key={i} className="grid grid-cols-4 gap-6 p-4">
                {[0, 1, 2, 3].map((j) => (
                  <Skeleton key={j} className="h-4 w-full" />
                ))}
              </div>
            ))}
          </div>
        ) : (
          <div className="space-y-3 p-2">
            {Array.from({ length: rows }, (_, i) => (
              <Skeleton
                key={i}
                className={`h-6 ${i % 2 ? "w-3/4" : "w-full"}`}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
