import assert from "node:assert/strict";
import { test } from "node:test";
import type { Pool, PoolClient } from "pg";
import { runTransaction } from "../../../packages/db/src/transaction.js";

function connection(failRollback = false) {
  const statements: string[] = [];
  let releases = 0;
  let discarded = false;
  const client = {
    query: async (sql: string) => {
      statements.push(sql);
      if (sql === "ROLLBACK" && failRollback)
        throw new Error("Connection lost");
    },
    release: (destroy = false) => {
      releases++;
      discarded = destroy;
    },
  } as unknown as PoolClient;
  const pool = { connect: async () => client } as unknown as Pool;
  return {
    pool,
    client,
    statements,
    releases: () => releases,
    discarded: () => discarded,
  };
}
test("transaction commits successful work and releases the connection", async () => {
  const c = connection();
  assert.equal(
    await runTransaction(c.pool, async (client) => {
      assert.equal(client, c.client);
      return 42;
    }),
    42,
  );
  assert.deepEqual(c.statements, ["BEGIN", "COMMIT"]);
  assert.equal(c.releases(), 1);
});
test("transaction rolls back rejected work and preserves the original error", async () => {
  const c = connection();
  const denied = new Error("Access revoked");
  await assert.rejects(
    runTransaction(c.pool, async () => {
      throw denied;
    }),
    (error) => error === denied,
  );
  assert.deepEqual(c.statements, ["BEGIN", "ROLLBACK"]);
  assert.equal(c.releases(), 1);
});
test("rollback failure retains both errors and still releases the connection", async () => {
  const c = connection(true);
  const denied = new Error("Write failed");
  await assert.rejects(
    runTransaction(c.pool, async () => {
      throw denied;
    }),
    (error: unknown) =>
      error instanceof AggregateError &&
      error.errors[0] === denied &&
      error.errors.length === 2,
  );
  assert.equal(c.releases(), 1);
  assert.equal(c.discarded(), true);
});
