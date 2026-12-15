import {
  pgTable,
  text,
  timestamp,
  index,
  uniqueIndex,
  check,
} from "drizzle-orm/pg-core";
import { relations, sql } from "drizzle-orm";
import { users } from "@/db/schema/users";
import { misionero } from "@/modules/misionero/misionero.schema";
import { matrimonio } from "@/modules/misionero/matrimonio.schema";
import { peregrina } from "@/modules/peregrina/peregrina.schema";
// ↑ One-way imports: asignacion → peregrina → misionero → territorio. The one
//   exception is the misionero services reading AsignacionRepository for the
//   baja guard; no schema imports asignacion back, which keeps the barrel acyclic.

// ── Table ─────────────────────────────────────────────────────────────────────
//
// An Asignación is a *period*: one Tenedor had charge of one Peregrina, from
// `abiertaAt` until `cerradaAt`. An open one is the tenencia actual.
//
// No territory of its own: reads filter through `peregrina`, so moving an image
// takes its whole history with it.

export const asignacion = pgTable(
  "asignacion",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),

    peregrinaId: text("peregrina_id")
      .notNull()
      .references(() => peregrina.id),

    /**
     * The Tenedor: two nullable columns, exactly one filled (ADR 0010). A read
     * that forgets the matrimonio leg returns fewer rows and no error.
     */
    misioneroId: text("misionero_id").references(() => misionero.id),

    matrimonioId: text("matrimonio_id").references(() => matrimonio.id),

    abiertaAt: timestamp("abierta_at", { withTimezone: true })
      .notNull()
      .defaultNow(),

    /** Null means open — this Tenedor has the image right now. */
    cerradaAt: timestamp("cerrada_at", { withTimezone: true }),

    /**
     * Who registered the period: an account shared by a whole Diócesis/Localidad
     * (ADR 0022), so no UI copy may imply individual accountability.
     */
    registradaPorId: text("registrada_por_id")
      .notNull()
      .references(() => users.id),

    /** Who registered the return or the hand-on. Null while the period is open. */
    cerradaPorId: text("cerrada_por_id").references(() => users.id),

    // Two notes: opening and closing are two moments with different things to say.
    notaApertura: text("nota_apertura"),
    notaCierre: text("nota_cierre"),

    /** A correction is an edit, not a deletion, and is itself visible. */
    corregidaAt: timestamp("corregida_at", { withTimezone: true }),
    corregidaPorId: text("corregida_por_id").references(() => users.id),

    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),

    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    /**
     * A Peregrina has at most one open Asignación: the storage-layer half of the
     * service's invariant, so a concurrent double-assignment fails instead of racing.
     */
    uniqueIndex("asignacion_peregrina_abierta_key")
      .on(t.peregrinaId)
      .where(sql`${t.cerradaAt} is null`),

    index("asignacion_peregrina_idx").on(t.peregrinaId),
    // A Misionero's historial, and the baja guard.
    index("asignacion_misionero_idx").on(t.misioneroId),

    // Estancadas: a range scan over open periods' opening dates. Measured by
    // name in `tablero.planes.test.ts` (ADR 0007).
    index("asignacion_abiertas_por_fecha_idx")
      .on(t.abiertaAt)
      .where(sql`${t.cerradaAt} is null`),

    // A couple's periods, and the guard on ending a Matrimonio.
    index("asignacion_matrimonio_idx").on(t.matrimonioId),

    /**
     * Exactly one Tenedor. Not the same as `peregrina`'s check, where all null is
     * legal and means *libre*.
     */
    check(
      "asignacion_un_solo_tenedor",
      sql`num_nonnulls(${t.misioneroId}, ${t.matrimonioId}) = 1`
    ),
  ]
);

// ── Relations ─────────────────────────────────────────────────────────────────

export const asignacionRelations = relations(asignacion, ({ one }) => ({
  peregrina: one(peregrina, {
    fields: [asignacion.peregrinaId],
    references: [peregrina.id],
  }),
  misionero: one(misionero, {
    fields: [asignacion.misioneroId],
    references: [misionero.id],
  }),
  registradaPor: one(users, {
    fields: [asignacion.registradaPorId],
    references: [users.id],
    relationName: "asignacionRegistradaPor",
  }),
  cerradaPor: one(users, {
    fields: [asignacion.cerradaPorId],
    references: [users.id],
    relationName: "asignacionCerradaPor",
  }),
  corregidaPor: one(users, {
    fields: [asignacion.corregidaPorId],
    references: [users.id],
    relationName: "asignacionCorregidaPor",
  }),
}));

// ── Inferred types ────────────────────────────────────────────────────────────

export type AsignacionRow = typeof asignacion.$inferSelect;
export type NewAsignacionRow = typeof asignacion.$inferInsert;
