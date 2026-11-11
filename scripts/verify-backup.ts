import { spawnSync } from "node:child_process";
import { mkdir, chmod } from "node:fs/promises";
import { resolve } from "node:path";
import { randomBytes } from "node:crypto";
import pg from "pg";
const sourceUrl = process.env.DATABASE_URL;
if (!sourceUrl) throw Error("DATABASE_URL is required");
const source = new pg.Client({ connectionString: sourceUrl });
await source.connect();
const database = `orbital_${randomBytes(6).toString("hex")}_restore_test`;
const directory = resolve(".local/backups");
await mkdir(directory, { recursive: true, mode: 0o700 });
await chmod(directory, 0o700);
const file = resolve(directory, `orbital-${Date.now()}.dump`);
function run(command: string, args: string[], url: string) {
  const connection = new URL(url);
  const result = spawnSync(command, args, {
    env: {
      ...process.env,
      PGHOST: connection.hostname,
      PGPORT: connection.port || "5432",
      PGUSER: decodeURIComponent(connection.username),
      PGPASSWORD: decodeURIComponent(connection.password),
      PGDATABASE: decodeURIComponent(connection.pathname.slice(1)),
    },
    encoding: "utf8",
  });
  if (result.status !== 0)
    throw Error(
      `${command} failed: ${(result.stderr || result.error?.message || "unknown error").replaceAll(url, "[database]").replaceAll(new URL(url).password, "[redacted]")}`,
    );
}
const adminUrl = new URL(sourceUrl);
if (process.env.RESTORE_ADMIN_USER) {
  adminUrl.username = process.env.RESTORE_ADMIN_USER;
  adminUrl.password = "";
  adminUrl.pathname = "/postgres";
}
const maintenance = new pg.Client({ connectionString: adminUrl.toString() });
await maintenance.connect();
let restored: pg.Client | undefined;
let created = false;
try {
  run("pg_dump", ["--format=custom", "--file", file], sourceUrl);
  await chmod(file, 0o600);
  await maintenance.query(
    `CREATE DATABASE "${database}" OWNER "${decodeURIComponent(new URL(sourceUrl).username).replaceAll('"', '""')}"`,
  );
  created = true;
  const targetUrl = new URL(sourceUrl);
  targetUrl.pathname = `/${database}`;
  run(
    "pg_restore",
    [
      "--no-owner",
      "--no-privileges",
      "--exit-on-error",
      "--dbname",
      database,
      file,
    ],
    targetUrl.toString(),
  );
  restored = new pg.Client({ connectionString: targetUrl.toString() });
  await restored.connect();
  const tables = (
    await source.query(
      "SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename",
    )
  ).rows;
  for (const { tablename } of tables) {
    const quoted = '"' + String(tablename).replaceAll('"', '""') + '"';
    const original = (
      await source.query(`SELECT count(*)::text AS count FROM ${quoted}`)
    ).rows[0].count;
    const copy = (
      await restored.query(`SELECT count(*)::text AS count FROM ${quoted}`)
    ).rows[0].count;
    if (original !== copy)
      throw Error(`Restore row counts differ for ${tablename}`);
  }
  const bytes =
    "SELECT coalesce(sum(octet_length(state)),0)::text AS bytes FROM pages";
  if (
    (await source.query(bytes)).rows[0].bytes !==
    (await restored.query(bytes)).rows[0].bytes
  )
    throw Error("Restored Page state differs");
  console.log(
    `Verified restore of ${tables.length} public tables and Page state. Private backup saved to ${file}`,
  );
} finally {
  await restored?.end();
  if (created) await maintenance.query(`DROP DATABASE "${database}"`);
  await source.end();
  await maintenance.end();
}
