import { strict as assert } from "node:assert";
import { test } from "node:test";
const url = process.env.TEST_DATABASE_URL;
if (!url || !new URL(url).pathname.endsWith("_test"))
  throw Error("Dedicated test database required");
process.env.DATABASE_URL = url;
const { pool } = await import("@teamspace/db");
const { reserveModelRequest, operatorState } =
  await import("./agent/operator.js");

test("global Orb request reservations are atomic, paused requests never reserve, and usage is recorded", async () => {
  const previous = (
    await pool.query("SELECT * FROM orb_operator_control WHERE id='global'")
  ).rows[0];
  const before = await operatorState();
  try {
    await pool.query(
      "UPDATE orb_operator_control SET enabled=true,daily_requests=$1 WHERE id='global'",
      [before.requests + 3],
    );
    const results = await Promise.allSettled(
      Array.from({ length: 8 }, () => reserveModelRequest()),
    );
    const successful = results.filter((r) => r.status === "fulfilled");
    assert.equal(successful.length, 3);
    for (const result of successful)
      if (result.status === "fulfilled")
        await result.value({ inputTokens: 20, outputTokens: 10 });
    const after = await operatorState();
    assert.equal(after.requests, before.requests + 3);
    assert.equal(
      Number(after.output_tokens),
      Number(before.output_tokens) + 30,
    );
    await pool.query(
      "UPDATE orb_operator_control SET enabled=false WHERE id='global'",
    );
    await assert.rejects(reserveModelRequest(), /temporarily paused/);
    assert.equal((await operatorState()).requests, after.requests);
  } finally {
    // The dedicated test database retains its prior operator settings.
    if (previous)
      await pool.query(
        "UPDATE orb_operator_control SET enabled=$1,daily_requests=$2 WHERE id='global'",
        [previous.enabled, previous.daily_requests],
      );
    else await pool.query("DELETE FROM orb_operator_control WHERE id='global'");
  }
});
