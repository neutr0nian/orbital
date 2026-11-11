import assert from "node:assert/strict";
import { test } from "node:test";
import { uniqueById } from "./collections";
test("overlapping pages retain first-page values and stable server order", () => {
  const current = { id: "a", revision: 3 };
  assert.deepEqual(
    uniqueById([current, { id: "b", revision: 1 }, { id: "a", revision: 2 }]),
    [current, { id: "b", revision: 1 }],
  );
  assert.deepEqual(uniqueById([]), []);
});
