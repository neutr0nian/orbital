import assert from "node:assert/strict";
import { test } from "node:test";
import { messageDay, messageDayLabel, startsMessageDay } from "./message-dates";
test("message separators use local calendar dates including month boundaries", () => {
  const now = new Date(2026, 10, 1, 0, 5);
  assert.equal(
    messageDayLabel(new Date(2026, 10, 1, 0, 1).toISOString(), now),
    "Today",
  );
  assert.equal(
    messageDayLabel(new Date(2026, 9, 31, 23, 59).toISOString(), now),
    "Yesterday",
  );
  assert.notEqual(
    messageDay(new Date(2026, 9, 31, 23, 59).toISOString()),
    messageDay(now.toISOString()),
  );
  assert.equal(
    messageDayLabel(new Date(2025, 0, 1).toISOString(), now),
    new Date(2025, 0, 1).toLocaleDateString(undefined, {
      month: "long",
      day: "numeric",
      year: "numeric",
    }),
  );
});

test("thread root and same-day replies share one date boundary", () => {
  const root = new Date(2026, 10, 8, 11).toISOString();
  assert.equal(startsMessageDay(root), true);
  assert.equal(
    startsMessageDay(new Date(2026, 10, 8, 12).toISOString(), root),
    false,
  );
  assert.equal(
    startsMessageDay(new Date(2026, 10, 9, 12).toISOString(), root),
    true,
  );
});
