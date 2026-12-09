import { z } from "zod";
import { conDiocesisSegunRol, rolSchema } from "@/modules/user/user.types";
import type { Role } from "@/modules/user/user.schema";
import type { InvitacionEstado } from "./invitacion.schema";

export type { ActionResult } from "@/lib/action-result";

// ── DTO ───────────────────────────────────────────────────────────────────────

export interface InvitacionDTO {
  id: string;
  email: string;
  rol: Role;
  diocesisLocalidadId: string | null;
  estado: InvitacionEstado;
  invitadaPorId: string;
  usuarioId: string | null;
  createdAt: Date;
  aceptadaAt: Date | null;
  revocadaAt: Date | null;
}

// ── Inputs ────────────────────────────────────────────────────────────────────

/**
 * The email is normalised here, at the boundary, rather than in the service:
 * an invitation is matched to an identity by email and nothing else, so
 * "Maria@Ejemplo.com " and "maria@ejemplo.com" have to be the same string
 * before either side of the comparison is stored.
 */
/** Field by field, for the form's blur validation (ADR 0008). */
export const camposDeInvitacionSchema = z.object({
  email: z
    .string()
    .trim()
    .toLowerCase()
    .min(1, "El email es obligatorio.")
    .pipe(z.email("Escribí un email válido.")),

  rol: rolSchema,

  diocesisLocalidadId: z.string().min(1).optional(),
});

export const invitarSchema = conDiocesisSegunRol(camposDeInvitacionSchema);

export type InvitarInput = z.input<typeof invitarSchema>;

/** The Neon Auth identity of whoever just signed in. */
export interface Identidad {
  id: string;
  email: string;
  displayName?: string | null;
}
