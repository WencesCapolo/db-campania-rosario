import { Pool as NeonPool } from "@neondatabase/serverless";
import { drizzle as drizzleNeon } from "drizzle-orm/neon-serverless";
import { drizzle as drizzlePg } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

/**
 * The Drizzle client. Neon in production, node-postgres for a local Postgres
 * (docs/TESTING.md). Neon is `neon-serverless`, not `neon-http`: the HTTP driver
 * throws on `db.transaction` (ADR 0004).
 */

const connectionString =
  process.env.DATABASE_URL || "postgresql://dummy:dummy@localhost:5432/dummy";

function isNeon(url: string): boolean {
  return url.includes(".neon.tech") || url.includes(".neon.build");
}

export const db = isNeon(connectionString)
  ? drizzleNeon(new NeonPool({ connectionString }), { schema })
  : drizzlePg(new Pool({ connectionString }), { schema });

/**
 * A transaction as `db.transaction` hands it over. For the one write that spans
 * several repositories — loading a planilla (ADR 0017) — each repository takes
 * it and writes its own table inside it, so none of them gives up owning its SQL.
 */
export type Transaccion = Parameters<Parameters<typeof db.transaction>[0]>[0];
