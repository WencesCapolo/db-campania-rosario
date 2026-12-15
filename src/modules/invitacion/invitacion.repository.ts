import { conexion } from "@/db/unidad-de-trabajo";
import { and, asc, eq, inArray } from "drizzle-orm";
import { invitacion } from "./invitacion.schema";
import type { InvitacionRow, NewInvitacionRow } from "./invitacion.schema";

export class InvitacionRepository {
  /** The live invitation for an email: the lookup at a first sign-in, before any rol. */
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

  /** Every invitation still waiting for a first sign-in. */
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

  /**
   * Marks an invitation accepted only if still pending: the estado predicate is
   * the concurrency control between two simultaneous first sign-ins.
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

