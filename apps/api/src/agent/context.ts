import { pool } from "@teamspace/db";
import { createHash } from "node:crypto";
import type { PoolClient } from "pg";
import * as Y from "yjs";
export type PageSnapshot = (
  pageId: string,
  uid: string,
) => Promise<{ title: string; state: Buffer }>;
export class AgentError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
export async function pageContext(
  snapshot: PageSnapshot,
  pageId: string,
  uid: string,
) {
  let source: Awaited<ReturnType<PageSnapshot>>;
  try {
    source = await snapshot(pageId, uid);
  } catch {
    throw new AgentError(404, "Page not found or no longer accessible.");
  }
  const doc = new Y.Doc();
  try {
    Y.applyUpdate(doc, source.state);
    function text(
      node: Y.XmlFragment | Y.XmlElement | Y.XmlText | Y.XmlHook,
    ): string {
      if (node instanceof Y.XmlHook) return "";
      if (node instanceof Y.XmlText)
        return node
          .toDelta()
          .map((d: { insert?: unknown }) =>
            typeof d.insert === "string" ? d.insert : "",
          )
          .join("");
      return node
        .toArray()
        .map((child) => text(child))
        .join(
          node instanceof Y.XmlElement && node.nodeName === "paragraph"
            ? ""
            : "\n",
        );
    }
    const full = text(doc.getXmlFragment("default")).trim();
    return {
      id: pageId,
      title: source.title,
      text: full.slice(0, 16000),
      truncated: full.length > 16000,
      hash: createHash("sha256")
        .update(source.title)
        .update(source.state)
        .digest("hex"),
    };
  } finally {
    doc.destroy();
  }
}
export async function sprintContext(
  teamId: string,
  sprintId: string,
  uid: string,
  client: Pick<PoolClient, "query"> = pool,
) {
  const row = (
    await client.query(
      `SELECT t.name AS "teamName",s.name AS "sprintName",s.status,s.goal FROM teams t JOIN team_members tm ON tm.team_id=t.id AND tm.user_id=$1 JOIN sprints s ON s.team_id=t.id AND s.id=$3 WHERE t.id=$2`,
      [uid, teamId, sprintId],
    )
  ).rows[0];
  if (!row)
    throw new AgentError(
      404,
      "Team or sprint not found or no longer accessible.",
    );
  if (row.status === "completed")
    throw new AgentError(409, "Choose a planned or active sprint.");
  return row as {
    teamName: string;
    sprintName: string;
    status: string;
    goal: string;
  };
}
