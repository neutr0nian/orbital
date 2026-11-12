import { Button } from "@/components/ui/button";
import { useState } from "react";
import { useDemo } from "./store";

export function DemoCalendar({
  onChoose,
}: {
  onChoose: (date: string) => void;
}) {
  const { data } = useDemo();
  const [month, setMonth] = useState(
    () => new Date(new Date().getFullYear(), new Date().getMonth(), 1),
  );
  const offset = (month.getDay() + 6) % 7;
  const days = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const move = (amount: number) =>
    setMonth(new Date(month.getFullYear(), month.getMonth() + amount, 1));
  return (
    <section className="rounded-lg border">
      <header className="flex items-center justify-between p-3">
        <Button
          variant="ghost"
          aria-label="Previous month"
          onClick={() => move(-1)}
        >
          ‹
        </Button>
        <h2 className="type-section-title">
          {month.toLocaleDateString(undefined, {
            month: "long",
            year: "numeric",
          })}
        </h2>
        <Button variant="ghost" aria-label="Next month" onClick={() => move(1)}>
          ›
        </Button>
      </header>
      <div className="grid grid-cols-7">
        {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((day) => (
          <span
            key={day}
            className="type-caption p-2 text-center text-muted-foreground"
          >
            {day}
          </span>
        ))}
        {Array.from({ length: offset }, (_, index) => (
          <span key={`empty-${index}`} />
        ))}
        {Array.from({ length: days }, (_, index) => {
          const date = `${month.getFullYear()}-${String(month.getMonth() + 1).padStart(2, "0")}-${String(index + 1).padStart(2, "0")}`;
          const events = data.events.filter((item) => item.date === date);
          return (
            <button
              key={date}
              aria-label={`${date}${events.length ? `, ${events.length} events` : ""}`}
              className="min-h-20 min-w-0 border-t border-r p-2 text-left align-top hover:bg-accent/40 sm:min-h-28"
              onClick={() => onChoose(date)}
            >
              <span className="type-caption">{index + 1}</span>
              {events.map((event) => (
                <span
                  key={event.id}
                  className="type-caption mt-1 block truncate rounded bg-accent px-1"
                  title={event.title}
                >
                  {event.time} {event.title}
                </span>
              ))}
            </button>
          );
        })}
      </div>
    </section>
  );
}
