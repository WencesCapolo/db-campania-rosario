import {
  pgTable,
  pgEnum,
  text,
  timestamp,
  uniqueIndex,
  index,
} from "drizzle-orm/pg-core";
import { relations } from "drizzle-orm";

// ── Región ────────────────────────────────────────────────────────────────────
// The Campaña's seven pastoral regions are fixed: structure, so an enum and not
// a table.

export const regionEnum = pgEnum("region", [
  "NOA",
  "CENTRO",
  "CUYO",
  "NEA",
  "BS. AS",
  "R. PAM",
  "R. PAT",
]);

export type Region = (typeof regionEnum.enumValues)[number];

export const REGIONES: readonly Region[] = regionEnum.enumValues;

// ── Provincia ─────────────────────────────────────────────────────────────────
// An Argentine province. It has no Región: see the Diócesis/Localidad table.
// `abreviatura` goes into the Código ("CBA JOV 00001"), so it is unique: two
// Provincias sharing one would generate colliding Códigos.

export const provincia = pgTable(
  "provincia",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),

    nombre: text("nombre").notNull(),
    abreviatura: text("abreviatura").notNull(),

    // Soft delete: the records referencing it keep resolving to a real name.
    bajaAt: timestamp("baja_at", { withTimezone: true }),

    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),

    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    uniqueIndex("provincia_nombre_key").on(t.nombre),
    uniqueIndex("provincia_abreviatura_key").on(t.abreviatura),
  ]
);

// ── Diócesis/Localidad ────────────────────────────────────────────────────────
// The single value a Usuario picks; the Provincia follows from it. Región lives
// here, not on Provincia: Santa Fe spans NEA and CENTRO, Buenos Aires BS. AS and
// R. PAM.

export const diocesisLocalidad = pgTable(
  "diocesis_localidad",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),

    nombre: text("nombre").notNull(),

    provinciaId: text("provincia_id")
      .notNull()
      .references(() => provincia.id),

    region: regionEnum("region").notNull(),

    bajaAt: timestamp("baja_at", { withTimezone: true }),

    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),

    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    // Two Diócesis may share a name across Provincias, never within one.
    uniqueIndex("diocesis_localidad_provincia_nombre_key").on(
      t.provinciaId,
      t.nombre
    ),
    index("diocesis_localidad_provincia_idx").on(t.provinciaId),
    // Listing by Región is a tablero filter, so it is covered.
    index("diocesis_localidad_region_idx").on(t.region),
  ]
);

// ── Relations ─────────────────────────────────────────────────────────────────

export const provinciaRelations = relations(provincia, ({ many }) => ({
  diocesisLocalidades: many(diocesisLocalidad),
}));

export const diocesisLocalidadRelations = relations(
  diocesisLocalidad,
  ({ one }) => ({
    provincia: one(provincia, {
      fields: [diocesisLocalidad.provinciaId],
      references: [provincia.id],
    }),
  })
);

// ── Inferred types ────────────────────────────────────────────────────────────

export type ProvinciaRow = typeof provincia.$inferSelect;
export type NewProvinciaRow = typeof provincia.$inferInsert;
export type DiocesisLocalidadRow = typeof diocesisLocalidad.$inferSelect;
export type NewDiocesisLocalidadRow = typeof diocesisLocalidad.$inferInsert;
