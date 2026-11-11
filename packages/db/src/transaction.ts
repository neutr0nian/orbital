import type { Pool, PoolClient } from "pg";

/** A transaction owns one connection. Domain authorization and locks stay in its callback. */
export async function runTransaction<T>(
  pool: Pool,
  work: (client: PoolClient) => Promise<T>,
): Promise<T> {
  const client = await pool.connect();
  let discardConnection = false;
  try {
    await client.query("BEGIN");
    const result = await work(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch (rollbackError) {
      discardConnection = true;
      throw new AggregateError(
        [error, rollbackError],
        "Transaction and rollback failed.",
      );
    }
    throw error;
  } finally {
    client.release(discardConnection);
  }
}
