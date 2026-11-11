import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import * as schema from "./schema.js";
if (!process.env.DATABASE_URL)
  throw new Error("DATABASE_URL is required. Copy .env.example to .env.");
export const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
export const db = drizzle(pool, { schema, casing: "snake_case" });
export * from "./schema.js";

export { runTransaction } from "./transaction.js";
