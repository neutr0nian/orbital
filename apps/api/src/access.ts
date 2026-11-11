import type { PlatformAccess } from "@teamspace/shared";
import { pool } from "@teamspace/db";
import { defaultAvatar, isOrbitalAvatar } from "@teamspace/shared";
import { hashPassword, verifyPassword } from "better-auth/crypto";
import { fromNodeHeaders } from "better-auth/node";
import type { FastifyInstance } from "fastify";
import { randomBytes, randomUUID } from "node:crypto";
import { z } from "zod";
import { operatorState } from "./agent/operator.js";
import { auth } from "./auth.js";
import { provisionDemo } from "./beta.js";

export function isPlatformAdmin(email: string) {
  return (process.env.ORBITAL_ADMIN_EMAILS ?? "")
    .split(",")
    .map((v) => v.trim().toLowerCase())
    .filter(Boolean)
    .includes(email.toLowerCase());
}
export class AccessError extends Error {
  constructor(
    public statusCode: number,
    message: string,
  ) {
    super(message);
  }
}
export async function accessState(
  uid: string,
  email = "",
): Promise<PlatformAccess> {
  const row = (
    await pool.query("SELECT * FROM guest_access WHERE user_id=$1", [uid])
  ).rows[0];
  const base = {
    admin: isPlatformAdmin(email),
    demoTeamId: row?.demo_team_id ?? null,
    features: {
      teams: !row,
      calls: !row || Boolean(row.demo_team_id),
      administration: isPlatformAdmin(email),
    },
    disabled: row?.disabled ?? false,
    requiresPasswordChange: row?.requires_password_change ?? false,
  };
  if (!row)
    return {
      ...base,
      kind: "member",
      expiresAt: null,
      limits: null,
      usage: null,
    };
  return {
    ...base,
    kind: "guest",
    expiresAt: new Date(row.expires_at).toISOString(),
    limits: {
      orbChats: row.orb_chats,
      orbMessages: row.orb_messages,
      pages: row.pages,
    },
    usage: {
      orbChats: row.used_orb_chats,
      orbMessages: row.used_orb_messages,
      pages: row.used_pages,
    },
  };
}
export async function assertGuestAccess(uid: string, allowReset = false) {
  const row = (
    await pool.query(
      "SELECT expires_at,disabled,requires_password_change FROM guest_access WHERE user_id=$1",
      [uid],
    )
  ).rows[0];
  if (!row) return;
  if (row.disabled || new Date(row.expires_at).getTime() <= Date.now())
    throw new AccessError(
      403,
      "Your guest access has ended. Contact the Orbital team.",
    );
  if (row.requires_password_change && !allowReset)
    throw new AccessError(
      403,
      "Change your temporary password before continuing.",
    );
}
// Atomic conditional update makes parallel requests share the same budget.
// Quotas count accepted attempts, including attempts whose downstream action fails.
export async function consumeGuestQuota(
  uid: string,
  kind: "orbChats" | "orbMessages" | "pages",
) {
  const columns = {
    orbChats: ["used_orb_chats", "orb_chats"],
    orbMessages: ["used_orb_messages", "orb_messages"],
    pages: ["used_pages", "pages"],
  } as const;
  const [used, limit] = columns[kind];
  const result = await pool.query(
    `UPDATE guest_access SET ${used}=${used}+1 WHERE user_id=$1 AND NOT disabled AND NOT requires_password_change AND expires_at>now() AND ${used}<${limit} RETURNING user_id`,
    [uid],
  );
  if (result.rowCount) return;
  if (
    (await pool.query("SELECT 1 FROM guest_access WHERE user_id=$1", [uid]))
      .rowCount
  ) {
    await assertGuestAccess(uid);
    throw new AccessError(
      403,
      `Your guest ${kind === "orbChats" ? "Orb chat" : kind === "orbMessages" ? "Orb message" : "Page creation"} allowance has been reached.`,
    );
  }
}
const limits = z.object({
  hours: z.number().int().min(1).max(8760),
  orbChats: z.number().int().min(0).max(1000),
  orbMessages: z.number().int().min(0).max(10000),
  pages: z.number().int().min(0).max(1000),
});
const publicForm = z.object({
  firstName: z.string().trim().min(1).max(80),
  lastName: z.string().trim().min(1).max(80),
  email: z
    .email()
    .max(254)
    .transform((v) => v.toLowerCase()),
  company: z.string().trim().max(200).optional(),
  reason: z.string().trim().max(2000).optional(),
});
export async function accessRoutes(app: FastifyInstance) {
  const attempts = new Map<string, { count: number; reset: number }>();
  const passwordAttempts = new Map<string, { count: number; reset: number }>();
  function passwordAllowed(uid: string, ip: string) {
    const now = Date.now();
    for (const [key, value] of passwordAttempts)
      if (value.reset <= now) passwordAttempts.delete(key);
    if (passwordAttempts.size >= 10000) return false;
    let allowed = true;
    for (const [key, limit] of [
      [`user:${uid}`, 5],
      [`ip:${ip}`, 15],
    ] as const) {
      let record = passwordAttempts.get(key);
      if (!record) {
        record = { count: 0, reset: now + 15 * 60 * 1000 };
        passwordAttempts.set(key, record);
      }
      if (++record.count > limit) allowed = false;
    }
    return allowed;
  }
  app.post("/api/waitlist", { bodyLimit: 8192 }, async (req, reply) => {
    if (
      req.headers.origin !== (process.env.WEB_ORIGIN ?? "http://127.0.0.1:5173")
    )
      return reply.code(403).send({ error: "Origin not allowed." });
    const now = Date.now();
    let rate = attempts.get(req.ip);
    if (!rate || rate.reset < now) {
      rate = { count: 0, reset: now + 3600000 };
      attempts.set(req.ip, rate);
    }
    if (++rate.count > 10)
      return reply.code(429).send({ error: "Please try again later." });
    if (attempts.size > 10000)
      for (const [key, value] of attempts)
        if (value.reset < now) attempts.delete(key);
    const parsed = publicForm.safeParse(req.body);
    if (!parsed.success)
      return reply
        .code(400)
        .send({ error: "Check your name and email address." });
    const d = parsed.data;
    await pool.query(
      "INSERT INTO waitlist_entries(first_name,last_name,email,company,reason) VALUES($1,$2,$3,$4,$5) ON CONFLICT(email) DO NOTHING",
      [d.firstName, d.lastName, d.email, d.company ?? null, d.reason ?? null],
    );
    return {
      ok: true,
      message:
        "You're on the waitlist. We'll be in touch when access is available.",
    };
  });
  async function actor(req: {
    headers: import("node:http").IncomingHttpHeaders;
  }) {
    return auth.api.getSession({ headers: fromNodeHeaders(req.headers) });
  }
  app.get("/api/access", async (req, reply) => {
    const s = await actor(req);
    if (!s) return reply.code(401).send({ error: "Unauthorized" });
    return accessState(s.user.id, s.user.email);
  });
  app.get("/api/access/me", async (req, reply) => {
    const s = await actor(req);
    if (!s) return reply.code(401).send({ error: "Unauthorized" });
    return accessState(s.user.id, s.user.email);
  });
  app.get("/api/settings", async (req, reply) => {
    const s = await actor(req);
    if (!s) return reply.code(401).send({ error: "Unauthorized" });
    return { name: s.user.name, email: s.user.email, image: s.user.image };
  });
  app.patch("/api/settings", async (req, reply) => {
    const s = await actor(req);
    if (!s) return reply.code(401).send({ error: "Unauthorized" });
    const d = z
      .object({
        name: z.string().trim().min(2).max(160),
        image: z.string().refine(isOrbitalAvatar),
      })
      .safeParse(req.body);
    if (!d.success)
      return reply
        .code(400)
        .send({ error: "Check your name and profile image." });
    return (
      await pool.query(
        'UPDATE "user" SET name=$2,image=$3,updated_at=now() WHERE id=$1 RETURNING name,email,image',
        [s.user.id, d.data.name, d.data.image],
      )
    ).rows[0];
  });
  app.post("/api/access/password", async (req, reply) => {
    const s = await actor(req);
    if (!s) return reply.code(401).send({ error: "Unauthorized" });
    if (!passwordAllowed(s.user.id, req.ip)) {
      reply.header("Retry-After", "900");
      return reply.code(429).send({
        error: "Too many password attempts. Try again in 15 minutes.",
      });
    }
    const parsed = z
      .object({
        currentPassword: z.string().min(1).max(128),
        newPassword: z.string().min(8).max(128),
      })
      .safeParse(req.body);
    if (!parsed.success)
      return reply
        .code(400)
        .send({ error: "Use a password of 8–128 characters." });
    if (parsed.data.currentPassword === parsed.data.newPassword)
      return reply.code(400).send({ error: "Choose a different password." });
    const c = await pool.connect();
    try {
      await c.query("BEGIN");
      const account = (
        await c.query(
          "SELECT id,password FROM account WHERE user_id=$1 AND provider_id='credential' FOR UPDATE",
          [s.user.id],
        )
      ).rows[0];
      if (
        !account?.password ||
        !(await verifyPassword({
          hash: account.password,
          password: parsed.data.currentPassword,
        }))
      ) {
        await c.query("ROLLBACK");
        return reply
          .code(400)
          .send({ error: "Current password is incorrect." });
      }
      await c.query(
        "UPDATE account SET password=$2,updated_at=now() WHERE id=$1",
        [account.id, await hashPassword(parsed.data.newPassword)],
      );
      await c.query(
        "UPDATE guest_access SET requires_password_change=false WHERE user_id=$1",
        [s.user.id],
      );
      await c.query("DELETE FROM session WHERE user_id=$1 AND id<>$2", [
        s.user.id,
        s.session.id,
      ]);
      await c.query("COMMIT");
      return { ok: true };
    } catch (e) {
      await c.query("ROLLBACK");
      throw e;
    } finally {
      c.release();
    }
  });
  app.post("/api/feedback", async (req, reply) => {
    const s = await actor(req);
    if (!s) return reply.code(401).send({ error: "Unauthorized" });
    const d = z
      .object({
        message: z.string().trim().min(5).max(5000),
        category: z.enum(["bug", "idea", "general"]).default("general"),
      })
      .safeParse(req.body);
    if (!d.success)
      return reply
        .code(400)
        .send({ error: "Add feedback between 5 and 5,000 characters." });
    await pool.query(
      "INSERT INTO platform_feedback(user_id,category,message) VALUES($1,$2,$3)",
      [s.user.id, d.data.category, d.data.message],
    );
    return { ok: true };
  });
  app.register(async (admin) => {
    admin.addHook("preHandler", async (req, reply) => {
      const s = await actor(req);
      if (!s) return reply.code(401).send({ error: "Unauthorized" });
      if (!isPlatformAdmin(s.user.email))
        return reply
          .code(403)
          .send({ error: "Platform administrator access required." });
    });
    admin.get("/api/admin/orb", operatorState);
    admin.patch("/api/admin/orb", async (req) => {
      const input = z
        .object({
          enabled: z.boolean(),
          dailyRequests: z.number().int().min(0).max(10000),
        })
        .strict()
        .parse(req.body);
      await pool.query(
        "INSERT INTO orb_operator_control(id,enabled,daily_requests) VALUES('global',$1,$2) ON CONFLICT(id) DO UPDATE SET enabled=$1,daily_requests=$2",
        [input.enabled, input.dailyRequests],
      );
      const s = await actor(req);
      await pool.query(
        "INSERT INTO access_audit(actor_id,action,details) VALUES($1,'orb.operator_updated',$2)",
        [s!.user.id, JSON.stringify(input)],
      );
      return operatorState();
    });
    admin.get("/api/admin/waitlist", async () => ({
      entries: (
        await pool.query(
          'SELECT id,first_name AS "firstName",last_name AS "lastName",email,company,reason,status,user_id AS "userId",created_at AS "createdAt" FROM waitlist_entries ORDER BY created_at DESC LIMIT 500',
        )
      ).rows,
    }));
    admin.get("/api/admin/users", async () => {
      const rows = (
        await pool.query(
          'SELECT id,name,email,image FROM "user" ORDER BY created_at DESC LIMIT 500',
        )
      ).rows;
      return {
        users: await Promise.all(
          rows.map(async (row) => ({
            ...row,
            ...(await accessState(row.id, row.email)),
          })),
        ),
      };
    });
    admin.get("/api/admin/feedback", async () => ({
      feedback: (
        await pool.query(
          'SELECT f.id,f.user_id AS "userId",u.name,u.email,f.category,f.message,f.created_at AS "createdAt" FROM platform_feedback f JOIN "user" u ON u.id=f.user_id ORDER BY f.created_at DESC LIMIT 500',
        )
      ).rows,
    }));
    admin.post<{ Params: { id: string } }>(
      "/api/admin/users/:id/prepare-demo",
      async (req, reply) => {
        const c = await pool.connect();
        try {
          await c.query("BEGIN");
          const guest = (
            await c.query(
              "SELECT demo_team_id FROM guest_access WHERE user_id=$1 FOR UPDATE",
              [req.params.id],
            )
          ).rows[0];
          if (!guest) {
            await c.query("ROLLBACK");
            return reply.code(404).send({ error: "Guest account not found." });
          }
          const s = await actor(req);
          const teamId =
            guest.demo_team_id ??
            (await provisionDemo(c, req.params.id, s!.user.id));
          if (!guest.demo_team_id)
            await c.query(
              "INSERT INTO access_audit(actor_id,target_id,action,details) VALUES($1,$2,'guest.demo_prepared',$3)",
              [s!.user.id, req.params.id, JSON.stringify({ teamId })],
            );
          await c.query("COMMIT");
          return { teamId };
        } catch (error) {
          await c.query("ROLLBACK");
          throw error;
        } finally {
          c.release();
        }
      },
    );
    admin.post<{ Params: { id: string } }>(
      "/api/admin/users/:id/reset-password",
      async (req, reply) => {
        const uid = req.params.id;
        const temporaryPassword = randomBytes(24).toString("base64url");
        const c = await pool.connect();
        try {
          await c.query("BEGIN");
          const guest = await c.query(
            "SELECT user_id FROM guest_access WHERE user_id=$1 FOR UPDATE",
            [uid],
          );
          if (!guest.rowCount) {
            await c.query("ROLLBACK");
            return reply.code(404).send({ error: "Guest account not found." });
          }
          await c.query(
            "UPDATE account SET password=$2,updated_at=now() WHERE user_id=$1 AND provider_id='credential'",
            [uid, await hashPassword(temporaryPassword)],
          );
          await c.query(
            "UPDATE guest_access SET requires_password_change=true WHERE user_id=$1",
            [uid],
          );
          await c.query("DELETE FROM session WHERE user_id=$1", [uid]);
          const s = await actor(req);
          await c.query(
            "INSERT INTO access_audit(actor_id,target_id,action,details) VALUES($1,$2,'guest.password_reset','{}')",
            [s!.user.id, uid],
          );
          const user = (
            await c.query('SELECT email FROM "user" WHERE id=$1', [uid])
          ).rows[0];
          await c.query("COMMIT");
          reply.header("Cache-Control", "no-store");
          return { userId: uid, email: user.email, temporaryPassword };
        } catch (error) {
          await c.query("ROLLBACK");
          throw error;
        } finally {
          c.release();
        }
      },
    );
    admin.post<{ Params: { id: string } }>(
      "/api/admin/waitlist/:id/approve",
      async (req, reply) => {
        const parsed = limits.safeParse(req.body);
        if (!parsed.success)
          return reply
            .code(400)
            .send({ error: "Check the access duration and allowances." });
        const c = await pool.connect();
        const temporaryPassword = randomBytes(24).toString("base64url");
        try {
          await c.query("BEGIN");
          const entry = (
            await c.query(
              "SELECT * FROM waitlist_entries WHERE id=$1 FOR UPDATE",
              [req.params.id],
            )
          ).rows[0];
          if (!entry || entry.status !== "pending") {
            await c.query("ROLLBACK");
            return reply
              .code(409)
              .send({ error: "This entry is no longer pending." });
          }
          if (
            (
              await c.query('SELECT id FROM "user" WHERE lower(email)=$1', [
                entry.email,
              ])
            ).rowCount
          ) {
            await c.query("ROLLBACK");
            return reply
              .code(409)
              .send({ error: "An account already exists for this email." });
          }
          const uid = randomUUID();
          await c.query(
            'INSERT INTO "user"(id,name,email,image,created_at,updated_at) VALUES($1,$2,$3,$4,now(),now())',
            [
              uid,
              `${entry.first_name} ${entry.last_name}`,
              entry.email,
              defaultAvatar(entry.email),
            ],
          );
          await c.query(
            "INSERT INTO account(id,account_id,provider_id,user_id,password,created_at,updated_at) VALUES($1,$2,'credential',$2,$3,now(),now())",
            [randomUUID(), uid, await hashPassword(temporaryPassword)],
          );
          const d = parsed.data;
          await c.query(
            "INSERT INTO guest_access(user_id,expires_at,orb_chats,orb_messages,pages) VALUES($1,now()+($2 * interval '1 hour'),$3,$4,$5)",
            [uid, d.hours, d.orbChats, d.orbMessages, d.pages],
          );
          await c.query(
            "UPDATE waitlist_entries SET status='accepted',user_id=$2 WHERE id=$1",
            [entry.id, uid],
          );
          const s = await actor(req);
          await provisionDemo(c, uid, s!.user.id);
          await c.query(
            "INSERT INTO access_audit(actor_id,target_id,action,details) VALUES($1,$2,$3,$4)",
            [s!.user.id, uid, "guest.approved", JSON.stringify(d)],
          );
          await c.query("COMMIT");
          reply.header("Cache-Control", "no-store");
          return { userId: uid, email: entry.email, temporaryPassword };
        } catch (e) {
          await c.query("ROLLBACK");
          throw e;
        } finally {
          c.release();
        }
      },
    );
    admin.post<{ Params: { id: string } }>(
      "/api/admin/waitlist/:id/reject",
      async (req, reply) => {
        const result = await pool.query(
          "UPDATE waitlist_entries SET status='rejected' WHERE id=$1 AND status='pending' RETURNING id",
          [req.params.id],
        );
        if (!result.rowCount)
          return reply
            .code(409)
            .send({ error: "This entry is no longer pending." });
        const s = await actor(req);
        await pool.query(
          "INSERT INTO access_audit(actor_id,target_id,action,details) VALUES($1,$2,'waitlist.rejected','{}'::jsonb)",
          [s!.user.id, req.params.id],
        );
        return { ok: true };
      },
    );
    admin.patch<{ Params: { id: string } }>(
      "/api/admin/users/:id/access",
      async (req, reply) => {
        const parsed = limits
          .partial()
          .extend({ disabled: z.boolean().optional() })
          .safeParse(req.body);
        if (!parsed.success)
          return reply.code(400).send({ error: "Check the access settings." });
        const d = parsed.data;
        const c = await pool.connect();
        try {
          await c.query("BEGIN");
          const row = (
            await c.query(
              "SELECT * FROM guest_access WHERE user_id=$1 FOR UPDATE",
              [req.params.id],
            )
          ).rows[0];
          if (!row) {
            await c.query("ROLLBACK");
            return reply
              .code(400)
              .send({ error: "Only guest access can be changed here." });
          }
          await c.query(
            "UPDATE guest_access SET expires_at=CASE WHEN $2::integer IS NULL THEN expires_at ELSE now()+($2 * interval '1 hour') END,orb_chats=coalesce($3,orb_chats),orb_messages=coalesce($4,orb_messages),pages=coalesce($5,pages),disabled=coalesce($6,disabled) WHERE user_id=$1",
            [
              req.params.id,
              d.hours ?? null,
              d.orbChats ?? null,
              d.orbMessages ?? null,
              d.pages ?? null,
              d.disabled ?? null,
            ],
          );
          const s = await actor(req);
          await c.query(
            "INSERT INTO access_audit(actor_id,target_id,action,details) VALUES($1,$2,$3,$4)",
            [s!.user.id, req.params.id, "guest.updated", JSON.stringify(d)],
          );
          await c.query("COMMIT");
          return { ok: true };
        } catch (e) {
          await c.query("ROLLBACK");
          throw e;
        } finally {
          c.release();
        }
      },
    );
  });
}
