import {
  pgTable,
  pgEnum,
  text,
  timestamp,
  integer,
  date,
  index,
  check,
} from "drizzle-orm/pg-core";
import { relations, sql } from "drizzle-orm";
import { users } from "@/db/schema/users";
import { diocesisLocalidad } from "@/modules/territorio/territorio.schema";
import { misionero } from "@/modules/misionero/misionero.schema";
import { matrimonio } from "@/modules/misionero/matrimonio.schema";
// ── Enums ─────────────────────────────────────────────────────────────────────

/**
 * The condition of the image, and nothing about who has it. `inactiva` is
 * legacy: readable, excluded from new entry (`ESTADOS_SELECCIONABLES`). Marking
 * one `extraviada` leaves its open Asignación open — who had it is the answer.
 */
export const peregrinaEstadoEnum = pgEnum("peregrina_estado", [
  "activa",
  "inactiva",
  "en_reparacion",
  "extraviada",
]);

export const peregrinaTipoEnum = pgEnum("peregrina_tipo", [
  "peregrina",
  "auxiliar",
]);

// Región is not re-exported here, so `export *` in the schema barrel cannot
// make the name ambiguous.

/**
 * The Campaña's Modalidades. Each value is the middle of every Código it ever
 * generates, and a Código is painted on the image: do not edit them.
 */
export const modalidadEnum = pgEnum("modalidad", [
  "MIS", // Misioneritos
  "FAM", // Familias
  "MAT", // Matrimonios
  "TRA", // Trabajo
  "RIE", // Niños y Bebés en riesgo
  "DUL", // Dulce Espera (niños por nacer)
  "JOV", // Jóvenes
  "NVI", // No Videntes
  "SAL", // De la Salud
  "SER", // Serenidad y Confianza
  "TAX", // Taxistas
  "HPR", // Hijo Pródigo
  "CEN", // Cenáculo
  "SOR", // Sordos
  "SAC", // María Madre y Reina de los Sacerdotes
  "VOC", // Vocaciones
]);

// ── Table ─────────────────────────────────────────────────────────────────────

export const peregrina = pgTable(
  "peregrina",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),

    // "CBA JOV 00001". Null on an image that only carries its Numeración
    // anterior (ADR 0012); unique still holds, since two nulls are not equal.
    codigo: text("codigo").unique(),
    codigoNum: integer("codigo_num"),

    /**
     * Free text, never parsed and not unique (ADR 0012). Kept once the image
     * gets a Código, so it can still be found by it.
     */
    numeracionAnterior: text("numeracion_anterior"),

    /** A `date`, not a timestamp, so no time zone moves it (ADR 0013). */
    fechaConsagracion: date("fecha_consagracion", { mode: "string" }),

    tipo: peregrinaTipoEnum("tipo").notNull().default("peregrina"),
    estado: peregrinaEstadoEnum("estado").notNull().default("activa"),

    // Provincia and Región are derived through the Diócesis, never stored here.
    diocesisLocalidadId: text("diocesis_localidad_id")
      .notNull()
      .references(() => diocesisLocalidad.id),

    modalidad: modalidadEnum("modalidad").notNull(),

    /**
     * Denormalised copy of the open Asignación's `misioneroId`, written only by
     * `AsignacionRepository` in the same transaction. If the two disagree, this
     * column is the one that is wrong.
     */
    misioneroActualId: text("misionero_actual_id").references(
      () => misionero.id
    ),

    /** The other half of the denormalised Tenedor, same contract (ADR 0010). */
    matrimonioActualId: text("matrimonio_actual_id").references(
      () => matrimonio.id
    ),

    // No `bajaAt`: a Peregrina has no baja (ADR 0014). Lost is an Estado,
    // Extraviada, and the image stays in every list; gone is `borrar`.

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
    // Tablero filters are by territory, estado and modalidad — cover them.
    index("peregrina_diocesis_localidad_idx").on(t.diocesisLocalidadId),
    index("peregrina_estado_idx").on(t.estado),
    index("peregrina_modalidad_idx").on(t.modalidad),
    // "Who has this one" on a list screen reads straight off this column.
    index("peregrina_misionero_actual_idx").on(t.misioneroActualId),

    // The tablero's index: narrow to a Diócesis, group by Estado, Modalidad or
    // Tipo, index-only. Asserted by name in `tablero.planes.test.ts` (ADR 0007).
    index("peregrina_por_territorio_idx").on(
      t.diocesisLocalidadId,
      t.estado,
      t.modalidad,
      t.tipo
    ),

    // "Who has this one", for the couples. Mirrors the misionero one above.
    index("peregrina_matrimonio_actual_idx").on(t.matrimonioActualId),

    // **At most** one, where `asignacion` says exactly one: all null is *libre*,
    // the state every Peregrina starts in.
    check(
      "peregrina_un_solo_tenedor_actual",
      sql`num_nonnulls(${t.misioneroActualId}, ${t.matrimonioActualId}) <= 1`
    ),

    // Something written on it (ADR 0012), and a Código always with its número,
    // or `nextCodigoNum` would mint the same Código twice.
    check(
      "peregrina_tiene_identificacion",
      sql`num_nonnulls(${t.codigo}, ${t.numeracionAnterior}) >= 1`
    ),
    check(
      "peregrina_codigo_con_numero",
      sql`(${t.codigo} is null) = (${t.codigoNum} is null)`
    ),
  ]
);

// ── Relations ─────────────────────────────────────────────────────────────────

export const peregrinaRelations = relations(peregrina, ({ one }) => ({
  createdBy: one(users, {
    fields: [peregrina.createdById],
    references: [users.id],
  }),
  diocesisLocalidad: one(diocesisLocalidad, {
    fields: [peregrina.diocesisLocalidadId],
    references: [diocesisLocalidad.id],
  }),
  misioneroActual: one(misionero, {
    fields: [peregrina.misioneroActualId],
    references: [misionero.id],
  }),
  matrimonioActual: one(matrimonio, {
    fields: [peregrina.matrimonioActualId],
    references: [matrimonio.id],
  }),
}));

// ── Inferred types ────────────────────────────────────────────────────────────

export type PeregrinaRow = typeof peregrina.$inferSelect;
export type NewPeregrinaRow = typeof peregrina.$inferInsert;
export type PeregrinaEstado = (typeof peregrinaEstadoEnum.enumValues)[number];
export type PeregrinaTipo = (typeof peregrinaTipoEnum.enumValues)[number];
export type Modalidad = (typeof modalidadEnum.enumValues)[number];
