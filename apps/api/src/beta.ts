import { pool } from "@teamspace/db";
import type { PoolClient } from "pg";
import * as Y from "yjs";

// Restrict discovery and direct invitations whenever either person is a tester.
// A tester can reach only participants in their assigned demonstration Team.
export const betaAudience = `(NOT EXISTS(SELECT 1 FROM guest_access ga WHERE ga.user_id IN ($1, u.id)) OR NOT EXISTS(SELECT 1 FROM guest_access ga WHERE ga.user_id IN ($1, u.id) AND (ga.demo_team_id IS NULL OR NOT EXISTS(SELECT 1 FROM team_members a JOIN team_members b ON a.team_id=b.team_id WHERE a.team_id=ga.demo_team_id AND a.user_id=$1 AND b.user_id=u.id))))`;
export async function canContact(
  actorId: string,
  targetId: string,
  c: Pick<PoolClient, "query"> = pool,
) {
  return Boolean(
    (
      await c.query(
        `SELECT 1 FROM "user" u WHERE u.id=$2 AND ${betaAudience}`,
        [actorId, targetId],
      )
    ).rowCount,
  );
}
export async function canCallTogether(
  ids: string[],
  c: Pick<PoolClient, "query">,
) {
  const invalid = await c.query(
    `SELECT 1 FROM guest_access ga WHERE ga.user_id=ANY($1::text[]) AND (ga.demo_team_id IS NULL OR EXISTS(SELECT 1 FROM unnest($1::text[]) target(user_id) WHERE NOT EXISTS(SELECT 1 FROM team_members tm WHERE tm.team_id=ga.demo_team_id AND tm.user_id=target.user_id))) LIMIT 1`,
    [ids],
  );
  return !invalid.rowCount;
}
export async function provisionDemo(
  c: PoolClient,
  uid: string,
  adminId: string,
) {
  const team = (
    await c.query(
      "INSERT INTO teams(name,description,created_by) VALUES('Launch crew','Your private beta playground. Explore chat, Pages and sprint planning with your Orbital host.',$1) RETURNING id",
      [adminId],
    )
  ).rows[0];
  await c.query(
    "INSERT INTO team_members(team_id,user_id,role) VALUES($1,$2,'admin'),($1,$3,'member')",
    [team.id, adminId, uid],
  );
  const conversation = (
    await c.query(
      "INSERT INTO conversations(kind,team_id) VALUES('team',$1) RETURNING id",
      [team.id],
    )
  ).rows[0];
  await c.query(
    "INSERT INTO messages(conversation_id,author_id,client_id,body) VALUES($1,$2,gen_random_uuid(),'Welcome to your beta playground. Try a thread, ask Orb to plan a feature, or schedule a call with your host.')",
    [conversation.id, adminId],
  );
  await c.query("UPDATE guest_access SET demo_team_id=$2 WHERE user_id=$1", [
    uid,
    team.id,
  ]);
  const doc = new Y.Doc();
  try {
    const paragraph = new Y.XmlElement("paragraph");
    const text = new Y.XmlText();
    text.insert(
      0,
      "Plan a welcoming first experience. Discuss the brief with your host, ask Orb to draft tickets, and move work across the board.",
    );
    paragraph.insert(0, [text]);
    doc.getXmlFragment("default").insert(0, [paragraph]);
    const page = (
      await c.query(
        "INSERT INTO pages(owner_id,title,state) VALUES($1,'Onboarding brief',$2) RETURNING id",
        [uid, Buffer.from(Y.encodeStateAsUpdate(doc))],
      )
    ).rows[0];
    await c.query(
      "INSERT INTO page_team_shares(page_id,team_id,role) VALUES($1,$2,'editor')",
      [page.id, team.id],
    );
  } finally {
    doc.destroy();
  }
  const sprint = (
    await c.query(
      "INSERT INTO sprints(team_id,name,goal,start_date,status) VALUES($1,'First launch','Explore the complete team workflow',to_char(now(),'YYYY-MM-DD'),'active') RETURNING id",
      [team.id],
    )
  ).rows[0];
  const version = (
    await c.query(
      "INSERT INTO fix_versions(team_id,name) VALUES($1,'Beta launch') RETURNING id",
      [team.id],
    )
  ).rows[0];
  for (const [title, status] of [
    ["Review the onboarding brief", "planned"],
    ["Try a focused Team thread", "in_progress"],
    ["Share feedback with your host", "review"],
  ]) {
    await c.query(
      "INSERT INTO sprint_tickets(team_id,title,status,sprint_id,fix_version_id,assignee_id,created_by) VALUES($1,$2,$3,$4,$5,$6,$7)",
      [team.id, title, status, sprint.id, version.id, uid, adminId],
    );
  }
  return team.id as string;
}
