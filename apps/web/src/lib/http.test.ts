import assert from "node:assert/strict";
import { test } from "node:test";
import { ApiError, jsonRequest } from "./http";

test("JSON transport preserves false payloads, credentials and cancellation", async (t) => {
  const controller = new AbortController();
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    assert.equal(url, "/api/example");
    assert.equal(init.body, "false");
    assert.equal(init.credentials, "same-origin");
    assert.equal(init.signal, controller.signal);
    assert.equal(init.method, "POST");
    return new Response('{"saved":true}');
  });
  assert.deepEqual(
    await jsonRequest("/example", "POST", false, controller.signal),
    { saved: true },
  );
});
test("JSON transport preserves server conflict status and message", async (t) => {
  t.mock.method(
    globalThis,
    "fetch",
    async () =>
      new Response('{"error":"This ticket changed. Reload it."}', {
        status: 409,
      }),
  );
  await assert.rejects(
    jsonRequest("/example"),
    (error: unknown) =>
      error instanceof ApiError &&
      error.status === 409 &&
      error.message === "This ticket changed. Reload it.",
  );
});
test("JSON transport handles empty success and shields non-JSON proxy failures", async (t) => {
  const fetch = t.mock.method(
    globalThis,
    "fetch",
    async () => new Response(null, { status: 204 }),
  );
  assert.equal(await jsonRequest("/example", "DELETE"), undefined);
  fetch.mock.mockImplementation(
    async () =>
      new Response("<html>private proxy detail</html>", { status: 502 }),
  );
  await assert.rejects(
    jsonRequest("/example"),
    (error: unknown) =>
      error instanceof ApiError &&
      error.status === 502 &&
      !error.message.includes("private proxy"),
  );
});
test("JSON transport leaves abort failures distinguishable", async (t) => {
  const failure = new DOMException("Aborted", "AbortError");
  t.mock.method(globalThis, "fetch", async () => {
    throw failure;
  });
  await assert.rejects(jsonRequest("/example"), (error) => error === failure);
});
