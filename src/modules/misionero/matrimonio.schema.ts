import { pgTable, text, timestamp, index } from "drizzle-orm/pg-core";
import { relations } from "drizzle-orm";
import { users } from "@/db/schema/users";
import {
  misionero,
  misioneroEstadoEnum,
  centroTipoEnum,
} from "./misionero.schema";

// ── Table ─────────────────────────────────────────────────────────────────────
//
// A Matrimonio is **one Tenedor made of two Misioneros** (ADR 0010). It lives
// in `misionero` because `asignacion` and `peregrina` point here. Only what the
// couple shares is here: the territory (through esposo A) and the Centro.

export const matrimonio = pgTable(
  "matrimonio",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),

    /**
     * Spouse A is not a rank: it supplies the couple's sort key and territory.
     * `MatrimonioService` keeps both spouses in one Diócesis/Localidad.
     */
    misioneroAId: text("misionero_a_id")
      .notNull()
      .references(() => misionero.id),

    misioneroBId: text("misionero_b_id")
      .notNull()
      .references(() => misionero.id),

    estado: misioneroEstadoEnum("estado").notNull().default("activo"),

    // No `telefono`: each spouse keeps their own on `misionero`.
    centroTipo: centroTipoEnum("centro_tipo"),
    centroNombre: text("centro_nombre"),

    /**
     * The marriage ended. Refused while an Asignación is open; setting it makes
     * the two spouses match the listado again as individuals.
     */
    bajaAt: timestamp("baja_at", { withTimezone: true }),

    // Registro de cambios
    createdById: text("created_by_id")
      .notNull()
      .references(() => users.id),

    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),

    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    // The listado's union asks "is this person in an active marriage" once per
    // individual leg, against both columns.
    index("matrimonio_misionero_a_idx").on(t.misioneroAId),
    index("matrimonio_misionero_b_idx").on(t.misioneroBId),
    index("matrimonio_baja_idx").on(t.bajaAt),
  ]
);

// ── Relations ─────────────────────────────────────────────────────────────────

export const matrimonioRelations = relations(matrimonio, ({ one }) => ({
  misioneroA: one(misionero, {
    fields: [matrimonio.misioneroAId],
    references: [misionero.id],
    relationName: "matrimonioMisioneroA",
  }),
  misioneroB: one(misionero, {
    fields: [matrimonio.misioneroBId],
    references: [misionero.id],
    relationName: "matrimonioMisioneroB",
  }),
  createdBy: one(users, {
    fields: [matrimonio.createdById],
    references: [users.id],
  }),
}));

// ── Inferred types ────────────────────────────────────────────────────────────

export type MatrimonioRow = typeof matrimonio.$inferSelect;
export type NewMatrimonioRow = typeof matrimonio.$inferInsert;
