import {
  pgTable,
  pgEnum,
  text,
  timestamp,
  index,
  uniqueIndex,
  check,
} from "drizzle-orm/pg-core";
import { relations, sql } from "drizzle-orm";
import { users, roleEnum } from "@/db/schema/users";
import { diocesisLocalidad } from "@/modules/territorio/territorio.schema";

// ── Estado ────────────────────────────────────────────────────────────────────
// No `expirada`: nothing in the Campaña's process has a deadline, and inventing
// one would silently lock people out.

export const invitacionEstadoEnum = pgEnum("invitacion_estado", [
  "pendiente",
  "aceptada",
  "revocada",
]);

export type InvitacionEstado = (typeof invitacionEstadoEnum.enumValues)[number];

// ── Table ─────────────────────────────────────────────────────────────────────

export const invitacion = pgTable(
  "invitacion",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),

    // Normalised by the service; the only link to the identity that eventually
    // signs in, whose id does not exist yet.
    email: text("email").notNull(),

    rol: roleEnum("rol").notNull(),

    /** Copied to the Usuario on acceptance — ADR 0018. */
    diocesisLocalidadId: text("diocesis_localidad_id").references(
      () => diocesisLocalidad.id
    ),

    estado: invitacionEstadoEnum("estado").notNull().default("pendiente"),

    invitadaPorId: text("invitada_por_id")
      .notNull()
      .references(() => users.id),

    // Set on acceptance.
    usuarioId: text("usuario_id").references(() => users.id),

    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),

    aceptadaAt: timestamp("aceptada_at", { withTimezone: true }),
    revocadaAt: timestamp("revocada_at", { withTimezone: true }),

    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    // At most one live invitation per email; partial, so a revoked or accepted
    // one does not block inviting the same person again.
    uniqueIndex("invitacion_email_pendiente_key")
      .on(t.email)
      .where(sql`${t.estado} = 'pendiente'`),

    // The pending-invitations screen filters by estado.
    index("invitacion_estado_idx").on(t.estado),

    check(
      "invitacion_diocesis_segun_rol",
      sql`${t.estado} <> 'pendiente' or (${t.rol} in ('responsable_diocesano', 'dirigente_joven')) = (${t.diocesisLocalidadId} is not null)`
    ),
  ]
);

// ── Relations ─────────────────────────────────────────────────────────────────

export const invitacionRelations = relations(invitacion, ({ one }) => ({
  invitadaPor: one(users, {
    fields: [invitacion.invitadaPorId],
    references: [users.id],
    relationName: "invitacionInvitadaPor",
  }),
  usuario: one(users, {
    fields: [invitacion.usuarioId],
    references: [users.id],
    relationName: "invitacionUsuario",
  }),
}));

// ── Inferred types ────────────────────────────────────────────────────────────

export type InvitacionRow = typeof invitacion.$inferSelect;
export type NewInvitacionRow = typeof invitacion.$inferInsert;
