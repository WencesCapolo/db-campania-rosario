import { conexion } from "@/db/unidad-de-trabajo";
import { and, asc, eq, inArray } from "drizzle-orm";
import { invitacion } from "./invitacion.schema";
import type { InvitacionRow, NewInvitacionRow } from "./invitacion.schema";

/**
 * InvitacionRepository
 *
 * Responsibility: raw database access for the `invitacion` table.
 * No business logic. No permission checks.
 */
export class InvitacionRepository {
  /**
   * The live invitation for an email, if there is one.
   *
   * This is the lookup that runs when somebody signs in for the first time,
   * before they have a rol at all.
   */
  static async findPendientePorEmail(
    email: string
  ): Promise<InvitacionRow | undefined> {
    const [row] = await conexion()
      .select()
      .from(invitacion)
      .where(and(eq(invitacion.email, email), eq(invitacion.estado, "pendiente")))
      .limit(1);
    return row;
  }

  /** Which of these normalised emails have an invitation still pending. */
  static async findEmailsPendientes(emails: string[]): Promise<string[]> {
    if (emails.length === 0) return [];
    const rows = await conexion()
      .select({ email: invitacion.email })
      .from(invitacion)
      .where(and(inArray(invitacion.email, emails), eq(invitacion.estado, "pendiente")));
    return rows.map((r) => r.email);
  }

  static async findById(id: string): Promise<InvitacionRow | undefined> {
    const [row] = await conexion()
      .select()
      .from(invitacion)
      .where(eq(invitacion.id, id))
      .limit(1);
    return row;
  }

  /** Every invitation still waiting for a first sign-in — user story 13. */
  static async findPendientes(): Promise<InvitacionRow[]> {
    return conexion()
      .select()
      .from(invitacion)
      .where(eq(invitacion.estado, "pendiente"))
      .orderBy(asc(invitacion.createdAt));
  }

  static async create(data: NewInvitacionRow): Promise<InvitacionRow> {
    const [row] = await conexion().insert(invitacion).values(data).returning();
    if (!row) throw new Error("Failed to insert invitacion");
    return row;
  }

  /** One statement, so a planilla's invitations land all together or not at all. */
  static async crearVarias(filas: NewInvitacionRow[]): Promise<void> {
    if (filas.length === 0) return;
    await conexion().insert(invitacion).values(filas);
  }

  /**
   * Marks an invitation accepted, and only if it is still pending.
   *
   * The estado predicate is the concurrency control: two simultaneous first
   * sign-ins both read a pending invitation, and only one of them updates a row.
   * The loser gets `undefined` and knows not to create a second Usuario.
   */
  static async marcarAceptada(
    id: string,
    usuarioId: string
  ): Promise<InvitacionRow | undefined> {
    const [row] = await conexion()
      .update(invitacion)
      .set({ estado: "aceptada", usuarioId, aceptadaAt: new Date() })
      .where(and(eq(invitacion.id, id), eq(invitacion.estado, "pendiente")))
      .returning();
    return row;
  }

  static async marcarRevocada(id: string): Promise<InvitacionRow | undefined> {
    const [row] = await conexion()
      .update(invitacion)
      .set({ estado: "revocada", revocadaAt: new Date() })
      .where(and(eq(invitacion.id, id), eq(invitacion.estado, "pendiente")))
      .returning();
    return row;
  }
}

const CLAVE_EMAIL_PENDIENTE = "invitacion_email_pendiente_key";

/**
 * Whether an insert failed because the email already has a pending invitation:
 * somebody invited it between the check and the write.
 */
export function esInvitacionPendienteRepetida(error: unknown): boolean {
  for (let actual: unknown = error; actual instanceof Error; actual = actual.cause) {
    const { code, constraint } = actual as { code?: unknown; constraint?: unknown };
    if (code === "23505" && constraint === CLAVE_EMAIL_PENDIENTE) return true;
  }
  return false;
}
