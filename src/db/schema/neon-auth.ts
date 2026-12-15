import { pgSchema, text, timestamp, boolean, uuid } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

/**
 * Neon Auth's identity table `neon_auth."user"`, read-only, the subset of
 * columns we read. Column names are Better Auth's exact camelCase identifiers.
 *
 * Deliberately absent from `src/db/schema.ts`: drizzle-kit would try to migrate
 * it, and Neon owns it (ADR 0002). The test harness builds its stand-in from
 * this file, so a wrong shape here passes locally and breaks on deploy.
 */
const neonAuth = pgSchema("neon_auth");

export const identidades = neonAuth.table("user", {
  id: uuid("id").primaryKey(),
  name: text("name"),
  email: text("email"),
  emailVerified: boolean("emailVerified"),
  createdAt: timestamp("createdAt", { withTimezone: true }),
  updatedAt: timestamp("updatedAt", { withTimezone: true }),
});

/**
 * The identity id cast to text, for joining against `users.id`: Postgres has no
 * implicit `uuid = text`, and the type checker does not catch it.
 */
export const identidadIdComoTexto = sql<string>`${identidades.id}::text`;

export type IdentidadAuth = typeof identidades.$inferSelect;
