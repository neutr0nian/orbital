import assert from "node:assert/strict";
import { pool } from "@teamspace/db";
const client = await pool.connect();
try {
  await client.query("BEGIN");
  const {
    rows: [team],
  } = await client.query(
    "SELECT id,created_by FROM teams ORDER BY created_at LIMIT 1",
  );
  assert.ok(team, "A Team is required for this rollback-only check");
  const {
    rows: [ticket],
  } = await client.query(
    "INSERT INTO sprint_tickets(team_id,title,assignee_id,points,status) VALUES($1,'History verification',$2,3,'planned') RETURNING id",
    [team.id, team.created_by],
  );
  await client.query("UPDATE sprint_tickets SET status='done' WHERE id=$1", [
    ticket.id,
  ]);
  await client.query(
    "UPDATE sprint_tickets SET title='Changed later',points=8 WHERE id=$1",
    [ticket.id],
  );
  let result = await client.query(
    "SELECT * FROM ticket_completions WHERE ticket_id=$1",
    [ticket.id],
  );
  assert.equal(result.rows.length, 1);
  assert.equal(result.rows[0].points, 3);
  assert.equal(result.rows[0].title, "History verification");
  assert.equal(result.rows[0].assignee_id, team.created_by);
  await client.query("UPDATE sprint_tickets SET status='done' WHERE id=$1", [
    ticket.id,
  ]);
  result = await client.query(
    "SELECT * FROM ticket_completions WHERE ticket_id=$1",
    [ticket.id],
  );
  assert.equal(
    result.rows.length,
    1,
    "Unchanged done status must not duplicate history",
  );
  await client.query("UPDATE sprint_tickets SET status='review' WHERE id=$1", [
    ticket.id,
  ]);
  await client.query("UPDATE sprint_tickets SET status='done' WHERE id=$1", [
    ticket.id,
  ]);
  result = await client.query(
    "SELECT * FROM ticket_completions WHERE ticket_id=$1",
    [ticket.id],
  );
  assert.equal(
    result.rows.length,
    2,
    "Recompletion must retain a new snapshot",
  );
  console.log(
    "Completion snapshots, no-op updates and reopening checks passed; all test data rolled back.",
  );
} finally {
  await client.query("ROLLBACK");
  client.release();
  await pool.end();
}
