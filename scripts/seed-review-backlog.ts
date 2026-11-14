import { pool } from "@teamspace/db";

// Only add review examples to the explicitly named local demo Team.
const client = await pool.connect();
try {
  await client.query("BEGIN");
  const teams = await client.query(
    "SELECT id, created_by FROM teams WHERE name = $1 FOR UPDATE",
    ["Orbital Demo"],
  );
  if (teams.rows.length !== 1)
    throw new Error("Expected exactly one Orbital Demo Team; no data changed.");
  const team = teams.rows[0];
  for (const [title, priority, points] of [
    ["Review signup and account recovery", "high", 3],
    ["Improve Page sharing guidance", "medium", 2],
    ["Validate voice call permissions", "high", 5],
  ]) {
    await client.query(
      "INSERT INTO sprint_tickets (team_id,title,description,type,status,priority,points,created_by) SELECT $1,$2,$3,'task','backlog',$4,$5,$6 WHERE NOT EXISTS (SELECT 1 FROM sprint_tickets WHERE team_id=$1 AND title=$2)",
      [
        team.id,
        title,
        "Example work for reviewing backlog and sprint planning flows.",
        priority,
        points,
        team.created_by,
      ],
    );
  }
  await client.query("COMMIT");
  console.log("Orbital Demo backlog examples are ready.");
} catch (error) {
  await client.query("ROLLBACK");
  throw error;
} finally {
  client.release();
  await pool.end();
}
