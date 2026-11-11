import { pool } from "@teamspace/db";

export async function operatorState() {
  await pool.query(
    "INSERT INTO orb_operator_control(id) VALUES('global') ON CONFLICT DO NOTHING",
  );
  const control = (
    await pool.query(
      "SELECT enabled,daily_requests FROM orb_operator_control WHERE id='global'",
    )
  ).rows[0];
  const usage = (
    await pool.query(
      "SELECT count(*)::int AS requests,coalesce(sum(input_tokens),0)::bigint AS input_tokens,coalesce(sum(output_tokens),0)::bigint AS output_tokens FROM orb_model_requests WHERE created_at >= date_trunc('day',now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'",
    )
  ).rows[0];
  return {
    enabled: control.enabled && process.env.ORB_ENABLED !== "false",
    dailyRequests: control.daily_requests,
    ...usage,
  };
}

// Reserve before each provider request under a global lock. Failed requests use
// a slot too, so retries cannot bypass the operator's daily allowance.
export async function reserveModelRequest() {
  const c = await pool.connect();
  try {
    await c.query("BEGIN");
    await c.query(
      "INSERT INTO orb_operator_control(id) VALUES('global') ON CONFLICT DO NOTHING",
    );
    const control = (
      await c.query(
        "SELECT enabled,daily_requests FROM orb_operator_control WHERE id='global' FOR UPDATE",
      )
    ).rows[0];
    if (!control.enabled || process.env.ORB_ENABLED === "false")
      throw Error(
        "Orb is temporarily paused by the Orbital team. Please try later.",
      );
    const usage = (
      await c.query(
        "SELECT count(*)::int AS count FROM orb_model_requests WHERE created_at >= date_trunc('day',now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'",
      )
    ).rows[0];
    if (usage.count >= control.daily_requests)
      throw Error(
        "Orb has reached today's beta allowance. Please try tomorrow.",
      );
    const request = (
      await c.query(
        "INSERT INTO orb_model_requests DEFAULT VALUES RETURNING id",
      )
    ).rows[0];
    await c.query("COMMIT");
    return async (usage: { inputTokens: number; outputTokens: number }) => {
      await pool.query(
        "UPDATE orb_model_requests SET input_tokens=$2,output_tokens=$3 WHERE id=$1",
        [request.id, usage.inputTokens, usage.outputTokens],
      );
    };
  } catch (error) {
    await c.query("ROLLBACK");
    throw error;
  } finally {
    c.release();
  }
}
