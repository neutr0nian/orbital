import assert from "node:assert/strict";
import { test } from "node:test";
import { ApiError } from "./http";
import { shouldRetryQuery } from "./query-policy";
test("queries never repeatedly retry denied, invalid or conflicting requests", () => {
  for (const status of [400, 401, 403, 404, 409, 429])
    assert.equal(shouldRetryQuery(0, new ApiError("Denied", status)), false);
  assert.equal(shouldRetryQuery(0, new ApiError("Unavailable", 503)), true);
  assert.equal(shouldRetryQuery(3, new Error("Network failure")), false);
});
