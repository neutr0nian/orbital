import { strict as assert } from "node:assert";
import { test } from "node:test";
import { restoreAppHistory, updateAppHistory } from "./app-history.js";
test("back/forward and reload retain the known forward branch", () => {
  let history = restoreAppHistory(null, 0, "pages");
  history = updateAppHistory(history, 1, "page", "PUSH");
  history = updateAppHistory(history, 2, "chat", "PUSH");
  history = updateAppHistory(history, 1, "page", "BACK");
  assert.equal(history.max, 2);
  assert.deepEqual(
    restoreAppHistory(JSON.parse(JSON.stringify(history)), 1, "page"),
    history,
  );
  history = updateAppHistory(history, 2, "chat", "FORWARD");
  assert.equal(history.max, 2);
});
test("new navigation after Back discards the old forward branch", () => {
  let history = {
    max: 3,
    keys: { 0: "home", 1: "pages", 2: "page", 3: "chat" },
  };
  const updated = updateAppHistory(history, 2, "sprints", "PUSH");
  assert.equal(updated.max, 2);
  assert.equal(updated.keys[3], undefined);
  assert.equal(updated.keys[2], "sprints");
});
test("replace preserves forward entries and unrelated history keys reset tracking", () => {
  const history = { max: 2, keys: { 0: "home", 1: "pages", 2: "chat" } };
  assert.equal(updateAppHistory(history, 1, "renamed", "REPLACE").max, 2);
  assert.deepEqual(restoreAppHistory(history, 0, "new-tab"), {
    max: 0,
    keys: { 0: "new-tab" },
  });
});
