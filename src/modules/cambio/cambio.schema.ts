import { bigint, jsonb, pgEnum, pgTable, text, timestamp } from "drizzle-orm/pg-core";

export const operacionDeCambioEnum = pgEnum("operacion_de_cambio", [
  "alta",
  "edicion",
  "borrado",
]);

export type OperacionDeCambio = (typeof operacionDeCambioEnum.enumValues)[number];

/**
 * One row per row written in an audited table — ADR 0020. Written only by the
 * `registrar_cambio` trigger, never by the app, so no write can forget it.
 *
 * `usuario_id` has no foreign key and may be null: null is a write made outside
 * the app, by hand in the database, and the log must keep it rather than refuse
 * it. No index besides the key: the screen reads newest first by `id`, and an
 * index waits for a plan that names it (ADR 0007).
 */
export const cambio = pgTable("cambio", {
  id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
  en: timestamp("en", { withTimezone: true }).notNull().defaultNow(),
  usuarioId: text("usuario_id"),
  tabla: text("tabla").notNull(),
  filaId: text("fila_id").notNull(),
  operacion: operacionDeCambioEnum("operacion").notNull(),
  antes: jsonb("antes").$type<Record<string, unknown>>(),
  despues: jsonb("despues").$type<Record<string, unknown>>(),
});
