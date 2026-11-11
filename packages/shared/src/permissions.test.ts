import { test } from "node:test";
import { strict as assert } from "node:assert";
import { can } from "./index.js";
test("guests and unknown roles cannot write or administer", () => {
  assert.equal(can("guest", "content:write"), false);
  assert.equal(can("unknown", "content:read"), false);
  assert.equal(can("member", "workspace:manage"), false);
  assert.equal(can("owner", "workspace:manage"), true);
  assert.equal(can("member", "content:write"), true);
});
